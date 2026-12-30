import { betterAuth } from 'better-auth';
import { bearer } from 'better-auth/plugins';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { neon, Pool } from '@neondatabase/serverless';
import { getSessionSecret, type RuntimeEnv } from './edgeAuth.ts';
import { getNeonUrl } from './edgeDb.ts';

export interface LocalBetterAuthStore {
  [key: string]: Array<Record<string, unknown>>;
  user: Array<Record<string, unknown>>;
  session: Array<Record<string, unknown>>;
  account: Array<Record<string, unknown>>;
  verification: Array<Record<string, unknown>>;
}

export interface LocalBetterAuthPersistenceHooks {
  load: () => Promise<Partial<LocalBetterAuthStore> | null>;
  save: (store: LocalBetterAuthStore) => Promise<void>;
}

const DATE_FIELDS = new Set([
  'createdAt',
  'updatedAt',
  'expiresAt',
  'accessTokenExpiresAt',
  'refreshTokenExpiresAt',
]);

let localAuthPersistence: LocalBetterAuthPersistenceHooks | null = null;
let localAuthLoaded = false;

const localMemoryStore: LocalBetterAuthStore = {
  user: [],
  session: [],
  account: [],
  verification: [],
};

// Cached Neon Pool + Better Auth instance keyed by config fingerprint
let cachedNeonPoolUrl: string | null = null;
let cachedNeonPool: Pool | null = null;
let ensuredNeonAuthSchemaUrl: string | null = null;

interface BetterAuthRuntime {
  handler: (request: Request) => Promise<Response>;
  api: {
    getSession: (opts: { headers: Headers }) => Promise<unknown>;
  };
}
let cachedAuthKey: string | null = null;
let cachedAuthInstance: BetterAuthRuntime | null = null;

export function registerLocalBetterAuthPersistence(hooks: LocalBetterAuthPersistenceHooks): void {
  localAuthPersistence = hooks;
}

function reviveDates(records: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(records)) return [];
  return records
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const next: Record<string, unknown> = { ...item };
      for (const field of DATE_FIELDS) {
        const val = next[field];
        if (typeof val === 'string') {
          const parsed = new Date(val);
          if (!Number.isNaN(parsed.getTime())) {
            next[field] = parsed;
          }
        }
      }
      return next;
    });
}

async function ensureLocalAuthLoaded(): Promise<void> {
  if (localAuthLoaded) return;
  localAuthLoaded = true;
  if (!localAuthPersistence) return;
  try {
    const raw = await localAuthPersistence.load();
    if (!raw) return;
    localMemoryStore.user = reviveDates(raw.user);
    localMemoryStore.session = reviveDates(raw.session);
    localMemoryStore.account = reviveDates(raw.account);
    localMemoryStore.verification = reviveDates(raw.verification);
  } catch {
    // Start with empty local Better Auth store
  }
}

export async function flushLocalBetterAuthStore(): Promise<void> {
  if (!localAuthPersistence) return;
  try {
    await localAuthPersistence.save(localMemoryStore);
  } catch {
    // Non-fatal in read-only serverless environments
  }
}

export function resetLocalBetterAuthMemoryForTests(): void {
  localMemoryStore.user = [];
  localMemoryStore.session = [];
  localMemoryStore.account = [];
  localMemoryStore.verification = [];
  localAuthLoaded = true;
  cachedAuthKey = null;
  cachedAuthInstance = null;
}

export function isGoogleAuthConfigured(env: RuntimeEnv): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim());
}

/**
 * Ensures Better Auth's core PostgreSQL tables exist on Neon (idempotent).
 * Safe to run on Vercel serverless cold starts and local Neon connections.
 */
