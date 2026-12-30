import type { AccountRole } from '../types/index.ts';

export interface RuntimeEnv {
  NEON_DATABASE_URL?: string;
  DATABASE_URL?: string;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  VERCEL_URL?: string;
  SESSION_SECRET?: string;
  ADMIN_PASSCODE?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  MAPBOX_ACCESS_TOKEN?: string;
  VITE_MAPBOX_ACCESS_TOKEN?: string;
  ALLOWED_ORIGIN?: string;
  APP_URL?: string;
}

export interface SessionPayload {
  userId: string;
  role: AccountRole;
  name: string;
  email: string;
  exp: number;
  jti: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let ephemeralFallbackSecret: string | null = null;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function randomId(prefix = ''): string {
  const uuid = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  return prefix ? `${prefix}-${uuid}` : uuid;
}

export function generateTrackingPin(): string {
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  const num = ((bytes[0] << 8) | bytes[1]) % 9000 + 1000;
  return `MJ-${num}`;
}

export function getSessionSecret(env: RuntimeEnv): string {
  const configured = (env.BETTER_AUTH_SECRET || env.SESSION_SECRET || '').trim();
  if (configured && configured.length >= 16) return configured;
  if (!ephemeralFallbackSecret) {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    ephemeralFallbackSecret = bytesToHex(bytes);
  }
  return ephemeralFallbackSecret;
}

/**
 * Edge-Safe Password Hashing using standard Web Crypto PBKDF2-SHA256.
 * Runs natively on Cloudflare Workers/Pages, Vercel Edge, and Node.js 18+.
 */
export async function hashPasswordEdge(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const iterations = 100_000;

  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    256
  );

  return `pbkdf2_sha256:${iterations}:${bytesToHex(salt)}:${bytesToHex(new Uint8Array(derivedBits))}`;
}

export async function verifyPasswordEdge(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash || !password) return false;

  if (storedHash.startsWith('pbkdf2_sha256:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const salt = hexToBytes(parts[2]);
    const expected = hexToBytes(parts[3]);
    if (!Number.isFinite(iterations) || iterations < 10_000 || salt.length === 0 || expected.length === 0) {
      return false;
    }

    const keyMaterial = await globalThis.crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );

    const derivedBits = await globalThis.crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      keyMaterial,
      expected.length * 8
    );

    return constantTimeEqual(new Uint8Array(derivedBits), expected);
  }

  return false;
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  return constantTimeEqual(encoder.encode(a), encoder.encode(b));
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

/**
 * Stateless Edge-Safe HMAC-SHA256 Signed Bearer Session Token.
 * Works seamlessly across stateless Vercel & Cloudflare serverless isolates.
 */
export async function signSessionToken(
  data: Omit<SessionPayload, 'exp' | 'jti'>,
  env: RuntimeEnv,
  ttlSeconds = 60 * 60 * 12
): Promise<string> {
  const headerB64 = bytesToBase64Url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'MJ' })));
  const payload: SessionPayload = {
    ...data,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    jti: randomId('tok'),
  };
  const payloadB64 = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const signingInput = `${headerB64}.${payloadB64}`;

  const key = await importHmacKey(getSessionSecret(env));
  const sig = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(signingInput));
  const sigB64 = bytesToBase64Url(new Uint8Array(sig));

  return `${signingInput}.${sigB64}`;
}

export async function verifySessionToken(
  token: string | null | undefined,
  env: RuntimeEnv
): Promise<SessionPayload | null> {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const signingInput = `${headerB64}.${payloadB64}`;
    const key = await importHmacKey(getSessionSecret(env));
    const sigBytes = base64UrlToBytes(sigB64);
    const ok = await globalThis.crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      encoder.encode(signingInput)
    );
    if (!ok) return null;

    const payload = JSON.parse(decoder.decode(base64UrlToBytes(payloadB64))) as SessionPayload;
    if (!payload.userId || !payload.role || typeof payload.exp !== 'number') return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export function getClientIpEdge(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim().slice(0, 64);
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim().slice(0, 64);
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim().slice(0, 64);
  return 'edge-client';
}

/**
 * Dynamic Multi-Domain Origin Trust (Vercel *.vercel.app, Cloudflare *.pages.dev,
 * AI Studio previews, localhost, custom domains via X-Forwarded-Host / ALLOWED_ORIGIN).
 * Never returns wildcard '*' on authenticated API responses.
 */
export function resolveCorsHeaders(request: Request, env: RuntimeEnv): Record<string, string> {
  const origin = request.headers.get('origin')?.trim();
  const baseHeaders: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Expose-Headers': 'set-auth-token',
  };

  if (!origin) return baseHeaders;

  try {
    const originUrl = new URL(origin);
    if (originUrl.protocol !== 'https:' && originUrl.protocol !== 'http:') {
      return baseHeaders;
    }

    const requestHost = (
      request.headers.get('x-forwarded-host') ||
      request.headers.get('host') ||
      ''
    )
      .split(',')[0]
      .trim()
      .toLowerCase();

    const configuredOrigins = (env.ALLOWED_ORIGIN || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const originHost = originUrl.host.toLowerCase();
    const originFull = originUrl.origin.toLowerCase();

    const isSameHost = Boolean(requestHost && originHost === requestHost);
    const isExplicitlyAllowed = configuredOrigins.includes(originFull);
    const isTrustedDeploymentDomain =
      originHost.endsWith('.vercel.app') ||
      originHost.endsWith('.pages.dev') ||
      originHost.endsWith('.run.app') ||
      originHost.startsWith('localhost:') ||
      originHost === 'localhost' ||
      originHost.startsWith('127.0.0.1:');

    if (isSameHost || isExplicitlyAllowed || isTrustedDeploymentDomain) {
      baseHeaders['Access-Control-Allow-Origin'] = originUrl.origin;
      baseHeaders['Access-Control-Allow-Credentials'] = 'true';
    }
  } catch {
    // Malformed origin header — omit ACAO
  }

  return baseHeaders;
}
