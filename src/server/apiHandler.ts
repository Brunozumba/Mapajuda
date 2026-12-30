import type {
  AccountModerationStatus,
  AccountRole,
  AccountUser,
  AdminBroadcast,
  BroadcastPlacement,
  BroadcastTargetPage,
  BroadcastType,
  Campaign,
  DistributionPoint,
  Donation,
  EntityCategoryType,
  FoodSurplus,
  HelpGroup,
  HelpRequest,
  MediaAttachment,
  PageTextsConfig,
  RequestStatus,
  SocialCategory,
  StaffAccessLevel,
  StaffPermission,
  UrgencyLevel,
  Volunteer,
} from '../types/index.ts';
import { REGIONS_ANGOLA } from '../services/territory.ts';
import {
  ALL_STAFF_PERMISSIONS,
  DEFAULT_PAGE_TEXTS,
} from '../services/pageTextDefaults.ts';
import {
  constantTimeStringEqual,
  extractBearerToken,
  generateTrackingPin,
  getClientIpEdge,
  hashPasswordEdge,
  randomId,
  resolveCorsHeaders,
  signSessionToken,
  verifyPasswordEdge,
  verifySessionToken,
  type RuntimeEnv,
  type SessionPayload,
} from './edgeAuth.ts';
import {
  handleBetterAuthRequest,
  isGoogleAuthConfigured,
  resolveBetterAuthSession,
  signInEmailWithBetterAuth,
  signOutWithBetterAuth,
  signUpEmailWithBetterAuth,
} from './betterAuth.ts';
import { API_SECURITY_HEADERS } from './securityHeaders.ts';
import {
  addAuditLogEdge,
  addBroadcastAdminEdge,
  addCampaignEdge,
  addDonationEdge,
  addHelpGroupEdge,
  addHelpRequestEdge,
  addStaffMemberAdminEdge,
  addSupportPointEdge,
  addSurplusEdge,
  addTeamMemberToAccountEdge,
  addTransparencyReportAdminEdge,
  addVolunteerEdge,
  adminUpdateHelpRequestEdge,
  applyToVolunteerTaskEdge,
  batchAssumeHelpRequestsEdge,
  confirmAnonymousResolutionEdge,
  deleteAccountAdminEdge,
  deleteBroadcastAdminEdge,
  deleteCampaignAdminEdge,
  deleteHelpGroupAdminEdge,
  deleteHelpRequestAdminEdge,
  deleteStaffMemberAdminEdge,
  deleteSupportPointAdminEdge,
  findAccountByEmailEdge,
  findAccountByIdEdge,
  findStaffByEmailEdge,
  getAdminOverviewEdge,
  getAdminPasswordHashEdge,
  getAuditLogsEdge,
  getBootstrapPayloadEdge,
  getSiteConfigEdge,
  isNeonConfiguredEdge,
  joinHelpGroupEdge,
  recordPageVisitEdge,
  registerAccountEdge,
  removeTeamMemberFromAccountEdge,
  reportHelpRequestSpamEdge,
  reserveSurplusEdge,
  resolveHelpRequestWithReportEdge,
  sanitizeAccount,
  setAdminPasswordHashEdge,
  updateAccountAdminEdge,
  updateBroadcastAdminEdge,
  updateCampaignAdminEdge,
  updateHelpGroupAdminEdge,
  updateHelpRequestStatusEdge,
  updateSiteConfigAdminEdge,
  updateStaffMemberAdminEdge,
  updateSupportPointAdminEdge,
} from './edgeDb.ts';

const VALID_CATEGORIES = new Set<SocialCategory>([
  'alimentacao',
  'agua',
  'energia',
  'saude',
  'habitacao',
  'educacao',
  'emprego',
  'vulneraveis',
]);

const VALID_URGENCIES = new Set<UrgencyLevel>(['low', 'normal', 'high', 'urgent']);

const VALID_STATUSES = new Set<RequestStatus>([
  'pending_review',
  'approved',
  'matched',
  'in_progress',
  'fulfilled',
  'cancelled',
  'expired',
  'rejected',
]);

const VALID_PUBLIC_ROLES = new Set<AccountRole>(['cidadao', 'ong', 'empresa', 'governo']);

const VALID_ENTITY_TYPES = new Set<EntityCategoryType>([
  'ong',
  'associacao',
  'cooperativa',
  'empresa',
  'igreja_comunidade',
  'governo',
  'outro',
  'cidadao',
]);

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

const ipHourlyHits = new Map<string, number[]>();
const scopedRateLimits = new Map<string, number[]>();

export function resetRateLimitStoreForTests(): void {
  ipHourlyHits.clear();
  scopedRateLimits.clear();
}

function checkHourlyRateLimit(ip: string, limitPerHour: number): boolean {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const recent = (ipHourlyHits.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= limitPerHour) {
    ipHourlyHits.set(ip, recent);
    return false;
  }
  recent.push(now);
  ipHourlyHits.set(ip, recent);
  return true;
}

