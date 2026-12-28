import type {
  AccountRole,
  AccountUser,
  Campaign,
  DistributionPoint,
  Donation,
  EntityCategoryType,
  FoodSurplus,
  HelpGroup,
  HelpRequest,
  MediaAttachment,
  RequestStatus,
  SocialCategory,
  UrgencyLevel,
  Volunteer,
} from '../types';
import { REGIONS_ANGOLA } from '../services/territory';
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
} from './edgeAuth';
import {
  addAuditLogEdge,
  addCampaignEdge,
  addDonationEdge,
  addHelpGroupEdge,
  addHelpRequestEdge,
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
  deleteCampaignAdminEdge,
  deleteHelpGroupAdminEdge,
  deleteHelpRequestAdminEdge,
  deleteSupportPointAdminEdge,
  findAccountByEmailEdge,
  findAccountByIdEdge,
  getAdminOverviewEdge,
  getAdminPasswordHashEdge,
  getAuditLogsEdge,
  getBootstrapPayloadEdge,
  getSiteConfigEdge,
  isNeonConfiguredEdge,
  joinHelpGroupEdge,
  registerAccountEdge,
  removeTeamMemberFromAccountEdge,
  reportHelpRequestSpamEdge,
  reserveSurplusEdge,
  resolveHelpRequestWithReportEdge,
  sanitizeAccount,
  setAdminPasswordHashEdge,
  updateAccountAdminEdge,
  updateCampaignAdminEdge,
  updateHelpRequestStatusEdge,
  updateSiteConfigAdminEdge,
} from './edgeDb';

const VALID_CATEGORIES = new Set<SocialCategory>([
  'alimentacao',
  'agua',
  'energia',
  'saude',
  'habitacao',
  'educacao',
  'emprego',
  'vulneraveis',
  'seguranca',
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
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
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
      if (
        dataUrl.length <= 460_000 &&
        dataUrl.startsWith(`data:${mimeType};base64,`) &&
        /^[A-Za-z0-9+/=]+$/.test(dataUrl.slice(dataUrl.indexOf(',') + 1))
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
      // Base64 overhead for <=3.5MB binary is ~4.9MB string
      if (
        dataUrl.length <= 5_000_000 &&
        dataUrl.startsWith(`data:${mimeType};base64,`) &&
        /^[A-Za-z0-9+/=]+$/.test(dataUrl.slice(dataUrl.indexOf(',') + 1))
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
  if (category === 'seguranca') {
    return '/src/assets/images/angola_public_safety_community_1798322260152.jpg';
  }
  return '/src/assets/images/angola_food_water_aid_1798319720068.jpg';
}

function jsonResponse(
  data: unknown,
  status = 200,
  corsHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    },
  });
}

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