export async function ensureBetterAuthNeonSchema(neonUrl: string): Promise<void> {
  if (ensuredNeonAuthSchemaUrl === neonUrl) return;
  const sql = neon(neonUrl);

  await sql`
    CREATE TABLE IF NOT EXISTS "user" (
      "id" TEXT PRIMARY KEY,
      "name" TEXT NOT NULL,
      "email" TEXT NOT NULL UNIQUE,
      "emailVerified" BOOLEAN NOT NULL DEFAULT FALSE,
      "image" TEXT,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS "session" (
      "id" TEXT PRIMARY KEY,
      "expiresAt" TIMESTAMPTZ NOT NULL,
      "token" TEXT NOT NULL UNIQUE,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "ipAddress" TEXT,
      "userAgent" TEXT,
      "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS "account" (
      "id" TEXT PRIMARY KEY,
      "accountId" TEXT NOT NULL,
      "providerId" TEXT NOT NULL,
      "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
      "accessToken" TEXT,
      "refreshToken" TEXT,
      "idToken" TEXT,
      "accessTokenExpiresAt" TIMESTAMPTZ,
      "refreshTokenExpiresAt" TIMESTAMPTZ,
      "scope" TEXT,
      "password" TEXT,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS "verification" (
      "id" TEXT PRIMARY KEY,
      "identifier" TEXT NOT NULL,
      "value" TEXT NOT NULL,
      "expiresAt" TIMESTAMPTZ NOT NULL,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`CREATE INDEX IF NOT EXISTS "idx_ba_session_user_id" ON "session"("userId")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_ba_session_token" ON "session"("token")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_ba_account_user_id" ON "account"("userId")`;
  await sql`CREATE INDEX IF NOT EXISTS "idx_ba_verification_identifier" ON "verification"("identifier")`;

  ensuredNeonAuthSchemaUrl = neonUrl;
}

function resolveBaseUrl(env: RuntimeEnv, requestUrl?: string): string {
  const configured = (env.BETTER_AUTH_URL || env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed configured URL
    }
  }

  if (requestUrl) {
    try {
      const parsed = new URL(requestUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed request URL
    }
  }

  const vercelHost = env.VERCEL_URL?.trim();
  if (vercelHost) {
    return vercelHost.startsWith('http') ? vercelHost.replace(/\/+$/, '') : `https://${vercelHost}`;
  }

  return 'http://localhost:3000';
}