function checkScopedRateLimit(
  scope: string,
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucketKey = `${scope}:${key}`;
  const recent = (scopedRateLimits.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= limit) {
    scopedRateLimits.set(bucketKey, recent);
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  scopedRateLimits.set(bucketKey, recent);
  return { allowed: true, retryAfterSec: 0 };
}

function decodeBase64Prefix(base64Payload: string, maxBytes = 16): Uint8Array | null {
  try {
    // 24 base64 chars decode to 18 bytes — sufficient for all supported file magic headers
    const slice = base64Payload.slice(0, Math.ceil(maxBytes / 3) * 4);
    const binary = atob(slice);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Verifies the real binary file header (magic bytes) of uploaded Base64 media
 * to prevent disguised/polyglot file upload attacks.
 */
export function hasValidMediaMagicBytes(mimeType: string, base64Payload: string): boolean {
  const bytes = decodeBase64Prefix(base64Payload, 16);
  if (!bytes || bytes.length < 4) return false;

  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  if (mimeType === 'video/mp4' || mimeType === 'video/quicktime') {
    // ISO Base Media File Format: bytes 4..7 == 'ftyp'
    return (
      bytes.length >= 8 &&
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70
    );
  }
  if (mimeType === 'video/webm') {
    // EBML header: 1A 45 DF A3
    return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  }
  return false;
}

function cleanText(value: unknown, maxLen = 240): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function cleanEmail(value: unknown): string {
  const cleaned = cleanText(value, 140).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) return '';
  return cleaned;
}

function cleanOptionalUrl(value: unknown): string | undefined {
  const raw = cleanText(value, 300);
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function cleanResolutionPhoto(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 460_000) return undefined;
  const match = trimmed.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (match && hasValidMediaMagicBytes(match[1], match[2])) {
    return trimmed;
  }
  return undefined;
}

function cleanMediaAttachments(raw: unknown): MediaAttachment[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const result: MediaAttachment[] = [];

  for (const item of raw.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim().toLowerCase() : '';
    const dataUrl = typeof obj.dataUrl === 'string' ? obj.dataUrl.trim() : '';
    const fileName = cleanText(obj.fileName, 60) || undefined;

    if (ALLOWED_IMAGE_MIMES.has(mimeType)) {
      const payload = dataUrl.slice(dataUrl.indexOf(',') + 1);
      if (
        dataUrl.length <= 460_000 &&
        dataUrl.startsWith(`data:${mimeType};base64,`) &&
        /^[A-Za-z0-9+/=]+$/.test(payload) &&
        hasValidMediaMagicBytes(mimeType, payload)
      ) {
        result.push({
          id: randomId('med'),
          type: 'image',
          mimeType,
          dataUrl,
          fileName,
        });
      }
    } else if (ALLOWED_VIDEO_MIMES.has(mimeType)) {
      const payload = dataUrl.slice(dataUrl.indexOf(',') + 1);
      // Base64 overhead for <=3.5MB binary is ~4.9MB string
      if (
        dataUrl.length <= 5_000_000 &&
        dataUrl.startsWith(`data:${mimeType};base64,`) &&
        /^[A-Za-z0-9+/=]+$/.test(payload) &&
        hasValidMediaMagicBytes(mimeType, payload)
      ) {
        result.push({
          id: randomId('med'),
          type: 'video',
          mimeType,
          dataUrl,
          fileName,
        });
      }
    }
  }

  return result.length > 0 ? result : undefined;
}

function clampCoord(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function applyPrivacyJitter(lat: number, lng: number) {
  const offsetLat = (Math.random() - 0.5) * 0.008;
  const offsetLng = (Math.random() - 0.5) * 0.008;
  return {
    lat: Number((lat + offsetLat).toFixed(5)),
    lng: Number((lng + offsetLng).toFixed(5)),
  };
}

function pickCampaignImage(category: SocialCategory): string {
  if (category === 'saude') return '/src/assets/images/angola_health_mobile_clinic_1798319721043.jpg';
  if (category === 'educacao' || category === 'emprego') {
    return '/src/assets/images/angola_school_youth_kit_1798319721060.jpg';
  }
  if (category === 'energia' || category === 'agua') {
    return '/src/assets/images/angola_water_energy_utilities_1798322259953.jpg';
  }
  return '/src/assets/images/angola_food_water_aid_1798319720068.jpg';
}

function jsonResponse(
  data: unknown,
  status = 200,
  corsHeaders: Record<string, string> = {},
  options?: { setCookies?: string[]; authToken?: string | null; extraHeaders?: Record<string, string> }
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...API_SECURITY_HEADERS,
    ...corsHeaders,
    ...(options?.extraHeaders || {}),
  });
  if (options?.authToken) {
    headers.set('set-auth-token', options.authToken);
  }
  if (options?.setCookies) {
    for (const cookie of options.setCookies) {
      headers.append('Set-Cookie', cookie);
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}

const CUSTOM_AUTH_ROUTES = new Set([
  '/api/auth/status',
  '/api/auth/me',
  '/api/auth/register',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/complete-profile',
  '/api/auth/admin-bootstrap',
  '/api/auth/admin-login',
]);

async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function isAccountRestricted(acc: {
  suspended?: boolean;
  blocked?: boolean;
  banned?: boolean;
  moderationStatus?: string;
}): boolean {
  return Boolean(
    acc.suspended ||
      acc.blocked ||
      acc.banned ||
      acc.moderationStatus === 'suspended' ||
      acc.moderationStatus === 'blocked' ||
      acc.moderationStatus === 'banned'
  );
}

async function resolveAccountUserFromSession(
  session: SessionPayload,
  env: RuntimeEnv
): Promise<AccountUser | null> {
  if (session.role === 'admin') {
    if (session.userId === 'admin-root') {
      return {
        id: 'admin-root',
        name: 'Super Admin MapaJuda',
        organizationName: 'Equipa Gestora MapaJuda Angola',
        entityType: 'outro',
        email: 'admin@mapajuda.ao',
        phone: '+244 923 410 220',
        role: 'admin',
        province: 'Luanda',
        municipality: 'Luanda',
        approvalStatus: 'approved',
        verified: true,
        createdAt: new Date().toISOString(),
      };
    }
    const staff = await findStaffByEmailEdge(session.email, env);
    if (!staff || staff.status === 'suspended') return null;
    return {
      id: staff.id,
      name: staff.name,
      organizationName: `Equipa Interna · ${staff.department}`,
      entityType: 'outro',
      email: staff.email,
      phone: '+244',
      role: 'admin',
      province: 'Luanda',
      municipality: 'Luanda',
      approvalStatus: 'approved',
      verified: true,
      staffAccessLevel: staff.accessLevel,
      staffPermissions: staff.permissions,
      createdAt: staff.createdAt,
    };
  }

  const accById = await findAccountByIdEdge(session.userId, env);
  const acc = accById || (session.email ? await findAccountByEmailEdge(session.email, env) : null);
  if (acc) {
    if (isAccountRestricted(acc)) return null;
    return sanitizeAccount(acc);
  }

  // Better Auth authenticated user without a MapaJuda profile yet (e.g., first-time OAuth)
  if (session.email) {
    return registerAccountEdge(
      {
        id: session.userId,
        name: session.name || session.email.split('@')[0],
        entityType: 'cidadao',
        focusAreas: [],
        hasPhysicalPoint: false,
        email: session.email,
        phone: '',
        role: 'cidadao',
        province: 'Luanda',
        municipality: 'Luanda',
        passwordHash: '',
        approvalStatus: 'approved',
        verified: true,
        suspended: false,
        teamMembers: [],
        createdAt: new Date().toISOString(),
      },
      env
    );
  }

  return null;
}

async function resolveSession(
  request: Request,
  env: RuntimeEnv
): Promise<SessionPayload | null> {
  // 1. Primary: Better Auth session (validates both HttpOnly cookies and Bearer token)
  const baSession = await resolveBetterAuthSession(request, env);
  if (baSession?.user?.email) {
    const email = baSession.user.email.trim().toLowerCase();
    const exp = Math.floor(new Date(baSession.session.expiresAt).getTime() / 1000);

    const staff = await findStaffByEmailEdge(email, env);
    if (staff) {
      if (staff.status === 'suspended') return null;
      return {
        userId: staff.id,
        role: 'admin',
        name: staff.name,
        email: staff.email,
        exp,
        jti: baSession.session.id,
      };
    }

    const account = await findAccountByEmailEdge(email, env);
    if (account) {
      if (isAccountRestricted(account)) return null;
      return {
        userId: account.id,
        role: account.role,
        name: account.organizationName || account.name,
        email: account.email,
        exp,
        jti: baSession.session.id,
      };
    }

    return {
      userId: baSession.user.id,
      role: 'cidadao',
      name: baSession.user.name || email.split('@')[0],
      email,
      exp,
      jti: baSession.session.id,
    };
  }

  // 2. Fallback: HMAC Bearer token (used for Chave Mestre ADMIN_PASSCODE root sessions)
  const token = extractBearerToken(request);
  return verifySessionToken(token, env);
}

/**
 * Pure Web Standard Edge/Serverless API Handler.
 * Runs identically on Cloudflare Pages Functions, Vercel Edge/Serverless Functions,
 * and Node.js Express dev server.
 */
export async function handleApiRequest(request: Request, env: RuntimeEnv): Promise<Response> {
  const corsHeaders = resolveCorsHeaders(request, env);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  try {
    // --- Health & Public Config ---
    if (method === 'GET' && pathname === '/api/health') {
      return jsonResponse(
        {
          ok: true,
          service: 'mapajuda-angola-api',
          runtime: 'vercel-nodejs-compatible',
          authEngine: 'better-auth',
          googleAuthEnabled: isGoogleAuthConfigured(env),
          database: isNeonConfiguredEdge(env) ? 'neon-postgresql' : 'local-persistent',
          timestamp: new Date().toISOString(),
        },
        200,
        corsHeaders
      );
    }

    if (method === 'GET' && pathname === '/api/config') {
      const publicMapboxToken = (
        env.MAPBOX_ACCESS_TOKEN ||
        env.VITE_MAPBOX_ACCESS_TOKEN ||
        ''
      ).trim();
      return jsonResponse(
        {
          platformName: 'MapaJuda',
          country: 'Angola',
          defaultCenter: { lat: -8.8383, lng: 13.2344 },
          mapboxToken: publicMapboxToken,
          hasMapboxToken: Boolean(publicMapboxToken),
          authEngine: 'better-auth',
          googleAuthEnabled: isGoogleAuthConfigured(env),
          databaseEngine: isNeonConfiguredEdge(env) ? 'neon-postgresql' : 'local-persistent',
        },
        200,
        corsHeaders
      );
    }

    if (method === 'GET' && pathname === '/api/bootstrap') {
      const payload = await getBootstrapPayloadEdge(env);
      return jsonResponse(payload, 200, corsHeaders);
    }

    // --- Native Better Auth Endpoints (/api/auth/ok, /sign-up/*, /sign-in/*, /get-session, /callback/*, etc.) ---
    if (pathname.startsWith('/api/auth/') && !CUSTOM_AUTH_ROUTES.has(pathname)) {
      const clientIp = getClientIpEdge(request);
      if (method === 'POST' && pathname === '/api/auth/sign-in/email') {
        const rl = checkScopedRateLimit('auth_login', clientIp, 15, 15 * 60 * 1000);
        if (!rl.allowed) {
          return jsonResponse(
            { error: 'Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente.' },
            429,
            corsHeaders,
            { extraHeaders: { 'Retry-After': String(rl.retryAfterSec) } }
          );
        }
        const cloned = request.clone();
        const previewBody = await parseJsonBody(cloned);
        const loginEmail = cleanEmail(previewBody.email);
        if (loginEmail) {
          const staff = await findStaffByEmailEdge(loginEmail, env);
          if (staff && staff.status === 'suspended') {
            return jsonResponse(
              { error: 'O acesso deste funcionário encontra-se suspenso.' },
              403,
              corsHeaders
            );
          }
          const existingAccount = await findAccountByEmailEdge(loginEmail, env);
          if (existingAccount && isAccountRestricted(existingAccount)) {
            return jsonResponse(
              {
                error: existingAccount.moderationReason
                  ? `Esta conta encontra-se restrita. Motivo: ${existingAccount.moderationReason}`
                  : 'Esta conta encontra-se suspensa ou bloqueada pela moderação.',
              },
              403,
              corsHeaders
            );
          }
        }
      } else if (method === 'POST' && pathname === '/api/auth/sign-up/email') {
        const rl = checkScopedRateLimit('auth_register', clientIp, 10, 60 * 60 * 1000);
        if (!rl.allowed) {
          return jsonResponse(
            { error: 'Limite de registos temporariamente atingido. Tente novamente mais tarde.' },
            429,
            corsHeaders,
            { extraHeaders: { 'Retry-After': String(rl.retryAfterSec) } }
          );
        }
      }
      return handleBetterAuthRequest(request, env, { ...API_SECURITY_HEADERS, ...corsHeaders });
    }

    // --- Authentication Status, Profile & Better Auth Bridged Account Routes ---
    if (method === 'GET' && (pathname === '/api/auth/status' || pathname === '/api/auth/me')) {
      const envPasscode = env.ADMIN_PASSCODE?.trim();
      const savedHash = await getAdminPasswordHashEdge(env);
      const session = await resolveSession(request, env);
      const user = session ? await resolveAccountUserFromSession(session, env) : null;
      const baSession = await resolveBetterAuthSession(request, env);

      return jsonResponse(
        {
          adminConfigured: Boolean(envPasscode || savedHash),
          envAdminActive: Boolean(envPasscode),
          authEngine: 'better-auth',
          googleAuthEnabled: isGoogleAuthConfigured(env),
          token: baSession?.session?.token || null,
          user,
        },
        200,
        corsHeaders
      );
    }

    if (method === 'POST' && pathname === '/api/auth/complete-profile') {
      const session = await resolveSession(request, env);
      if (!session || !session.email) {
        return jsonResponse({ error: 'Inicie sessão para completar o perfil.' }, 401, corsHeaders);
      }
      const body = await parseJsonBody(request);
      const name = cleanText(body.name, 100) || session.name;
      const phone = cleanText(body.phone, 40);
      const role: AccountRole = VALID_PUBLIC_ROLES.has(body.role as AccountRole)
        ? (body.role as AccountRole)
        : 'ong';
      const entityType: EntityCategoryType = VALID_ENTITY_TYPES.has(
        body.entityType as EntityCategoryType
      )
        ? (body.entityType as EntityCategoryType)
        : role === 'cidadao'
        ? 'cidadao'
        : role === 'empresa'
        ? 'empresa'
        : role === 'governo'
        ? 'governo'
        : 'ong';
      const focusAreas = Array.isArray(body.focusAreas)
        ? body.focusAreas
            .filter((c): c is SocialCategory => VALID_CATEGORIES.has(c as SocialCategory))
            .slice(0, 6)
        : [];
      const isInstitutional = role !== 'cidadao';

      const existing = await findAccountByEmailEdge(session.email, env);
      if (existing) {
        const updated = await updateAccountAdminEdge(
          existing.id,
          {
            name,
            organizationName: isInstitutional
              ? cleanText(body.organizationName, 140) || name
              : undefined,
            phone: phone || existing.phone,
            province: cleanText(body.province, 80) || existing.province,
            municipality: cleanText(body.municipality, 80) || existing.municipality,
            role,
            entityType,
          },
          env
        );
        return jsonResponse({ user: updated || sanitizeAccount(existing) }, 200, corsHeaders);
      }

      const created = await registerAccountEdge(
        {
          id: session.userId,
          name,
          organizationName: isInstitutional
            ? cleanText(body.organizationName, 140) || name
            : undefined,
          entityType,
          focusAreas,
          physicalAddress: cleanText(body.physicalAddress, 180) || undefined,
          hasPhysicalPoint: Boolean(body.hasPhysicalPoint && isInstitutional),
          email: session.email,
          phone,
          role,
          province: cleanText(body.province, 80) || 'Luanda',
          municipality: cleanText(body.municipality, 80) || 'Luanda',
          registrationCode: cleanText(body.registrationCode, 60) || undefined,
          passwordHash: '',
          approvalStatus: isInstitutional ? 'pending_approval' : 'approved',
          verified: false,
          suspended: false,
          teamMembers: [],
          createdAt: new Date().toISOString(),
        },
        env
      );
      return jsonResponse({ user: created }, 201, corsHeaders);
    }

    if (method === 'POST' && pathname === '/api/auth/register') {
      const rl = checkScopedRateLimit('auth_register', getClientIpEdge(request), 10, 60 * 60 * 1000);
      if (!rl.allowed) {
        return jsonResponse(
          { error: 'Limite de registos atingido. Tente novamente mais tarde.' },
          429,
          corsHeaders,
          { extraHeaders: { 'Retry-After': String(rl.retryAfterSec) } }
        );
      }
      const body = await parseJsonBody(request);
      const name = cleanText(body.name, 100);
      const email = cleanEmail(body.email);
      const phone = cleanText(body.phone, 40);
      const password = typeof body.password === 'string' ? body.password : '';
      const role: AccountRole = VALID_PUBLIC_ROLES.has(body.role as AccountRole)
        ? (body.role as AccountRole)
        : 'ong';
      const entityType: EntityCategoryType = VALID_ENTITY_TYPES.has(
        body.entityType as EntityCategoryType
      )
        ? (body.entityType as EntityCategoryType)
        : role === 'cidadao'
        ? 'cidadao'
        : role === 'empresa'
        ? 'empresa'
        : role === 'governo'
        ? 'governo'
        : 'ong';

      if (!name || !email || !phone) {
        return jsonResponse(
          { error: 'Preencha nome, e-mail válido e telefone/WhatsApp.' },
          400,
          corsHeaders
        );
      }
      if (password.length < 6) {
        return jsonResponse(
          { error: 'A senha deve ter pelo menos 6 caracteres.' },
          400,
          corsHeaders
        );
      }
      const existing = await findAccountByEmailEdge(email, env);
      if (existing) {
        return jsonResponse(
          { error: 'Este e-mail já está registado. Clique em Entrar.' },
          409,
          corsHeaders
        );
      }

      const focusAreas = Array.isArray(body.focusAreas)
        ? body.focusAreas
            .filter((c): c is SocialCategory => VALID_CATEGORIES.has(c as SocialCategory))
            .slice(0, 6)
        : [];
      const isInstitutional = role !== 'cidadao';

      const baSignUp = await signUpEmailWithBetterAuth({ name, email, password }, request, env);
      if (!baSignUp.ok || !baSignUp.token) {
        return jsonResponse(
          { error: baSignUp.error || 'Este e-mail já está registado. Clique em Entrar.' },
          baSignUp.status >= 400 ? baSignUp.status : 409,
          corsHeaders
        );
      }

      const newAccount = {
        id: baSignUp.userId || randomId('acc'),
        name,
        organizationName: isInstitutional
          ? cleanText(body.organizationName, 140) || name
          : undefined,
        entityType,
        focusAreas,
        physicalAddress: cleanText(body.physicalAddress, 180) || undefined,
        hasPhysicalPoint: Boolean(body.hasPhysicalPoint && isInstitutional),
        email,
        phone,
        role,
        province: cleanText(body.province, 80) || 'Luanda',
        municipality: cleanText(body.municipality, 80) || 'Luanda',
        registrationCode: cleanText(body.registrationCode, 60) || undefined,
        passwordHash: '',
        approvalStatus: isInstitutional ? ('pending_approval' as const) : ('approved' as const),
        verified: false,
        suspended: false,
        teamMembers: [],
        createdAt: new Date().toISOString(),
      };

      const user = await registerAccountEdge(newAccount, env);

      await addAuditLogEdge(
        {
          userId: user.id,
          userName: user.organizationName || user.name,
          userRole: user.role,
          action: 'REGISTER_ACCOUNT',
          entity: 'account',
          entityId: user.id,
          details: `Nova conta (${entityType}) registada via Better Auth em ${user.municipality}, ${user.province}.`,
          ip: getClientIpEdge(request),
        },
        env
      );

      return jsonResponse(
        { token: baSignUp.token, user, authProvider: 'better-auth' },
        201,
        corsHeaders,
        { setCookies: baSignUp.setCookies, authToken: baSignUp.token }
      );
    }

    // --- Public Visit Analytics Endpoint ---
    if (method === 'POST' && pathname === '/api/analytics/visit') {
      const body = await parseJsonBody(request);
      const page = cleanText(body.page, 40) || 'home';
      const event = cleanText(body.event, 40) || 'page_view';
      const clientIp = getClientIpEdge(request);
      const visitorHash = cleanText(body.visitorId, 32) || `ip-${clientIp.slice(0, 16)}`;
      const analytics = await recordPageVisitEdge(page, event, visitorHash, env);
      return jsonResponse({ ok: true, totalVisits: analytics.totalVisits }, 200, corsHeaders);
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const rl = checkScopedRateLimit('auth_login', getClientIpEdge(request), 15, 15 * 60 * 1000);
      if (!rl.allowed) {
        return jsonResponse(
          { error: 'Muitas tentativas de acesso. Aguarde alguns minutos.' },
          429,
          corsHeaders,
          { extraHeaders: { 'Retry-After': String(rl.retryAfterSec) } }
        );
      }
      const body = await parseJsonBody(request);
      const email = cleanEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!email || !password) {
        return jsonResponse({ error: 'Informe o e-mail e a senha.' }, 400, corsHeaders);
      }

      // Check moderation status before issuing any Better Auth session
      const staff = await findStaffByEmailEdge(email, env);
      if (staff && staff.status === 'suspended') {
        return jsonResponse(
          { error: 'O acesso deste funcionário encontra-se suspenso.' },
          403,
          corsHeaders
        );
      }

      const account = await findAccountByEmailEdge(email, env);
      if (account) {
        if (account.banned || account.moderationStatus === 'banned') {
          return jsonResponse(
            {
              error: `Esta conta foi banida permanentemente.${account.moderationReason ? ` Motivo: ${account.moderationReason}` : ''}`,
            },
            403,
            corsHeaders
          );
        }
        if (account.blocked || account.moderationStatus === 'blocked') {
          return jsonResponse(
            {
              error: `Esta conta encontra-se bloqueada.${account.moderationReason ? ` Motivo: ${account.moderationReason}` : ''}`,
            },
            403,
            corsHeaders
          );
        }
        if (account.suspended || account.moderationStatus === 'suspended') {
          return jsonResponse(
            {
              error: `Esta conta foi suspensa temporariamente.${account.moderationReason ? ` Motivo: ${account.moderationReason}` : ''}`,
            },
            403,
            corsHeaders
          );
        }
      }

      // Authenticate via Better Auth first
      let baLogin = await signInEmailWithBetterAuth({ email, password }, request, env);

      // One-time transparent migration into Better Auth for pre-existing/legacy password hashes
      if (!baLogin.ok) {
        if (staff && staff.passwordHash && (await verifyPasswordEdge(password, staff.passwordHash))) {
          baLogin = await signUpEmailWithBetterAuth(
            { name: staff.name, email: staff.email, password },
            request,
            env
          );
        } else if (
          account &&
          account.passwordHash &&
          (await verifyPasswordEdge(password, account.passwordHash))
        ) {
          baLogin = await signUpEmailWithBetterAuth(
            { name: account.name, email: account.email, password },
            request,
            env
          );
        }
      }

      if (!baLogin.ok || !baLogin.token) {
        return jsonResponse({ error: 'E-mail ou senha incorretos.' }, 401, corsHeaders);
      }

      if (staff) {
        const user: AccountUser = {
          id: staff.id,
          name: staff.name,
          organizationName: `Equipa Interna · ${staff.department}`,
          entityType: 'outro',
          email: staff.email,
          phone: '+244',
          role: 'admin',
          province: 'Luanda',
          municipality: 'Luanda',
          approvalStatus: 'approved',
          verified: true,
          staffAccessLevel: staff.accessLevel,
          staffPermissions: staff.permissions,
          createdAt: staff.createdAt,
        };
        await addAuditLogEdge(
          {
            userId: staff.id,
            userName: staff.name,
            userRole: staff.accessLevel,
            action: 'STAFF_LOGIN',
            entity: 'staff',
            entityId: staff.id,
            details: `Funcionário "${staff.name}" (${staff.accessLevel}) iniciou sessão via Better Auth.`,
            ip: getClientIpEdge(request),
          },
          env
        );
        return jsonResponse(
          { token: baLogin.token, user, authProvider: 'better-auth' },
          200,
          corsHeaders,
          { setCookies: baLogin.setCookies, authToken: baLogin.token }
        );
      }

      const user = account
        ? sanitizeAccount(account)
        : await registerAccountEdge(
            {
              id: baLogin.userId || randomId('acc'),
              name: email.split('@')[0],
              entityType: 'cidadao',
              focusAreas: [],
              hasPhysicalPoint: false,
              email,
              phone: '',
              role: 'cidadao',
              province: 'Luanda',
              municipality: 'Luanda',
              passwordHash: '',
              approvalStatus: 'approved',
              verified: true,
              suspended: false,
              teamMembers: [],
              createdAt: new Date().toISOString(),
            },
            env
          );

      return jsonResponse(
        { token: baLogin.token, user, authProvider: 'better-auth' },
        200,
        corsHeaders,
        { setCookies: baLogin.setCookies, authToken: baLogin.token }
      );
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      const clearCookies = await signOutWithBetterAuth(request, env);
      return jsonResponse({ ok: true }, 200, corsHeaders, { setCookies: clearCookies });
    }

    // --- Admin Bootstrap & Login ---
    if (
      method === 'POST' &&
      (pathname === '/api/auth/admin-bootstrap' || pathname === '/api/admin/bootstrap')
    ) {
      const envPasscode = env.ADMIN_PASSCODE?.trim();
      const existingHash = await getAdminPasswordHashEdge(env);
      if (envPasscode || existingHash) {
        return jsonResponse(
          { error: 'O acesso administrativo já está configurado.' },
          409,
          corsHeaders
        );
      }
      const body = await parseJsonBody(request);
      const password = typeof body.password === 'string' ? body.password.trim() : '';
      if (password.length < 8) {
        return jsonResponse(
          { error: 'Defina uma senha de administrador com pelo menos 8 caracteres.' },
          400,
          corsHeaders
        );
      }

      const hash = await hashPasswordEdge(password);
      await setAdminPasswordHashEdge(hash, env);
      const token = await signSessionToken(
        {
          userId: 'admin-root',
          role: 'admin',
          name: 'Super Admin MapaJuda',
          email: 'admin@mapajuda.ao',
        },
        env
      );

      const user: AccountUser = {
        id: 'admin-root',
        name: 'Super Admin MapaJuda',
        organizationName: 'Equipa Gestora MapaJuda Angola',
        entityType: 'outro',
        email: 'admin@mapajuda.ao',
        phone: '+244 923 410 220',
        role: 'admin',
        province: 'Luanda',
        municipality: 'Luanda',
        approvalStatus: 'approved',
        verified: true,
        createdAt: new Date().toISOString(),
      };

      await addAuditLogEdge(
        {
          userId: 'admin-root',
          userName: 'Super Admin MapaJuda',
          userRole: 'admin',
          action: 'ADMIN_BOOTSTRAP',
          entity: 'system',
          entityId: 'admin-root',
          details: 'Configuração inicial da palavra-passe de Super Admin concluída.',
          ip: getClientIpEdge(request),
        },
        env
      );

      return jsonResponse({ token, user }, 201, corsHeaders);
    }

    if (
      method === 'POST' &&
      (pathname === '/api/auth/admin-login' || pathname === '/api/admin/login')
    ) {
      const clientIp = getClientIpEdge(request);
      const rl = checkScopedRateLimit('admin_login', clientIp, 10, 15 * 60 * 1000);
      if (!rl.allowed) {
        return jsonResponse(
          { error: 'Muitas tentativas falhadas de acesso administrativo. Aguarde 15 minutos.' },
          429,
          corsHeaders,
          { extraHeaders: { 'Retry-After': String(rl.retryAfterSec) } }
        );
      }

      const body = await parseJsonBody(request);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!password) {
        return jsonResponse({ error: 'Introduza a senha de administrador.' }, 400, corsHeaders);
      }

      const envPasscode = env.ADMIN_PASSCODE?.trim();
      const savedHash = await getAdminPasswordHashEdge(env);
      let ok = false;
      if (envPasscode) {
        ok = constantTimeStringEqual(password, envPasscode);
      } else if (savedHash) {
        ok = await verifyPasswordEdge(password, savedHash);
      } else {
        return jsonResponse(
          { error: 'Configure primeiro a senha do administrador.' },
          400,
          corsHeaders
        );
      }

      if (!ok) {
        await addAuditLogEdge(
          {
            userId: 'anonymous',
            userName: 'Tentativa Admin',
            userRole: 'anonymous',
            action: 'ADMIN_LOGIN_FAILED',
            entity: 'auth',
            entityId: 'admin-root',
            details: 'Tentativa falhada de autenticação no painel administrativo.',
            ip: clientIp,
          },
          env
        );
        return jsonResponse({ error: 'Senha de administrador incorreta.' }, 401, corsHeaders);
      }

      const token = await signSessionToken(
        {
          userId: 'admin-root',
          role: 'admin',
          name: 'Super Admin MapaJuda',
          email: 'admin@mapajuda.ao',
        },
        env
      );
      const user: AccountUser = {
        id: 'admin-root',
        name: 'Super Admin MapaJuda',
        organizationName: 'Equipa Gestora MapaJuda Angola',
        entityType: 'outro',
        email: 'admin@mapajuda.ao',
        phone: '+244 923 410 220',
        role: 'admin',
        province: 'Luanda',
        municipality: 'Luanda',
        approvalStatus: 'approved',
        verified: true,
        createdAt: new Date().toISOString(),
      };
      return jsonResponse({ token, user }, 200, corsHeaders);
    }

    // --- Organization Panel Routes (Authenticated Account Required) ---
    if (method === 'POST' && pathname === '/api/org/requests/batch-assume') {
      const session = await resolveSession(request, env);
      if (!session) {
        return jsonResponse({ error: 'Inicie sessão para continuar.' }, 401, corsHeaders);
      }
      const body = await parseJsonBody(request);
      const ids = Array.isArray(body.ids)
        ? body.ids.map((id) => cleanText(id, 60)).filter(Boolean).slice(0, 25)
        : [];
      if (ids.length === 0) {
        return jsonResponse(
          { error: 'Selecione pelo menos um pedido de ajuda.' },
          400,
          corsHeaders
        );
      }
      const account =
        session.role !== 'admin' ? await findAccountByIdEdge(session.userId, env) : null;
      if (account?.suspended) {
        return jsonResponse({ error: 'Conta suspensa pela moderação.' }, 403, corsHeaders);
      }
      const orgName = account?.organizationName || session.name || 'Entidade Parceira';
      const updated = await batchAssumeHelpRequestsEdge(ids, session.userId, orgName, env);

      await addAuditLogEdge(
        {
          userId: session.userId,
          userName: orgName,
          userRole: session.role,
          action: 'ORG_BATCH_ASSUME',
          entity: 'help_request',
          entityId: ids.join(','),
          details: `${orgName} assumiu ${updated.length} caso(s) em lote.`,
          ip: getClientIpEdge(request),
        },
        env
      );
      return jsonResponse({ updated, count: updated.length }, 200, corsHeaders);
    }

    const orgResolveMatch = pathname.match(/^\/api\/org\/requests\/([^/]+)\/resolve$/);
    if (method === 'POST' && orgResolveMatch) {
      const session = await resolveSession(request, env);
      if (!session) {
        return jsonResponse({ error: 'Inicie sessão para continuar.' }, 401, corsHeaders);
      }
      const id = cleanText(decodeURIComponent(orgResolveMatch[1]), 60);
      const body = await parseJsonBody(request);
      const summary = cleanText(body.resolutionSummary, 600);
      if (!summary) {
        return jsonResponse(
          { error: 'Descreva brevemente o que foi feito na resolução.' },
          400,
          corsHeaders
        );
      }
      const photoUrl = cleanResolutionPhoto(body.resolutionPhotoUrl);
      const account =
        session.role !== 'admin' ? await findAccountByIdEdge(session.userId, env) : null;
      if (account?.suspended) {
        return jsonResponse({ error: 'Conta suspensa pela moderação.' }, 403, corsHeaders);
      }
      const orgName = account?.organizationName || session.name || 'Entidade Parceira';
      const updated = await resolveHelpRequestWithReportEdge(
        id,
        session.userId,
        orgName,
        summary,
        env,
        photoUrl
      );
      if (!updated) {
        return jsonResponse({ error: 'Registo não encontrado.' }, 404, corsHeaders);
      }

      await addAuditLogEdge(
        {
          userId: session.userId,
          userName: orgName,
          userRole: session.role,
          action: 'ORG_RESOLVE_REQUEST',
          entity: 'help_request',
          entityId: id,
          details: `${orgName} concluiu "${updated.safeDisplayName}" com relatório.`,
          ip: getClientIpEdge(request),
        },
        env
      );
      return jsonResponse({ request: updated }, 200, corsHeaders);
    }

    if (method === 'POST' && pathname === '/api/org/team') {
      const session = await resolveSession(request, env);
      if (!session) {
        return jsonResponse({ error: 'Inicie sessão para continuar.' }, 401, corsHeaders);
      }
      const body = await parseJsonBody(request);
      const memberName = cleanText(body.name, 100);
      const memberEmail = cleanEmail(body.email);
      const roleTitle = cleanText(body.roleTitle, 80) || 'Colaborador de Campo';
      if (!memberName || !memberEmail) {
        return jsonResponse(
          { error: 'Informe o nome e o e-mail do colaborador.' },
          400,
          corsHeaders
        );
      }
      const updated = await addTeamMemberToAccountEdge(
        session.userId,
        { name: memberName, email: memberEmail, roleTitle },
        env
      );
      if (!updated) {
        return jsonResponse({ error: 'Conta institucional não encontrada.' }, 404, corsHeaders);
      }
      await addAuditLogEdge(
        {
          userId: session.userId,
          userName: updated.organizationName || updated.name,
          userRole: updated.role,
          action: 'ORG_ADD_TEAM_MEMBER',
          entity: 'account',
          entityId: updated.id,
          details: `Colaborador ${memberName} (${roleTitle}) adicionado à equipa.`,
          ip: getClientIpEdge(request),
        },
        env
      );
      return jsonResponse({ user: updated }, 201, corsHeaders);
    }

    const orgTeamDeleteMatch = pathname.match(/^\/api\/org\/team\/([^/]+)$/);
    if (method === 'DELETE' && orgTeamDeleteMatch) {
      const session = await resolveSession(request, env);
      if (!session) {
        return jsonResponse({ error: 'Inicie sessão para continuar.' }, 401, corsHeaders);
      }
      const memberId = cleanText(decodeURIComponent(orgTeamDeleteMatch[1]), 60);
      const updated = await removeTeamMemberFromAccountEdge(session.userId, memberId, env);
      if (!updated) {
        return jsonResponse({ error: 'Conta institucional não encontrada.' }, 404, corsHeaders);
      }
      return jsonResponse({ user: updated }, 200, corsHeaders);
    }

    // --- Campaigns & Help Groups ---
    if (method === 'POST' && pathname === '/api/campaigns') {
      const session = await resolveSession(request, env);
      if (!session) {
        return jsonResponse({ error: 'Inicie sessão para criar campanhas.' }, 401, corsHeaders);
      }
      const body = await parseJsonBody(request);
      const title = cleanText(body.title, 140);
      const description = cleanText(body.description, 450);
      if (!title || !description) {
        return jsonResponse(
          { error: 'Título e descrição da campanha são obrigatórios.' },
          400,
          corsHeaders
        );
      }
      const category: SocialCategory = VALID_CATEGORIES.has(body.category as SocialCategory)
        ? (body.category as SocialCategory)
        : 'alimentacao';
      const account =
        session.role !== 'admin' ? await findAccountByIdEdge(session.userId, env) : null;
      if (account?.suspended) {
        return jsonResponse({ error: 'Conta suspensa pela moderação.' }, 403, corsHeaders);
      }
      const orgLabel =
        cleanText(body.organizationName, 140) ||
        account?.organizationName ||
        session.name ||
        'Iniciativa Comunitária';
      const province = cleanText(body.province, 80) || account?.province || 'Luanda';
      const municipality = cleanText(body.municipality, 80) || account?.municipality || 'Luanda';
      const region = REGIONS_ANGOLA.find((r) => r.name.toLowerCase() === province.toLowerCase());
      const today = new Date().toISOString().slice(0, 10);

      const campaign: Campaign = {
        id: randomId('camp'),
        category,
        organizationId: session.userId,
        organizationName: orgLabel,
        title,
        description,
        imageUrl: pickCampaignImage(category),
        financialGoal: Math.min(500_000_000, Math.max(50_000, Number(body.financialGoal) || 1_000_000)),
        financialRaised: 0,
        foodGoalUnits: Math.min(50_000, Math.max(10, Number(body.foodGoalUnits) || 200)),
        foodRaisedUnits: 0,
        foodUnitLabel: cleanText(body.foodUnitLabel, 40) || 'kits solidários',
        currency: 'AOA',
        startDate: cleanText(body.startDate, 20) || today,
        endDate: cleanText(body.endDate, 20) || '2026-12-31',
        province,
        municipality,
        collectionPoint: cleanText(body.collectionPoint, 180) || undefined,
        lat: clampCoord(body.lat, region?.centerLat ?? -8.8383, -18.5, -4.0),
        lng: clampCoord(body.lng, region?.centerLng ?? 13.2344, 11.0, 24.5),
        expectedBeneficiaries: Math.min(100_000, Math.max(5, Number(body.expectedBeneficiaries) || 300)),
        status: 'active',
      };

      await addCampaignEdge(campaign, env);
      await addAuditLogEdge(
        {
          userId: session.userId,
          userName: orgLabel,
          userRole: session.role,
          action: 'CREATE_CAMPAIGN',
          entity: 'campaign',
          entityId: campaign.id,
          details: `Campanha "${campaign.title}" criada em ${campaign.municipality}, ${campaign.province}.`,
          ip: getClientIpEdge(request),
        },
        env
      );
      return jsonResponse({ campaign }, 201, corsHeaders);
    }

    if (method === 'POST' && pathname === '/api/groups') {
      const session = await resolveSession(request, env);
      if (!session) {
        return jsonResponse({ error: 'Inicie sessão para criar grupos.' }, 401, corsHeaders);
      }
      const body = await parseJsonBody(request);
      const name = cleanText(body.name, 140);
      const description = cleanText(body.description, 450);
      if (!name || !description) {
        return jsonResponse(
          { error: 'Nome e descrição do grupo são obrigatórios.' },
          400,
          corsHeaders
        );
      }
      const category: SocialCategory = VALID_CATEGORIES.has(body.category as SocialCategory)
        ? (body.category as SocialCategory)
        : 'alimentacao';
      const account =
        session.role !== 'admin' ? await findAccountByIdEdge(session.userId, env) : null;
      const itemsCollecting = Array.isArray(body.itemsCollecting)
        ? body.itemsCollecting.map((i) => cleanText(i, 60)).filter(Boolean).slice(0, 8)
        : cleanText(body.itemsCollecting, 200)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 8);

      const group: HelpGroup = {
        id: randomId('grp'),
        category,
        name,
        description,
        organizerName: account?.organizationName || session.name || 'Organizador Comunitário',
        organizerRole: session.role,
        province: cleanText(body.province, 80) || account?.province || 'Luanda',
        municipality: cleanText(body.municipality, 80) || account?.municipality || 'Luanda',
        meetingPoint: cleanText(body.meetingPoint, 180) || 'Ponto de recolha a combinar no grupo',
        itemsCollecting: itemsCollecting.length > 0 ? itemsCollecting : ['Donativos essenciais'],
        whatsappLink: cleanOptionalUrl(body.whatsappLink),
        membersCount: 1,
        status: 'active',
        createdAt: new Date().toISOString(),
      };

      await addHelpGroupEdge(group, env);
      return jsonResponse({ group }, 201, corsHeaders);
    }

    const joinGroupMatch = pathname.match(/^\/api\/groups\/([^/]+)\/join$/);
    if (method === 'POST' && joinGroupMatch) {
      const id = cleanText(decodeURIComponent(joinGroupMatch[1]), 60);
      const group = await joinHelpGroupEdge(id, env);
      if (!group) {
        return jsonResponse({ error: 'Grupo não encontrado.' }, 404, corsHeaders);
      }
      return jsonResponse({ group }, 200, corsHeaders);
    }

    // --- Public Anonymous Citizen Routes (No Login Required) ---
    if (method === 'POST' && pathname === '/api/requests') {
      const config = await getSiteConfigEdge(env);
      const clientIp = getClientIpEdge(request);
      if (!checkHourlyRateLimit(clientIp, config.maxReportsPerHour || 25)) {
        return jsonResponse(
          { error: 'Limite temporário de envios atingido para evitar spam. Tente mais tarde.' },
          429,
          corsHeaders
        );
      }

      const body = await parseJsonBody(request);
      const category: SocialCategory = VALID_CATEGORIES.has(body.category as SocialCategory)
        ? (body.category as SocialCategory)
        : 'alimentacao';

      const urgency: UrgencyLevel = VALID_URGENCIES.has(body.urgency as UrgencyLevel)
        ? (body.urgency as UrgencyLevel)
        : 'urgent';
      const province = cleanText(body.province, 80) || 'Luanda';
      const municipality = cleanText(body.municipality, 80) || province;
      const neighborhood = cleanText(body.neighborhood, 100) || municipality;
      const isAnonymous = body.isAnonymous !== false;

      const rawLat = clampCoord(body.lat, -8.8383, -18.5, -4.0);
      const rawLng = clampCoord(body.lng, 13.2344, 11.0, 24.5);
      const safeCoords = applyPrivacyJitter(rawLat, rawLng);

      const needs = Array.isArray(body.needs)
        ? body.needs.map((n) => cleanText(n, 80)).filter(Boolean).slice(0, 8)
        : ['Apoio prioritário'];

      const trackingCode = generateTrackingPin();
      const rawPhone = cleanText(body.contactPhone, 40);
      const contactPhoneProtected =
        rawPhone && !isAnonymous
          ? `Contacto opcional registado (${rawPhone.slice(0, 4)}***${rawPhone.slice(-2)})`
          : '100% Anónimo · Mediado pela Rede MapaJuda';

      const defaultTitle = `Pedido de Ajuda — ${neighborhood}`;

      const now = new Date().toISOString();
      const newRequest: HelpRequest = {
        id: randomId('req'),
        category,
        beneficiaryType:
          body.beneficiaryType === 'self' || body.beneficiaryType === 'other'
            ? body.beneficiaryType
            : 'family',
        safeDisplayName: cleanText(body.safeDisplayName, 120) || defaultTitle,
        isAnonymous,
        trackingCode,
        householdTotal: Math.min(50, Math.max(1, Number(body.householdTotal) || 1)),
        childrenCount: Math.min(30, Math.max(0, Number(body.childrenCount) || 0)),
        elderlyCount: Math.min(20, Math.max(0, Number(body.elderlyCount) || 0)),
        urgency,
        needs: needs.length > 0 ? needs : ['Apoio urgente'],
        notes: cleanText(body.notes, 500),
        mediaAttachments: cleanMediaAttachments(body.mediaAttachments),
        country: 'Angola',
        province,
        municipality,
        neighborhood,
        lat: safeCoords.lat,
        lng: safeCoords.lng,
        status: config.autoApproveRequests ? 'approved' : 'pending_review',
        contactPhoneProtected,
        whatsappPublic: '+244923410220',
        spamReportsCount: 0,
        createdAt: now,
        updatedAt: now,
      };

      await addHelpRequestEdge(newRequest, env);
      return jsonResponse({ request: newRequest, trackingCode }, 201, corsHeaders);
    }

    const reqStatusMatch = pathname.match(/^\/api\/requests\/([^/]+)\/status$/);
    if (method === 'PATCH' && reqStatusMatch) {
      const id = cleanText(decodeURIComponent(reqStatusMatch[1]), 60);
      const body = await parseJsonBody(request);
      const status = body.status as RequestStatus;
      if (!VALID_STATUSES.has(status)) {
        return jsonResponse({ error: 'Estado inválido.' }, 400, corsHeaders);
      }
      const matchedOrgName = cleanText(body.matchedOrgName, 120) || undefined;
      const updated = await updateHelpRequestStatusEdge(id, status, env, matchedOrgName);
      if (!updated) {
        return jsonResponse({ error: 'Pedido não encontrado.' }, 404, corsHeaders);
      }
      return jsonResponse({ request: updated }, 200, corsHeaders);
    }

    const reqConfirmPinMatch = pathname.match(/^\/api\/requests\/([^/]+)\/confirm-anonymous$/);
    if (method === 'POST' && reqConfirmPinMatch) {
      const id = cleanText(decodeURIComponent(reqConfirmPinMatch[1]), 60);
      const pinRl = checkScopedRateLimit(
        'pin_confirm',
        `${getClientIpEdge(request)}:${id}`,
        8,
        15 * 60 * 1000
      );
      if (!pinRl.allowed) {
        return jsonResponse(
          { error: 'Muitas tentativas de PIN. Aguarde alguns minutos antes de tentar novamente.' },
          429,
          corsHeaders,
          { extraHeaders: { 'Retry-After': String(pinRl.retryAfterSec) } }
        );
      }
      const body = await parseJsonBody(request);
      const pin = cleanText(body.trackingCode || body.pin, 20);
      if (!pin) {
        return jsonResponse({ error: 'Informe o PIN gerado ao publicar.' }, 400, corsHeaders);
      }
      const result = await confirmAnonymousResolutionEdge(id, pin, env);
      if (!result.ok) {
        return jsonResponse({ error: result.error }, 400, corsHeaders);
      }
      return jsonResponse({ request: result.request }, 200, corsHeaders);
    }

    const reqSpamMatch = pathname.match(/^\/api\/requests\/([^/]+)\/spam$/);
    if (method === 'POST' && reqSpamMatch) {
      const id = cleanText(decodeURIComponent(reqSpamMatch[1]), 60);
      const updated = await reportHelpRequestSpamEdge(id, env);
      if (!updated) {
        return jsonResponse({ error: 'Registo não encontrado.' }, 404, corsHeaders);
      }
      return jsonResponse({ ok: true, spamReportsCount: updated.spamReportsCount }, 200, corsHeaders);
    }

    if (method === 'POST' && pathname === '/api/support-points') {
      const body = await parseJsonBody(request);
      const category: SocialCategory = VALID_CATEGORIES.has(body.category as SocialCategory)
        ? (body.category as SocialCategory)
        : 'alimentacao';
      const name = cleanText(body.name, 120);
      if (!name) {
        return jsonResponse(
          { error: 'Nome do ponto de apoio é obrigatório.' },
          400,
          corsHeaders
        );
      }
      const organizationName =
        cleanText(body.organizationName, 120) || 'Iniciativa Comunitária Local';
      const newPoint: DistributionPoint = {
        id: randomId('pt'),
        category,
        organizationId: randomId('org'),
        organizationName,
        name,
        supportType: cleanText(body.supportType, 180) || 'Apoio social gratuito',
        province: cleanText(body.province, 80) || 'Luanda',
        municipality: cleanText(body.municipality, 80) || 'Luanda',
        addressApprox: cleanText(body.addressApprox, 180) || 'Zona comunitária',
        lat: clampCoord(body.lat, -8.8383, -18.5, -4.0),
        lng: clampCoord(body.lng, 13.2344, 11.0, 24.5),
        daysOfWeek: cleanText(body.daysOfWeek, 80) || 'Segunda a Sábado',
        operatingHours: cleanText(body.operatingHours, 60) || '08h00 – 16h00',
        capacityPerDay: cleanText(body.capacityPerDay, 60) || 'Aberto à comunidade',
        isOpenToday: true,
        isOpenNow: true,
        contactPhone: cleanText(body.contactPhone, 40) || '+244 923 410 220',
        instructions: cleanText(body.instructions, 300) || 'Atendimento gratuito por ordem de chegada.',
      };
      await addSupportPointEdge(newPoint, env);
      return jsonResponse({ point: newPoint }, 201, corsHeaders);
    }

    if (method === 'POST' && pathname === '/api/donations') {
      const body = await parseJsonBody(request);
      const amount = Number(body.amount);
      const paymentMethod: Donation['paymentMethod'] =
        body.paymentMethod === 'multicaixa_ref' ||
        body.paymentMethod === 'bank_transfer' ||
        body.paymentMethod === 'mpesa' ||
        body.paymentMethod === 'card' ||
        body.paymentMethod === 'in_kind'
          ? body.paymentMethod
          : 'multicaixa_express';
      const donation: Donation = {
        id: randomId('don'),
        donorName: body.isAnonymous
          ? 'Doador Anónimo'
          : cleanText(body.donorName, 100) || 'Doador Solidário',
        donorEmail: cleanEmail(body.donorEmail) || undefined,
        campaignId: cleanText(body.campaignId, 60) || undefined,
        campaignTitle: cleanText(body.campaignTitle, 160) || undefined,
        organizationId: cleanText(body.organizationId, 60) || undefined,
        type:
          body.type === 'food' || body.type === 'hygiene' || body.type === 'logistics'
            ? body.type
            : 'financial',
        amount: Number.isFinite(amount) && amount > 0 ? Math.min(amount, 500_000_000) : undefined,
        currency: cleanText(body.currency, 8) || 'AOA',
        foodDescription: cleanText(body.foodDescription, 240) || undefined,
        paymentMethod,
        transactionReference:
          cleanText(body.transactionReference, 60) ||
          `MJ-AO-${Math.floor(100000 + Math.random() * 900000)}`,
        status: 'paid',
        createdAt: new Date().toISOString(),
      };
      await addDonationEdge(donation, env);
      return jsonResponse({ donation }, 201, corsHeaders);
    }

    if (method === 'POST' && pathname === '/api/surpluses') {
      const body = await parseJsonBody(request);
      const category: SocialCategory = VALID_CATEGORIES.has(body.category as SocialCategory)
        ? (body.category as SocialCategory)
        : 'alimentacao';
      const surplus: FoodSurplus = {
        id: randomId('surp'),
        category,
        companyName: cleanText(body.companyName, 120) || 'Doador Local',
        companyType:
          body.companyType === 'supermarket' ||
          body.companyType === 'restaurant' ||
          body.companyType === 'hotel' ||
          body.companyType === 'bakery' ||
          body.companyType === 'producer' ||
          body.companyType === 'logistics'
            ? body.companyType
            : 'distributor',
        title: cleanText(body.title, 140) || 'Doação de bens essenciais',
        description: cleanText(body.description, 320),
        quantity: Math.max(1, Number(body.quantity) || 10),
        unit:
          body.unit === 'kg' ||
          body.unit === 'refeicoes' ||
          body.unit === 'caixas' ||
          body.unit === 'litros'
            ? body.unit
            : 'unidades',
        expiryDate:
          cleanText(body.expiryDate, 40) ||
          new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
        storageRequirement:
          body.storageRequirement === 'refrigerado' || body.storageRequirement === 'congelado'
            ? body.storageRequirement
            : 'ambiente',
        pickupWindow: cleanText(body.pickupWindow, 80) || 'Hoje, 09:00 - 17:00',
        country: 'Angola',
        province: cleanText(body.province, 80) || 'Luanda',
        municipality: cleanText(body.municipality, 80) || 'Luanda',
        address: cleanText(body.address, 180) || 'Centro Urbano',
        lat: clampCoord(body.lat, -8.8383, -18.5, -4.0),
        lng: clampCoord(body.lng, 13.2344, 11.0, 24.5),
        status: 'available',
        createdAt: new Date().toISOString(),
      };
      await addSurplusEdge(surplus, env);
      return jsonResponse({ surplus }, 201, corsHeaders);
    }

    const reserveSurplusMatch = pathname.match(/^\/api\/surpluses\/([^/]+)\/reserve$/);
    if ((method === 'POST' || method === 'PATCH') && reserveSurplusMatch) {
      const id = cleanText(decodeURIComponent(reserveSurplusMatch[1]), 60);
      const body = await parseJsonBody(request);
      const orgName =
        cleanText(body.orgName || body.reservedByOrgName, 120) || 'Rede Solidária MapaJuda';
      const updated = await reserveSurplusEdge(id, orgName, env);
      if (!updated) {
        return jsonResponse({ error: 'Lote não encontrado.' }, 404, corsHeaders);
      }
      return jsonResponse({ surplus: updated }, 200, corsHeaders);
    }

    if (method === 'POST' && pathname === '/api/volunteers') {
      const body = await parseJsonBody(request);
      const name = cleanText(body.name || body.fullName, 120);
      if (!name) {
        return jsonResponse({ error: 'Nome é obrigatório.' }, 400, corsHeaders);
      }
      const interestsRaw = Array.isArray(body.interests)
        ? body.interests
        : Array.isArray(body.skills)
        ? body.skills
        : ['Apoio Comunitário'];
      const volunteer: Volunteer = {
        id: randomId('vol'),
        name,
        email: cleanEmail(body.email) || 'voluntario@mapajuda.ao',
        phone: cleanText(body.phone, 40) || '+244',
        province: cleanText(body.province, 80) || 'Luanda',
        municipality: cleanText(body.municipality, 80) || 'Luanda',
        lat: clampCoord(body.lat, -8.8383, -18.5, -4.0),
        lng: clampCoord(body.lng, 13.2344, 11.0, 24.5),
        radiusKm: Math.min(100, Math.max(2, Number(body.radiusKm) || 10)),
        interests: interestsRaw.map((s) => cleanText(s, 60)).filter(Boolean).slice(0, 6),
        availableDays: ['Sábado', 'Domingo'],
        hoursPerWeek: Math.min(40, Math.max(1, Number(body.hoursPerWeek) || 4)),
        hasVehicle: Boolean(body.hasVehicle),
        tasksCompleted: 0,
        activeStatus: true,
      };
      await addVolunteerEdge(volunteer, env);
      return jsonResponse({ volunteer }, 201, corsHeaders);
    }

    const applyTaskMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/apply$/);
    if (method === 'POST' && applyTaskMatch) {
      const id = cleanText(decodeURIComponent(applyTaskMatch[1]), 60);
      const task = await applyToVolunteerTaskEdge(id, env);
      if (!task) {
        return jsonResponse({ error: 'Missão não encontrada.' }, 404, corsHeaders);
      }
      return jsonResponse({ task }, 200, corsHeaders);
    }

    // --- Super Admin Protected Routes (Strict Server-Side Admin RBAC) ---
    if (pathname.startsWith('/api/admin/')) {
      const session = await resolveSession(request, env);
      if (!session || session.role !== 'admin') {
        return jsonResponse(
          { error: 'Acesso restrito ao Super Administrador.' },
          401,
          corsHeaders
        );
      }

      if (method === 'GET' && pathname === '/api/admin/overview') {
        const overview = await getAdminOverviewEdge(env);
        return jsonResponse(overview, 200, corsHeaders);
      }

      if (method === 'GET' && pathname === '/api/admin/audit-logs') {
        const logs = await getAuditLogsEdge(env);
        return jsonResponse({ auditLogs: logs }, 200, corsHeaders);
      }

      // --- Full CRUD: Help Requests & Reports ---
      if (method === 'POST' && pathname === '/api/admin/requests') {
        const body = await parseJsonBody(request);
        const category: SocialCategory = VALID_CATEGORIES.has(body.category as SocialCategory)
          ? (body.category as SocialCategory)
          : 'alimentacao';
        const urgency: UrgencyLevel = VALID_URGENCIES.has(body.urgency as UrgencyLevel)
          ? (body.urgency as UrgencyLevel)
          : 'high';
        const province = cleanText(body.province, 80) || 'Luanda';
        const municipality = cleanText(body.municipality, 80) || province;
        const neighborhood = cleanText(body.neighborhood, 100) || municipality;
        const region =
          REGIONS_ANGOLA.find((r) => r.name.toLowerCase() === province.toLowerCase()) ||
          REGIONS_ANGOLA[0];
        const now = new Date().toISOString();
        const newReq: HelpRequest = {
          id: randomId('req'),
          category,
          beneficiaryType: 'family',
          safeDisplayName: cleanText(body.safeDisplayName, 140) || `Registo Oficial — ${neighborhood}`,
          isAnonymous: body.isAnonymous !== false,
          trackingCode: generateTrackingPin(),
          householdTotal: Math.min(200, Math.max(1, Number(body.householdTotal) || 4)),
          childrenCount: Math.min(100, Math.max(0, Number(body.childrenCount) || 0)),
          elderlyCount: Math.min(100, Math.max(0, Number(body.elderlyCount) || 0)),
          urgency,
          needs: Array.isArray(body.needs) && body.needs.length > 0
            ? body.needs.map((n) => cleanText(n, 80)).filter(Boolean).slice(0, 8)
            : ['Apoio prioritário'],
          notes: cleanText(body.notes, 800),
          country: 'Angola',
          province,
          municipality,
          neighborhood,
          lat: clampCoord(body.lat, region.centerLat, -18.5, -4.0),
          lng: clampCoord(body.lng, region.centerLng, 11.0, 24.5),
          status: VALID_STATUSES.has(body.status as RequestStatus)
            ? (body.status as RequestStatus)
            : 'approved',
          contactPhoneProtected: 'Registado pela Gestão MapaJuda',
          spamReportsCount: 0,
          createdAt: now,
          updatedAt: now,
        };
        await addHelpRequestEdge(newReq, env);
        await addAuditLogEdge(
          {
            userId: session.userId,
            userName: session.name,
            userRole: 'admin',
            action: 'ADMIN_CREATE_REQUEST',
            entity: 'help_request',
            entityId: newReq.id,
            details: `Novo pedido/alerta "${newReq.safeDisplayName}" criado na consola.`,
            ip: getClientIpEdge(request),
          },
          env
        );
        return jsonResponse({ request: newReq }, 201, corsHeaders);
      }

      const adminReqMatch = pathname.match(/^\/api\/admin\/requests\/([^/]+)$/);
      if (adminReqMatch) {
        const id = cleanText(decodeURIComponent(adminReqMatch[1]), 60);
        if (method === 'PATCH') {
          const body = await parseJsonBody(request);
          const patch: {
            safeDisplayName?: string;
            notes?: string;
            category?: SocialCategory;
            urgency?: UrgencyLevel;
            province?: string;
            municipality?: string;
            neighborhood?: string;
            status?: RequestStatus;
            spamReportsCount?: number;
          } = {};
          if (typeof body.safeDisplayName === 'string') {
            patch.safeDisplayName = cleanText(body.safeDisplayName, 140);
          }
          if (typeof body.notes === 'string') {
            patch.notes = cleanText(body.notes, 800);
          }
          if (VALID_CATEGORIES.has(body.category as SocialCategory)) {
            patch.category = body.category as SocialCategory;
          }
          if (VALID_URGENCIES.has(body.urgency as UrgencyLevel)) {
            patch.urgency = body.urgency as UrgencyLevel;
          }
          if (typeof body.province === 'string' && body.province.trim()) {
            patch.province = cleanText(body.province, 80);
          }
          if (typeof body.municipality === 'string' && body.municipality.trim()) {
            patch.municipality = cleanText(body.municipality, 80);
          }
          if (typeof body.neighborhood === 'string') {
            patch.neighborhood = cleanText(body.neighborhood, 100);
          }
          if (VALID_STATUSES.has(body.status as RequestStatus)) {
            patch.status = body.status as RequestStatus;
          }
          if (typeof body.spamReportsCount === 'number') {
            patch.spamReportsCount = body.spamReportsCount;
          }
          const updated = await adminUpdateHelpRequestEdge(id, patch, env);
          if (!updated) {
            return jsonResponse({ error: 'Registo não encontrado.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_EDIT_REQUEST',
              entity: 'help_request',
              entityId: id,
              details: `Registo "${updated.safeDisplayName}" atualizado (estado: ${updated.status}).`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ request: updated }, 200, corsHeaders);
        }

        if (method === 'DELETE') {
          const removed = await deleteHelpRequestAdminEdge(id, env);
          if (!removed) {
            return jsonResponse({ error: 'Registo não encontrado.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_DELETE_REQUEST',
              entity: 'help_request',
              entityId: id,
              details: `Registo ${id} eliminado permanentemente.`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ ok: true }, 200, corsHeaders);
        }
      }

      // --- Full CRUD: Support Points ---
      if (method === 'POST' && pathname === '/api/admin/support-points') {
        const body = await parseJsonBody(request);
        const province = cleanText(body.province, 80) || 'Luanda';
        const region =
          REGIONS_ANGOLA.find((r) => r.name.toLowerCase() === province.toLowerCase()) ||
          REGIONS_ANGOLA[0];
        const point: DistributionPoint = {
          id: randomId('pt'),
          category: VALID_CATEGORIES.has(body.category as SocialCategory)
            ? (body.category as SocialCategory)
            : 'alimentacao',
          organizationId: session.userId,
          organizationName: cleanText(body.organizationName, 140) || 'Rede MapaJuda Angola',
          verifiedEntity: body.verifiedEntity !== false,
          name: cleanText(body.name, 140) || 'Novo Ponto de Apoio',
          supportType: cleanText(body.supportType, 180) || 'Apoio social gratuito',
          province,
          municipality: cleanText(body.municipality, 80) || province,
          addressApprox: cleanText(body.addressApprox, 180) || `${province}`,
          lat: clampCoord(body.lat, region.centerLat, -18.5, -4.0),
          lng: clampCoord(body.lng, region.centerLng, 11.0, 24.5),
          daysOfWeek: cleanText(body.daysOfWeek, 80) || 'Segunda a Sábado',
          operatingHours: cleanText(body.operatingHours, 60) || '08h00 – 16h30',
          capacityPerDay: cleanText(body.capacityPerDay, 60) || '100 atendimentos / dia',
          isOpenToday: body.isOpenToday !== false,
          isOpenNow: body.isOpenNow !== false,
          contactPhone: cleanText(body.contactPhone, 40) || '+244 923 410 220',
          instructions: cleanText(body.instructions, 300) || 'Atendimento gratuito à comunidade.',
        };
        await addSupportPointEdge(point, env);
        await addAuditLogEdge(
          {
            userId: session.userId,
            userName: session.name,
            userRole: 'admin',
            action: 'ADMIN_CREATE_POINT',
            entity: 'distribution_point',
            entityId: point.id,
            details: `Ponto de apoio "${point.name}" criado.`,
            ip: getClientIpEdge(request),
          },
          env
        );
        return jsonResponse({ point }, 201, corsHeaders);
      }

      const adminPointMatch = pathname.match(/^\/api\/admin\/support-points\/([^/]+)$/);
      if (adminPointMatch) {
        const id = cleanText(decodeURIComponent(adminPointMatch[1]), 60);
        if (method === 'PATCH') {
          const body = await parseJsonBody(request);
          const updated = await updateSupportPointAdminEdge(
            id,
            {
              name: typeof body.name === 'string' ? cleanText(body.name, 140) : undefined,
              organizationName:
                typeof body.organizationName === 'string'
                  ? cleanText(body.organizationName, 140)
                  : undefined,
              supportType:
                typeof body.supportType === 'string' ? cleanText(body.supportType, 180) : undefined,
              operatingHours:
                typeof body.operatingHours === 'string'
                  ? cleanText(body.operatingHours, 60)
                  : undefined,
              daysOfWeek:
                typeof body.daysOfWeek === 'string' ? cleanText(body.daysOfWeek, 80) : undefined,
              province: typeof body.province === 'string' ? cleanText(body.province, 80) : undefined,
              municipality:
                typeof body.municipality === 'string' ? cleanText(body.municipality, 80) : undefined,
              isOpenNow: typeof body.isOpenNow === 'boolean' ? body.isOpenNow : undefined,
              isOpenToday: typeof body.isOpenToday === 'boolean' ? body.isOpenToday : undefined,
              verifiedEntity:
                typeof body.verifiedEntity === 'boolean' ? body.verifiedEntity : undefined,
            },
            env
          );
          if (!updated) {
            return jsonResponse({ error: 'Ponto de apoio não encontrado.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_EDIT_POINT',
              entity: 'distribution_point',
              entityId: id,
              details: `Ponto de apoio "${updated.name}" atualizado.`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ point: updated }, 200, corsHeaders);
        }
        if (method === 'DELETE') {
          const removed = await deleteSupportPointAdminEdge(id, env);
          if (!removed) {
            return jsonResponse({ error: 'Ponto de apoio não encontrado.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_DELETE_POINT',
              entity: 'distribution_point',
              entityId: id,
              details: `Ponto de apoio ${id} eliminado.`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ ok: true }, 200, corsHeaders);
        }
      }

      // --- Full CRUD: Campaigns ---
      if (method === 'POST' && pathname === '/api/admin/campaigns') {
        const body = await parseJsonBody(request);
        const title = cleanText(body.title, 140);
        if (!title) {
          return jsonResponse({ error: 'Título da campanha é obrigatório.' }, 400, corsHeaders);
        }
        const province = cleanText(body.province, 80) || 'Luanda';
        const campaign: Campaign = {
          id: randomId('camp'),
          category: VALID_CATEGORIES.has(body.category as SocialCategory)
            ? (body.category as SocialCategory)
            : 'alimentacao',
          organizationId: session.userId,
          organizationName: cleanText(body.organizationName, 140) || 'Rede Solidária MapaJuda',
          title,
          description: cleanText(body.description, 1000) || 'Campanha oficial solidária em Angola.',
          imageUrl:
            cleanOptionalUrl(body.imageUrl) ||
            'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=900&q=80',
          financialGoal: Math.max(0, Number(body.financialGoal) || 500000),
          financialRaised: Math.max(0, Number(body.financialRaised) || 0),
          foodGoalUnits: Math.max(0, Number(body.foodGoalUnits) || 100),
          foodRaisedUnits: Math.max(0, Number(body.foodRaisedUnits) || 0),
          foodUnitLabel: cleanText(body.foodUnitLabel, 60) || 'cestas básicas',
          currency: 'AOA',
          startDate: cleanText(body.startDate, 30) || new Date().toISOString().slice(0, 10),
          endDate:
            cleanText(body.endDate, 30) ||
            new Date(Date.now() + 30 * 86400 * 1000).toISOString().slice(0, 10),
          province,
          municipality: cleanText(body.municipality, 80) || province,
          collectionPoint: cleanText(body.collectionPoint, 180) || undefined,
          expectedBeneficiaries: Math.max(1, Number(body.expectedBeneficiaries) || 100),
          status:
            body.status === 'paused' || body.status === 'completed' ? body.status : 'active',
        };
        await addCampaignEdge(campaign, env);
        await addAuditLogEdge(
          {
            userId: session.userId,
            userName: session.name,
            userRole: 'admin',
            action: 'ADMIN_CREATE_CAMPAIGN',
            entity: 'campaign',
            entityId: campaign.id,
            details: `Campanha "${campaign.title}" criada.`,
            ip: getClientIpEdge(request),
          },
          env
        );
        return jsonResponse({ campaign }, 201, corsHeaders);
      }

      const adminCampMatch = pathname.match(/^\/api\/admin\/campaigns\/([^/]+)$/);
      if (adminCampMatch) {
        const id = cleanText(decodeURIComponent(adminCampMatch[1]), 60);
        if (method === 'PATCH') {
          const body = await parseJsonBody(request);
          const patch: Parameters<typeof updateCampaignAdminEdge>[1] = {};
          if (body.status === 'active' || body.status === 'paused' || body.status === 'completed') {
            patch.status = body.status;
          }
          if (typeof body.title === 'string' && body.title.trim()) {
            patch.title = cleanText(body.title, 140);
          }
          if (typeof body.description === 'string') {
            patch.description = cleanText(body.description, 1000);
          }
          if (typeof body.province === 'string' && body.province.trim()) {
            patch.province = cleanText(body.province, 80);
          }
          if (typeof body.municipality === 'string' && body.municipality.trim()) {
            patch.municipality = cleanText(body.municipality, 80);
          }
          if (typeof body.financialGoal === 'number') patch.financialGoal = body.financialGoal;
          if (typeof body.foodGoalUnits === 'number') patch.foodGoalUnits = body.foodGoalUnits;

          const updated = await updateCampaignAdminEdge(id, patch, env);
          if (!updated) {
            return jsonResponse({ error: 'Campanha não encontrada.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_EDIT_CAMPAIGN',
              entity: 'campaign',
              entityId: id,
              details: `Campanha "${updated.title}" atualizada (estado: ${updated.status}).`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ campaign: updated }, 200, corsHeaders);
        }
        if (method === 'DELETE') {
          const removed = await deleteCampaignAdminEdge(id, env);
          if (!removed) {
            return jsonResponse({ error: 'Campanha não encontrada.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_DELETE_CAMPAIGN',
              entity: 'campaign',
              entityId: id,
              details: `Campanha ${id} eliminada.`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ ok: true }, 200, corsHeaders);
        }
      }

      // --- Full CRUD: Help Groups ---
      if (method === 'POST' && pathname === '/api/admin/groups') {
        const body = await parseJsonBody(request);
        const name = cleanText(body.name, 140);
        if (!name) {
          return jsonResponse({ error: 'Nome do grupo é obrigatório.' }, 400, corsHeaders);
        }
        const province = cleanText(body.province, 80) || 'Luanda';
        const group: HelpGroup = {
          id: randomId('grp'),
          category: VALID_CATEGORIES.has(body.category as SocialCategory)
            ? (body.category as SocialCategory)
            : 'alimentacao',
          name,
          description: cleanText(body.description, 800) || 'Grupo comunitário de apoio solidário.',
          organizerName: cleanText(body.organizerName, 140) || session.name,
          organizerRole: 'admin',
          province,
          municipality: cleanText(body.municipality, 80) || province,
          meetingPoint: cleanText(body.meetingPoint, 180) || `${province}`,
          itemsCollecting: Array.isArray(body.itemsCollecting) && body.itemsCollecting.length > 0
            ? body.itemsCollecting.map((i) => cleanText(i, 60)).filter(Boolean).slice(0, 8)
            : ['Alimentos', 'Água', 'Roupas'],
          membersCount: 1,
          status: body.status === 'paused' ? 'paused' : 'active',
          createdAt: new Date().toISOString(),
        };
        await addHelpGroupEdge(group, env);
        await addAuditLogEdge(
          {
            userId: session.userId,
            userName: session.name,
            userRole: 'admin',
            action: 'ADMIN_CREATE_GROUP',
            entity: 'help_group',
            entityId: group.id,
            details: `Grupo comunitário "${group.name}" criado.`,
            ip: getClientIpEdge(request),
          },
          env
        );
        return jsonResponse({ group }, 201, corsHeaders);
      }

      const adminGroupMatch = pathname.match(/^\/api\/admin\/groups\/([^/]+)$/);
      if (adminGroupMatch) {
        const id = cleanText(decodeURIComponent(adminGroupMatch[1]), 60);
        if (method === 'PATCH') {
          const body = await parseJsonBody(request);
          const updated = await updateHelpGroupAdminEdge(
            id,
            {
              name: typeof body.name === 'string' ? cleanText(body.name, 140) : undefined,
              description:
                typeof body.description === 'string' ? cleanText(body.description, 800) : undefined,
              meetingPoint:
                typeof body.meetingPoint === 'string' ? cleanText(body.meetingPoint, 180) : undefined,
              province: typeof body.province === 'string' ? cleanText(body.province, 80) : undefined,
              municipality:
                typeof body.municipality === 'string' ? cleanText(body.municipality, 80) : undefined,
              status: body.status === 'active' || body.status === 'paused' ? body.status : undefined,
            },
            env
          );
          if (!updated) {
            return jsonResponse({ error: 'Grupo não encontrado.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_EDIT_GROUP',
              entity: 'help_group',
              entityId: id,
              details: `Grupo "${updated.name}" atualizado.`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ group: updated }, 200, corsHeaders);
        }
        if (method === 'DELETE') {
          const removed = await deleteHelpGroupAdminEdge(id, env);
          if (!removed) {
            return jsonResponse({ error: 'Grupo não encontrado.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_DELETE_GROUP',
              entity: 'help_group',
              entityId: id,
              details: `Grupo ${id} eliminado.`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ ok: true }, 200, corsHeaders);
        }
      }

      // --- Full CRUD & Moderation (Suspend / Block / Ban): Accounts ---
      if (method === 'POST' && pathname === '/api/admin/accounts') {
        const body = await parseJsonBody(request);
        const name = cleanText(body.name, 120);
        const email = cleanEmail(body.email);
        const password = typeof body.password === 'string' ? body.password : '';
        if (!name || !email || password.length < 6) {
          return jsonResponse(
            { error: 'Informe nome, e-mail válido e senha (mín. 6 caracteres).' },
            400,
            corsHeaders
          );
        }
        const exists = await findAccountByEmailEdge(email, env);
        if (exists) {
          return jsonResponse({ error: 'Já existe uma conta com este e-mail.' }, 409, corsHeaders);
        }
        const role: AccountRole = VALID_PUBLIC_ROLES.has(body.role as AccountRole)
          ? (body.role as AccountRole)
          : 'ong';
        const entityType: EntityCategoryType = VALID_ENTITY_TYPES.has(
          body.entityType as EntityCategoryType
        )
          ? (body.entityType as EntityCategoryType)
          : role === 'empresa'
          ? 'empresa'
          : role === 'governo'
          ? 'governo'
          : role === 'cidadao'
          ? 'cidadao'
          : 'ong';
        const account = await registerAccountEdge(
          {
            id: randomId('acc'),
            name,
            organizationName: cleanText(body.organizationName, 140) || undefined,
            entityType,
            email,
            phone: cleanText(body.phone, 40) || '+244',
            role,
            province: cleanText(body.province, 80) || 'Luanda',
            municipality: cleanText(body.municipality, 80) || 'Luanda',
            registrationCode: cleanText(body.registrationCode, 80) || undefined,
            approvalStatus: body.verified !== false ? 'approved' : 'pending_approval',
            verified: body.verified !== false,
            suspended: false,
            blocked: false,
            banned: false,
            moderationStatus: 'active',
            passwordHash: await hashPasswordEdge(password),
            createdAt: new Date().toISOString(),
          },
          env
        );
        await addAuditLogEdge(
          {
            userId: session.userId,
            userName: session.name,
            userRole: 'admin',
            action: 'ADMIN_CREATE_ACCOUNT',
            entity: 'account',
            entityId: account.id,
            details: `Conta "${account.organizationName || account.name}" criada manualmente.`,
            ip: getClientIpEdge(request),
          },
          env
        );
        return jsonResponse({ account }, 201, corsHeaders);
      }

      const adminAccMatch = pathname.match(/^\/api\/admin\/accounts\/([^/]+)$/);
      if (adminAccMatch) {
        const id = cleanText(decodeURIComponent(adminAccMatch[1]), 60);
        if (method === 'PATCH') {
          const body = await parseJsonBody(request);
          const patch: Parameters<typeof updateAccountAdminEdge>[1] = {};
          if (typeof body.name === 'string' && body.name.trim()) patch.name = cleanText(body.name, 120);
          if (typeof body.organizationName === 'string') {
            patch.organizationName = cleanText(body.organizationName, 140);
          }
          if (typeof body.province === 'string' && body.province.trim()) {
            patch.province = cleanText(body.province, 80);
          }
          if (typeof body.municipality === 'string' && body.municipality.trim()) {
            patch.municipality = cleanText(body.municipality, 80);
          }
          if (typeof body.phone === 'string') patch.phone = cleanText(body.phone, 40);
          if (typeof body.verified === 'boolean') patch.verified = body.verified;
          if (typeof body.suspended === 'boolean') patch.suspended = body.suspended;
          if (typeof body.blocked === 'boolean') patch.blocked = body.blocked;
          if (typeof body.banned === 'boolean') patch.banned = body.banned;
          if (
            body.moderationStatus === 'active' ||
            body.moderationStatus === 'suspended' ||
            body.moderationStatus === 'blocked' ||
            body.moderationStatus === 'banned'
          ) {
            patch.moderationStatus = body.moderationStatus as AccountModerationStatus;
          }
          if (typeof body.moderationReason === 'string') {
            patch.moderationReason = cleanText(body.moderationReason, 260);
          }
          if (VALID_PUBLIC_ROLES.has(body.role as AccountRole)) {
            patch.role = body.role as AccountRole;
          }
          if (
            body.approvalStatus === 'pending_approval' ||
            body.approvalStatus === 'approved' ||
            body.approvalStatus === 'rejected'
          ) {
            patch.approvalStatus = body.approvalStatus;
          }
          if (VALID_ENTITY_TYPES.has(body.entityType as EntityCategoryType)) {
            patch.entityType = body.entityType as EntityCategoryType;
          }
          const updated = await updateAccountAdminEdge(id, patch, env);
          if (!updated) {
            return jsonResponse({ error: 'Conta não encontrada.' }, 404, corsHeaders);
          }
          const actionLabel =
            patch.moderationStatus === 'banned'
              ? 'ADMIN_BAN_ACCOUNT'
              : patch.moderationStatus === 'blocked'
              ? 'ADMIN_BLOCK_ACCOUNT'
              : patch.moderationStatus === 'suspended'
              ? 'ADMIN_SUSPEND_ACCOUNT'
              : 'ADMIN_UPDATE_ACCOUNT';
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: actionLabel,
              entity: 'account',
              entityId: id,
              details: `Conta "${updated.organizationName || updated.name}" atualizada (estado=${updated.moderationStatus || 'active'}, verificada=${updated.verified}).`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ account: updated }, 200, corsHeaders);
        }
        if (method === 'DELETE') {
          const removed = await deleteAccountAdminEdge(id, env);
          if (!removed) {
            return jsonResponse({ error: 'Conta não encontrada.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_DELETE_ACCOUNT',
              entity: 'account',
              entityId: id,
              details: `Conta ${id} eliminada permanentemente.`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ ok: true }, 200, corsHeaders);
        }
      }

      // --- Full CRUD: Broadcasts (Notifications, Popups, Announcements, Ads, CTAs) ---
      if (method === 'POST' && pathname === '/api/admin/broadcasts') {
        const body = await parseJsonBody(request);
        const title = cleanText(body.title, 160);
        const message = cleanText(body.message, 1000);
        if (!title || !message) {
          return jsonResponse({ error: 'Indique título e mensagem.' }, 400, corsHeaders);
        }
        const validTypes: BroadcastType[] = ['notification', 'popup', 'announcement', 'ad', 'cta'];
        const validPlacements: BroadcastPlacement[] = [
          'top_banner',
          'modal_popup',
          'floating_toast',
          'inline_card',
        ];
        const validPages: BroadcastTargetPage[] = [
          'all',
          'map',
          'points',
          'campaigns',
          'volunteers',
          'impact',
        ];
        const now = new Date().toISOString();
        const broadcast: AdminBroadcast = {
          id: randomId('bc'),
          type: validTypes.includes(body.type as BroadcastType)
            ? (body.type as BroadcastType)
            : 'announcement',
          placement: validPlacements.includes(body.placement as BroadcastPlacement)
            ? (body.placement as BroadcastPlacement)
            : 'top_banner',
          targetPage: validPages.includes(body.targetPage as BroadcastTargetPage)
            ? (body.targetPage as BroadcastTargetPage)
            : 'all',
          title,
          message,
          ctaLabel: cleanText(body.ctaLabel, 80) || undefined,
          ctaUrl: cleanText(body.ctaUrl, 360) || undefined,
          imageUrl: cleanOptionalUrl(body.imageUrl) || undefined,
          priority:
            body.priority === 'low' || body.priority === 'high' ? body.priority : 'normal',
          active: body.active !== false,
          createdBy: session.name,
          createdAt: now,
          updatedAt: now,
        };
        await addBroadcastAdminEdge(broadcast, env);
        await addAuditLogEdge(
          {
            userId: session.userId,
            userName: session.name,
            userRole: 'admin',
            action: 'ADMIN_CREATE_BROADCAST',
            entity: 'broadcast',
            entityId: broadcast.id,
            details: `Publicada comunicação (${broadcast.type}): "${broadcast.title}".`,
            ip: getClientIpEdge(request),
          },
          env
        );
        return jsonResponse({ broadcast }, 201, corsHeaders);
      }

      const adminBroadcastMatch = pathname.match(/^\/api\/admin\/broadcasts\/([^/]+)$/);
      if (adminBroadcastMatch) {
        const id = cleanText(decodeURIComponent(adminBroadcastMatch[1]), 60);
        if (method === 'PATCH') {
          const body = await parseJsonBody(request);
          const patch: Partial<Omit<AdminBroadcast, 'id' | 'createdAt'>> = {};
          if (typeof body.title === 'string' && body.title.trim()) patch.title = cleanText(body.title, 160);
          if (typeof body.message === 'string' && body.message.trim()) {
            patch.message = cleanText(body.message, 1000);
          }
          if (typeof body.active === 'boolean') patch.active = body.active;
          if (typeof body.ctaLabel === 'string') patch.ctaLabel = cleanText(body.ctaLabel, 80) || undefined;
          if (typeof body.ctaUrl === 'string') patch.ctaUrl = cleanText(body.ctaUrl, 360) || undefined;
          if (body.priority === 'low' || body.priority === 'normal' || body.priority === 'high') {
            patch.priority = body.priority;
          }
          if (
            body.type === 'notification' ||
            body.type === 'popup' ||
            body.type === 'announcement' ||
            body.type === 'ad' ||
            body.type === 'cta'
          ) {
            patch.type = body.type;
          }
          if (
            body.placement === 'top_banner' ||
            body.placement === 'modal_popup' ||
            body.placement === 'floating_toast' ||
            body.placement === 'inline_card'
          ) {
            patch.placement = body.placement;
          }
          if (
            body.targetPage === 'all' ||
            body.targetPage === 'map' ||
            body.targetPage === 'points' ||
            body.targetPage === 'campaigns' ||
            body.targetPage === 'volunteers' ||
            body.targetPage === 'impact'
          ) {
            patch.targetPage = body.targetPage;
          }
          const updated = await updateBroadcastAdminEdge(id, patch, env);
          if (!updated) {
            return jsonResponse({ error: 'Comunicação não encontrada.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_UPDATE_BROADCAST',
              entity: 'broadcast',
              entityId: id,
              details: `Comunicação "${updated.title}" atualizada (ativa=${updated.active}).`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ broadcast: updated }, 200, corsHeaders);
        }
        if (method === 'DELETE') {
          const removed = await deleteBroadcastAdminEdge(id, env);
          if (!removed) {
            return jsonResponse({ error: 'Comunicação não encontrada.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_DELETE_BROADCAST',
              entity: 'broadcast',
              entityId: id,
              details: `Comunicação ${id} eliminada.`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ ok: true }, 200, corsHeaders);
        }
      }

      // --- Full CRUD: Staff Members & Granular RBAC ---
      if (method === 'POST' && pathname === '/api/admin/staff') {
        const body = await parseJsonBody(request);
        const name = cleanText(body.name, 120);
        const email = cleanEmail(body.email);
        const department = cleanText(body.department, 100) || 'Operações';
        if (!name || !email) {
          return jsonResponse({ error: 'Informe nome e e-mail do funcionário.' }, 400, corsHeaders);
        }
        const exists = await findStaffByEmailEdge(email, env);
        if (exists) {
          return jsonResponse({ error: 'Já existe um funcionário com este e-mail.' }, 409, corsHeaders);
        }
        const validLevels: StaffAccessLevel[] = [
          'super_admin',
          'moderator',
          'content_editor',
          'support_agent',
          'analyst',
        ];
        const accessLevel: StaffAccessLevel = validLevels.includes(
          body.accessLevel as StaffAccessLevel
        )
          ? (body.accessLevel as StaffAccessLevel)
          : 'moderator';
        const permissions: StaffPermission[] = Array.isArray(body.permissions)
          ? (body.permissions.filter((p) =>
              ALL_STAFF_PERMISSIONS.includes(p as StaffPermission)
            ) as StaffPermission[])
          : ['dashboard', 'requests'];
        const rawPass = typeof body.password === 'string' ? body.password.trim() : '';
        const staff = await addStaffMemberAdminEdge(
          {
            id: randomId('staff'),
            name,
            email,
            department,
            accessLevel,
            permissions: permissions.length > 0 ? permissions : ['dashboard'],
            status: 'active',
            addedBy: session.name,
            passwordHash: rawPass.length >= 6 ? await hashPasswordEdge(rawPass) : undefined,
            createdAt: new Date().toISOString(),
          },
          env
        );
        await addAuditLogEdge(
          {
            userId: session.userId,
            userName: session.name,
            userRole: 'admin',
            action: 'ADMIN_CREATE_STAFF',
            entity: 'staff',
            entityId: staff.id,
            details: `Funcionário "${staff.name}" adicionado com nível ${staff.accessLevel} (${staff.permissions.length} permissões).`,
            ip: getClientIpEdge(request),
          },
          env
        );
        return jsonResponse({ staff }, 201, corsHeaders);
      }

      const adminStaffMatch = pathname.match(/^\/api\/admin\/staff\/([^/]+)$/);
      if (adminStaffMatch) {
        const id = cleanText(decodeURIComponent(adminStaffMatch[1]), 60);
        if (method === 'PATCH') {
          const body = await parseJsonBody(request);
          const patch: Parameters<typeof updateStaffMemberAdminEdge>[1] = {};
          if (typeof body.name === 'string' && body.name.trim()) patch.name = cleanText(body.name, 120);
          if (typeof body.email === 'string' && cleanEmail(body.email)) patch.email = cleanEmail(body.email);
          if (typeof body.department === 'string' && body.department.trim()) {
            patch.department = cleanText(body.department, 100);
          }
          if (
            body.accessLevel === 'super_admin' ||
            body.accessLevel === 'moderator' ||
            body.accessLevel === 'content_editor' ||
            body.accessLevel === 'support_agent' ||
            body.accessLevel === 'analyst'
          ) {
            patch.accessLevel = body.accessLevel;
          }
          if (Array.isArray(body.permissions)) {
            patch.permissions = body.permissions.filter((p) =>
              ALL_STAFF_PERMISSIONS.includes(p as StaffPermission)
            ) as StaffPermission[];
          }
          if (body.status === 'active' || body.status === 'suspended') {
            patch.status = body.status;
          }
          if (typeof body.password === 'string' && body.password.trim().length >= 6) {
            patch.passwordHash = await hashPasswordEdge(body.password.trim());
          }
          const updated = await updateStaffMemberAdminEdge(id, patch, env);
          if (!updated) {
            return jsonResponse({ error: 'Funcionário não encontrado.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_UPDATE_STAFF',
              entity: 'staff',
              entityId: id,
              details: `Permissões de "${updated.name}" atualizadas (${updated.accessLevel}, estado=${updated.status}).`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ staff: updated }, 200, corsHeaders);
        }
        if (method === 'DELETE') {
          const removed = await deleteStaffMemberAdminEdge(id, env);
          if (!removed) {
            return jsonResponse({ error: 'Funcionário não encontrado.' }, 404, corsHeaders);
          }
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_DELETE_STAFF',
              entity: 'staff',
              entityId: id,
              details: `Funcionário ${id} removido da equipa.`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ ok: true }, 200, corsHeaders);
        }
      }

      if (method === 'PATCH' && pathname === '/api/admin/settings') {
        const body = await parseJsonBody(request);
        const current = await getSiteConfigEdge(env);
        const ps =
          body.platformSupport && typeof body.platformSupport === 'object'
            ? (body.platformSupport as Record<string, unknown>)
            : null;
        const pt =
          body.pageTexts && typeof body.pageTexts === 'object'
            ? (body.pageTexts as Record<string, unknown>)
            : null;

        let cleanedPageTexts: PageTextsConfig | undefined;
        if (pt) {
          const base = { ...DEFAULT_PAGE_TEXTS, ...(current.pageTexts || {}) };
          const keys = Object.keys(DEFAULT_PAGE_TEXTS) as Array<keyof PageTextsConfig>;
          for (const k of keys) {
            if (typeof pt[k] === 'string' && pt[k].trim()) {
              base[k] = cleanText(pt[k], 500);
            }
          }
          cleanedPageTexts = base;
        }

        const updated = await updateSiteConfigAdminEdge(
          {
            platformTagline: cleanText(body.platformTagline, 180) || current.platformTagline,
            supportPhone: cleanText(body.supportPhone, 40) || current.supportPhone,
            supportEmail: cleanText(body.supportEmail, 120) || current.supportEmail,
            announcementBanner:
              typeof body.announcementBanner === 'string'
                ? cleanText(body.announcementBanner, 220)
                : current.announcementBanner,
            autoApproveRequests:
              typeof body.autoApproveRequests === 'boolean'
                ? body.autoApproveRequests
                : current.autoApproveRequests,
            maxReportsPerHour:
              typeof body.maxReportsPerHour === 'number'
                ? Math.min(200, Math.max(3, Math.round(body.maxReportsPerHour)))
                : current.maxReportsPerHour,
            legalLastUpdated:
              typeof body.legalLastUpdated === 'string' && body.legalLastUpdated.trim()
                ? cleanText(body.legalLastUpdated, 60)
                : current.legalLastUpdated,
            privacyPolicyText:
              typeof body.privacyPolicyText === 'string' && body.privacyPolicyText.trim()
                ? cleanText(body.privacyPolicyText, 12000)
                : current.privacyPolicyText,
            termsOfUseText:
              typeof body.termsOfUseText === 'string' && body.termsOfUseText.trim()
                ? cleanText(body.termsOfUseText, 12000)
                : current.termsOfUseText,
            pageTexts: cleanedPageTexts || current.pageTexts,
            platformSupport: ps
              ? {
                  ...current.platformSupport,
                  enabled:
                    typeof ps.enabled === 'boolean' ? ps.enabled : current.platformSupport.enabled,
                  headline: cleanText(ps.headline, 160) || current.platformSupport.headline,
                  explanation: cleanText(ps.explanation, 500) || current.platformSupport.explanation,
                  bankName: cleanText(ps.bankName, 100) || current.platformSupport.bankName,
                  accountHolder:
                    cleanText(ps.accountHolder, 120) || current.platformSupport.accountHolder,
                  ibanAngola: cleanText(ps.ibanAngola, 60) || current.platformSupport.ibanAngola,
                  multicaixaPhone:
                    cleanText(ps.multicaixaPhone, 40) || current.platformSupport.multicaixaPhone,
                  multicaixaReference:
                    cleanText(ps.multicaixaReference, 60) ||
                    current.platformSupport.multicaixaReference,
                  internationalDonationUrl:
                    cleanOptionalUrl(ps.internationalDonationUrl) ||
                    current.platformSupport.internationalDonationUrl,
                  internationalLabel:
                    cleanText(ps.internationalLabel, 120) ||
                    current.platformSupport.internationalLabel,
                  showServerGoalBar:
                    typeof ps.showServerGoalBar === 'boolean'
                      ? ps.showServerGoalBar
                      : current.platformSupport.showServerGoalBar,
                  monthlyServerGoalAoa:
                    typeof ps.monthlyServerGoalAoa === 'number' && ps.monthlyServerGoalAoa > 0
                      ? Math.min(100_000_000, Math.round(ps.monthlyServerGoalAoa))
                      : current.platformSupport.monthlyServerGoalAoa,
                  monthlyServerRaisedAoa:
                    typeof ps.monthlyServerRaisedAoa === 'number' && ps.monthlyServerRaisedAoa >= 0
                      ? Math.min(100_000_000, Math.round(ps.monthlyServerRaisedAoa))
                      : current.platformSupport.monthlyServerRaisedAoa,
                }
              : current.platformSupport,
          },
          env
        );

        await addAuditLogEdge(
          {
            userId: session.userId,
            userName: session.name,
            userRole: 'admin',
            action: cleanedPageTexts ? 'ADMIN_UPDATE_PAGE_TEXTS' : 'ADMIN_UPDATE_SETTINGS',
            entity: 'site_config',
            entityId: 'global',
            details: cleanedPageTexts
              ? 'Textos das páginas (CMS) e definições da plataforma atualizados.'
              : 'Definições dinâmicas, textos legais e apoio à plataforma atualizados.',
            ip: getClientIpEdge(request),
          },
          env
        );
        return jsonResponse({ siteConfig: updated }, 200, corsHeaders);
      }

      if (method === 'POST' && pathname === '/api/admin/transparency-reports') {
        const body = await parseJsonBody(request);
        const monthLabel = cleanText(body.monthLabel, 100);
        const summary = cleanText(body.summary, 400);
        if (!monthLabel || !summary) {
          return jsonResponse(
            { error: 'Indique período e resumo financeiro.' },
            400,
            corsHeaders
          );
        }
        const updated = await addTransparencyReportAdminEdge(
          {
            monthLabel,
            summary,
            serverCostsAoa: Math.max(0, Number(body.serverCostsAoa) || 0),
            donationsReceivedAoa: Math.max(0, Number(body.donationsReceivedAoa) || 0),
          },
          env
        );
        return jsonResponse({ siteConfig: updated }, 201, corsHeaders);
      }
    }

    return jsonResponse({ error: 'Rota API não encontrada.' }, 404, corsHeaders);
  } catch (err) {
    console.error('MapaJuda API error:', err);
    return jsonResponse({ error: 'Erro interno ao processar o pedido.' }, 500, corsHeaders);
  }
}