async function resolveSession(
  request: Request,
  env: RuntimeEnv
): Promise<SessionPayload | null> {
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
          runtime: 'edge-compatible',
          database: isNeonConfiguredEdge(env) ? 'neon-http-serverless' : 'local-persistent',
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
          databaseEngine: isNeonConfiguredEdge(env) ? 'neon-http-serverless' : 'local-persistent',
        },
        200,
        corsHeaders
      );
    }

    if (method === 'GET' && pathname === '/api/bootstrap') {
      const payload = await getBootstrapPayloadEdge(env);
      return jsonResponse(payload, 200, corsHeaders);
    }

    // --- Authentication Status & Account Routes ---
    if (method === 'GET' && pathname === '/api/auth/status') {
      const envPasscode = env.ADMIN_PASSCODE?.trim();
      const savedHash = await getAdminPasswordHashEdge(env);
      const session = await resolveSession(request, env);
      let user: AccountUser | null = null;
      if (session) {
        if (session.role === 'admin') {
          user = {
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
        } else {
          const acc = await findAccountByIdEdge(session.userId, env);
          if (acc && !acc.suspended) user = sanitizeAccount(acc);
        }
      }
      return jsonResponse(
        {
          adminConfigured: Boolean(envPasscode || savedHash),
          envAdminActive: Boolean(envPasscode),
          user,
        },
        200,
        corsHeaders
      );
    }

    if (method === 'POST' && pathname === '/api/auth/register') {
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

      const newAccount = {
        id: randomId('acc'),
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
        passwordHash: await hashPasswordEdge(password),
        approvalStatus: isInstitutional ? ('pending_approval' as const) : ('approved' as const),
        verified: false,
        suspended: false,
        teamMembers: [],
        createdAt: new Date().toISOString(),
      };

      const user = await registerAccountEdge(newAccount, env);
      const token = await signSessionToken(
        {
          userId: user.id,
          role: user.role,
          name: user.organizationName || user.name,
          email: user.email,
        },
        env
      );

      await addAuditLogEdge(
        {
          userId: user.id,
          userName: user.organizationName || user.name,
          userRole: user.role,
          action: 'REGISTER_ACCOUNT',
          entity: 'account',
          entityId: user.id,
          details: `Nova conta (${entityType}) registada em ${user.municipality}, ${user.province}.`,
          ip: getClientIpEdge(request),
        },
        env
      );

      return jsonResponse({ token, user }, 201, corsHeaders);
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await parseJsonBody(request);
      const email = cleanEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!email || !password) {
        return jsonResponse({ error: 'Informe o e-mail e a senha.' }, 400, corsHeaders);
      }

      const account = await findAccountByEmailEdge(email, env);
      if (!account || !(await verifyPasswordEdge(password, account.passwordHash))) {
        return jsonResponse({ error: 'E-mail ou senha incorretos.' }, 401, corsHeaders);
      }
      if (account.suspended) {
        return jsonResponse(
          { error: 'Esta conta foi suspensa pela administração do MapaJuda.' },
          403,
          corsHeaders
        );
      }

      const user = sanitizeAccount(account);
      const token = await signSessionToken(
        {
          userId: user.id,
          role: user.role,
          name: user.organizationName || user.name,
          email: user.email,
        },
        env
      );
      return jsonResponse({ token, user }, 200, corsHeaders);
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      return jsonResponse({ ok: true }, 200, corsHeaders);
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
          { error: 'Selecione pelo menos um pedido ou denúncia.' },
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

      if (category === 'seguranca' && config.enableSafetyAlerts === false) {
        return jsonResponse(
          { error: 'O envio de alertas de segurança está temporariamente pausado pela moderação.' },
          403,
          corsHeaders
        );
      }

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

      const defaultTitle =
        category === 'seguranca'
          ? `Alerta de Segurança — ${neighborhood}`
          : category === 'agua'
          ? `Denúncia de Água — ${neighborhood}`
          : category === 'energia'
          ? `Denúncia de Luz — ${neighborhood}`
          : `Pedido Anónimo — ${neighborhood}`;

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

      const adminReqMatch = pathname.match(/^\/api\/admin\/requests\/([^/]+)$/);
      if (adminReqMatch) {
        const id = cleanText(decodeURIComponent(adminReqMatch[1]), 60);
        if (method === 'PATCH') {
          const body = await parseJsonBody(request);
          const patch: {
            safeDisplayName?: string;
            notes?: string;
            status?: RequestStatus;
            spamReportsCount?: number;
          } = {};
          if (typeof body.safeDisplayName === 'string') {
            patch.safeDisplayName = cleanText(body.safeDisplayName, 120);
          }
          if (typeof body.notes === 'string') {
            patch.notes = cleanText(body.notes, 500);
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
              details: `Registo ${id} eliminado permanentemente pelo Super Admin.`,
              ip: getClientIpEdge(request),
            },
            env
          );
          return jsonResponse({ ok: true }, 200, corsHeaders);
        }
      }

      const adminPointMatch = pathname.match(/^\/api\/admin\/support-points\/([^/]+)$/);
      if (method === 'DELETE' && adminPointMatch) {
        const id = cleanText(decodeURIComponent(adminPointMatch[1]), 60);
        const removed = await deleteSupportPointAdminEdge(id, env);
        if (!removed) {
          return jsonResponse({ error: 'Ponto de apoio não encontrado.' }, 404, corsHeaders);
        }
        return jsonResponse({ ok: true }, 200, corsHeaders);
      }

      const adminCampMatch = pathname.match(/^\/api\/admin\/campaigns\/([^/]+)$/);
      if (adminCampMatch) {
        const id = cleanText(decodeURIComponent(adminCampMatch[1]), 60);
        if (method === 'PATCH') {
          const body = await parseJsonBody(request);
          const status = body.status;
          if (status !== 'active' && status !== 'paused' && status !== 'completed') {
            return jsonResponse({ error: 'Estado de campanha inválido.' }, 400, corsHeaders);
          }
          const updated = await updateCampaignAdminEdge(id, status, env);
          if (!updated) {
            return jsonResponse({ error: 'Campanha não encontrada.' }, 404, corsHeaders);
          }
          return jsonResponse({ campaign: updated }, 200, corsHeaders);
        }
        if (method === 'DELETE') {
          const removed = await deleteCampaignAdminEdge(id, env);
          if (!removed) {
            return jsonResponse({ error: 'Campanha não encontrada.' }, 404, corsHeaders);
          }
          return jsonResponse({ ok: true }, 200, corsHeaders);
        }
      }

      const adminGroupMatch = pathname.match(/^\/api\/admin\/groups\/([^/]+)$/);
      if (method === 'DELETE' && adminGroupMatch) {
        const id = cleanText(decodeURIComponent(adminGroupMatch[1]), 60);
        const removed = await deleteHelpGroupAdminEdge(id, env);
        if (!removed) {
          return jsonResponse({ error: 'Grupo não encontrado.' }, 404, corsHeaders);
        }
        return jsonResponse({ ok: true }, 200, corsHeaders);
      }

      const adminAccMatch = pathname.match(/^\/api\/admin\/accounts\/([^/]+)$/);
      if (adminAccMatch) {
        const id = cleanText(decodeURIComponent(adminAccMatch[1]), 60);
        if (method === 'PATCH') {
          const body = await parseJsonBody(request);
          const patch: {
            verified?: boolean;
            suspended?: boolean;
            role?: AccountRole;
            approvalStatus?: 'pending_approval' | 'approved' | 'rejected';
            entityType?: EntityCategoryType;
          } = {};
          if (typeof body.verified === 'boolean') patch.verified = body.verified;
          if (typeof body.suspended === 'boolean') patch.suspended = body.suspended;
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
          await addAuditLogEdge(
            {
              userId: session.userId,
              userName: session.name,
              userRole: 'admin',
              action: 'ADMIN_UPDATE_ACCOUNT',
              entity: 'account',
              entityId: id,
              details: `Conta "${updated.organizationName || updated.name}" atualizada (verificada=${updated.verified}).`,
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
            allowAnonymousSafetyReports:
              typeof body.allowAnonymousSafetyReports === 'boolean'
                ? body.allowAnonymousSafetyReports
                : current.allowAnonymousSafetyReports,
            enableSafetyAlerts:
              typeof body.enableSafetyAlerts === 'boolean'
                ? body.enableSafetyAlerts
                : current.enableSafetyAlerts,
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
            action: 'ADMIN_UPDATE_SETTINGS',
            entity: 'site_config',
            entityId: 'global',
            details: 'Definições dinâmicas, textos legais e apoio à plataforma atualizados.',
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