function buildTrustedOrigins(env: RuntimeEnv, baseURL: string): (request?: Request) => string[] {
  const staticOrigins = new Set<string>([
    baseURL,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);

  for (const raw of [env.BETTER_AUTH_URL, env.APP_URL]) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    try {
      staticOrigins.add(new URL(trimmed).origin);
    } catch {
      // Ignore invalid URL
    }
  }

  if (env.VERCEL_URL?.trim()) {
    const host = env.VERCEL_URL.trim().replace(/^https?:\/\//, '');
    staticOrigins.add(`https://${host}`);
  }

  for (const item of (env.ALLOWED_ORIGIN || '').split(',')) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    try {
      staticOrigins.add(new URL(trimmed).origin);
    } catch {
      // Ignore invalid origin
    }
  }

  return (request?: Request) => {
    const dynamic = new Set<string>(staticOrigins);
    if (request) {
      const origin = request.headers.get('origin')?.trim();
      if (origin) {
        try {
          const parsed = new URL(origin);
          const host = parsed.host.toLowerCase();
          if (
            (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
            (host.endsWith('.vercel.app') ||
              host.endsWith('.pages.dev') ||
              host.endsWith('.run.app') ||
              host.startsWith('localhost:') ||
              host === 'localhost' ||
              host.startsWith('127.0.0.1:'))
          ) {
            dynamic.add(parsed.origin);
          }
        } catch {
          // Ignore malformed Origin
        }
      }
      try {
        dynamic.add(new URL(request.url).origin);
      } catch {
        // Ignore
      }
    }
    return Array.from(dynamic);
  };
}

/**
 * Returns a configured Better Auth instance:
 * - When NEON_DATABASE_URL / DATABASE_URL is configured: backed by Neon PostgreSQL via Pool.
 * - Otherwise (local preview without Neon): backed by Better Auth's memoryAdapter + local file persistence.
 */
export async function getBetterAuth(
  env: RuntimeEnv,
  requestUrl?: string
): Promise<BetterAuthRuntime> {
  const neonUrl = getNeonUrl(env);
  const baseURL = resolveBaseUrl(env, requestUrl);
  const secret = getSessionSecret(env);
  const googleClientId = env.GOOGLE_CLIENT_ID?.trim() || '';
  const googleClientSecret = env.GOOGLE_CLIENT_SECRET?.trim() || '';

  if (neonUrl) {
    await ensureBetterAuthNeonSchema(neonUrl);
  } else {
    await ensureLocalAuthLoaded();
  }

  const cacheKey = `${neonUrl ? 'neon' : 'local'}|${baseURL}|${Boolean(googleClientId && googleClientSecret)}`;
  if (cachedAuthInstance && cachedAuthKey === cacheKey) {
    return cachedAuthInstance;
  }

  const isHttps = baseURL.startsWith('https://');

  let database: Pool | ReturnType<typeof memoryAdapter>;
  if (neonUrl) {
    if (!cachedNeonPool || cachedNeonPoolUrl !== neonUrl) {
      cachedNeonPool = new Pool({ connectionString: neonUrl });
      cachedNeonPoolUrl = neonUrl;
    }
    database = cachedNeonPool;
  } else {
    database = memoryAdapter(localMemoryStore);
  }

  const socialProviders =
    googleClientId && googleClientSecret
      ? {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        }
      : undefined;

  const instance = betterAuth({
    appName: 'MapaJuda Angola',
    secret,
    baseURL,
    basePath: '/api/auth',
    database,
    trustedOrigins: buildTrustedOrigins(env, baseURL),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 6,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    ...(socialProviders ? { socialProviders } : {}),
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // refresh daily
    },
    advanced: {
      useSecureCookies: isHttps,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: isHttps ? 'none' : 'lax',
        secure: isHttps,
        partitioned: isHttps,
      },
    },
    plugins: [bearer()],
  });

  cachedAuthKey = cacheKey;
  cachedAuthInstance = instance;
  return instance;
}

export function mergeResponseHeaders(
  source: Response,
  extraHeaders: Record<string, string>
): Response {
  const headers = new Headers(source.headers);
  for (const [k, v] of Object.entries(extraHeaders)) {
    headers.set(k, v);
  }
  return new Response(source.body, {
    status: source.status,
    statusText: source.statusText,
    headers,
  });
}

export async function handleBetterAuthRequest(
  request: Request,
  env: RuntimeEnv,
  corsHeaders: Record<string, string>
): Promise<Response> {
  const auth = await getBetterAuth(env, request.url);
  const res = await auth.handler(request);
  if (!getNeonUrl(env) && request.method.toUpperCase() !== 'GET') {
    await flushLocalBetterAuthStore();
  }
  return mergeResponseHeaders(res, corsHeaders);
}

export interface BetterAuthResolvedSession {
  user: {
    id: string;
    email: string;
    name: string;
    image?: string | null;
    emailVerified: boolean;
  };
  session: {
    id: string;
    token: string;
    userId: string;
    expiresAt: Date;
  };
}

export async function resolveBetterAuthSession(
  request: Request,
  env: RuntimeEnv
): Promise<BetterAuthResolvedSession | null> {
  const hasCookie = Boolean(request.headers.get('cookie'));
  const hasAuth = Boolean(request.headers.get('authorization'));
  if (!hasCookie && !hasAuth) return null;

  try {
    const auth = await getBetterAuth(env, request.url);
    const result = (await auth.api.getSession({
      headers: request.headers,
    })) as BetterAuthResolvedSession | null;
    if (!result || !result.user || !result.session) return null;
    return result;
  } catch {
    return null;
  }
}

export interface BetterAuthEmailResult {
  ok: boolean;
  status: number;
  token: string | null;
  userId: string | null;
  setCookies: string[];
  error?: string;
}

function extractSetCookies(headers: Headers): string[] {
  const withGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withGetSetCookie.getSetCookie === 'function') {
    return withGetSetCookie.getSetCookie();
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

/**
 * Performs an internal Better Auth email sign-up, returning the Bearer token + Set-Cookie headers.
 */
export async function signUpEmailWithBetterAuth(
  params: { name: string; email: string; password: string },
  request: Request,
  env: RuntimeEnv
): Promise<BetterAuthEmailResult> {
  const auth = await getBetterAuth(env, request.url);
  const origin = new URL(request.url).origin;
  const internalReq = new Request(`${origin}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: request.headers.get('origin') || origin,
      'User-Agent': request.headers.get('user-agent') || 'mapajuda-web',
    },
    body: JSON.stringify({
      name: params.name,
      email: params.email,
      password: params.password,
    }),
  });

  const res = await auth.handler(internalReq);
  if (!getNeonUrl(env)) {
    await flushLocalBetterAuthStore();
  }

  const body = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: { id?: string };
    message?: string;
    code?: string;
  };

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      token: null,
      userId: null,
      setCookies: [],
      error: body.message || 'Não foi possível criar a conta no Better Auth.',
    };
  }

  const bearerToken = res.headers.get('set-auth-token') || body.token || null;
  return {
    ok: true,
    status: res.status,
    token: bearerToken,
    userId: body.user?.id || null,
    setCookies: extractSetCookies(res.headers),
  };
}

/**
 * Performs an internal Better Auth email sign-in, returning the Bearer token + Set-Cookie headers.
 */
export async function signInEmailWithBetterAuth(
  params: { email: string; password: string },
  request: Request,
  env: RuntimeEnv
): Promise<BetterAuthEmailResult> {
  const auth = await getBetterAuth(env, request.url);
  const origin = new URL(request.url).origin;
  const internalReq = new Request(`${origin}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: request.headers.get('origin') || origin,
      'User-Agent': request.headers.get('user-agent') || 'mapajuda-web',
    },
    body: JSON.stringify({
      email: params.email,
      password: params.password,
    }),
  });

  const res = await auth.handler(internalReq);
  if (!getNeonUrl(env)) {
    await flushLocalBetterAuthStore();
  }

  const body = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: { id?: string };
    message?: string;
  };

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      token: null,
      userId: null,
      setCookies: [],
      error: body.message || 'E-mail ou senha incorretos.',
    };
  }

  const bearerToken = res.headers.get('set-auth-token') || body.token || null;
  return {
    ok: true,
    status: res.status,
    token: bearerToken,
    userId: body.user?.id || null,
    setCookies: extractSetCookies(res.headers),
  };
}

/**
 * Revokes the current Better Auth session (cookie or Bearer token) and returns cookie-clearing headers.
 */
export async function signOutWithBetterAuth(
  request: Request,
  env: RuntimeEnv
): Promise<string[]> {
  try {
    const auth = await getBetterAuth(env, request.url);
    const origin = new URL(request.url).origin;
    const headers = new Headers({
      'Content-Type': 'application/json',
      Origin: request.headers.get('origin') || origin,
    });
    const cookie = request.headers.get('cookie');
    if (cookie) headers.set('cookie', cookie);
    const authorization = request.headers.get('authorization');
    if (authorization) headers.set('authorization', authorization);

    const res = await auth.handler(
      new Request(`${origin}/api/auth/sign-out`, {
        method: 'POST',
        headers,
        body: '{}',
      })
    );
    if (!getNeonUrl(env)) {
      await flushLocalBetterAuthStore();
    }
    return extractSetCookies(res.headers);
  } catch {
    return [];
  }
}
