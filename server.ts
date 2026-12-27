import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  HelpRequest,
  SocialCategory,
  UrgencyLevel,
  RequestStatus,
  DistributionPoint,
  Donation,
  FoodSurplus,
  Volunteer,
  AccountRole,
  EntityCategoryType,
  Campaign,
  HelpGroup,
} from './src/types/index.ts';
import {
  getBootstrapData,
  getSiteConfig,
  addHelpRequest,
  updateHelpRequestStatus,
  batchAssumeHelpRequests,
  resolveHelpRequestWithReport,
  confirmAnonymousResolution,
  reportHelpRequestSpam,
  adminUpdateHelpRequest,
  addSupportPoint,
  addDonation,
  addSurplus,
  reserveSurplus,
  addVolunteer,
  applyToTask,
  isNeonConfigured,
  getAdminAuthConfig,
  setInitialAdminPasswordHash,
  findAccountByEmail,
  findAccountById,
  createAccount,
  sanitizeAccount,
  addTeamMemberToAccount,
  removeTeamMemberFromAccount,
  addCampaign,
  addHelpGroup,
  joinHelpGroup,
  getAdminOverview,
  deleteHelpRequestAdmin,
  deleteSupportPointAdmin,
  updateCampaignAdmin,
  deleteCampaignAdmin,
  deleteHelpGroupAdmin,
  updateAccountAdmin,
  deleteAccountAdmin,
  updateSiteConfigAdmin,
  addTransparencyReportAdmin,
  addAuditLog,
  getAuditLogs,
} from './src/server/neonDb.ts';
import {
  hashPassword,
  verifyPassword,
  verifyPlainSecret,
  issueSession,
  revokeSession,
  getSessionFromRequest,
  requireAuth,
  requireAdmin,
  type AuthedRequest,
} from './src/server/auth.ts';
import { REGIONS_ANGOLA } from './src/services/territory.ts';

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
  'cidadao',
  'outro',
]);

// Sliding-window anti-spam rate limiter per IP
const ipSubmissionLog = new Map<string, number[]>();

function checkHourlyRateLimit(ip: string, maxPerHour: number): boolean {
  const now = Date.now();
  const cutoff = now - 60 * 60 * 1000;
  const recent = (ipSubmissionLog.get(ip) || []).filter((ts) => ts > cutoff);
  if (recent.length >= Math.max(3, maxPerHour)) {
    ipSubmissionLog.set(ip, recent);
    return false;
  }
  recent.push(now);
  ipSubmissionLog.set(ip, recent);
  return true;
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : typeof fwd === 'string' ? fwd.split(',')[0] : req.ip;
  return (raw || 'local').trim().slice(0, 45);
}

function cleanText(value: unknown, maxLen = 280): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function cleanOptionalUrl(value: unknown): string | undefined {
  const raw = cleanText(value, 240);
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function cleanResolutionPhoto(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  // Accept strictly EXIF-stripped JPEG or WebP data URLs capped at 420KB
  if (
    trimmed.length <= 420_000 &&
    (trimmed.startsWith('data:image/jpeg;base64,') ||
      trimmed.startsWith('data:image/webp;base64,'))
  ) {
    return trimmed;
  }
  return undefined;
}

function clampCoord(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) return fallback;
  return num;
}

function fuzzCoordinate(value: number): number {
  const offset = crypto.randomInt(-65, 66) / 10000;
  return Number((value + offset).toFixed(5));
}

function maskPhone(raw: string, trackingCode?: string): string {
  if (!raw || raw.toLowerCase().includes('anónim') || raw.toLowerCase().includes('anonim')) {
    return trackingCode ? `Anónimo (PIN ${trackingCode})` : 'Registo Anónimo';
  }
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 6) return trackingCode ? `Anónimo (PIN ${trackingCode})` : '+244 9XX *** XXX';
  const last3 = digits.slice(-3);
  const prefix = digits.slice(0, 3);
  return `+244 ${prefix} *** ${last3}`;
}

function pickCampaignImage(category: SocialCategory): string {
  if (category === 'saude' || category === 'vulneraveis') {
    return '/src/assets/images/angola_health_mobile_clinic_1798319721043.jpg';
  }
  if (category === 'educacao' || category === 'emprego') {
    return '/src/assets/images/angola_school_youth_kit_1798319721060.jpg';
  }
  if (category === 'energia') {
    return '/src/assets/images/angola_water_energy_utilities_1798322259953.jpg';
  }
  if (category === 'seguranca') {
    return '/src/assets/images/angola_public_safety_community_1798322260152.jpg';
  }
  return '/src/assets/images/angola_food_water_aid_1798319720068.jpg';
}

function mapEntityTypeToRole(entityType: EntityCategoryType, fallbackRole?: AccountRole): AccountRole {
  if (entityType === 'cidadao') return 'cidadao';
  if (entityType === 'empresa') return 'empresa';
  if (entityType === 'governo') return 'governo';
  if (fallbackRole && VALID_PUBLIC_ROLES.has(fallbackRole)) return fallbackRole;
  return 'ong';
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Scoped CORS for Cloudflare Pages frontend -> Vercel/Node backend deployment
  app.use('/api', (req, res, next) => {
    const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim();
    const requestOrigin = req.headers.origin;
    if (allowedOrigin && requestOrigin === allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'mapajuda-api',
      database: isNeonConfigured() ? 'neon_postgresql' : 'local_store',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/config', (_req, res) => {
    const mapboxToken =
      process.env.MAPBOX_ACCESS_TOKEN?.trim() ||
      process.env.VITE_MAPBOX_ACCESS_TOKEN?.trim() ||
      '';
    res.json({
      platformName: 'MapaJuda',
      country: 'Angola',
      defaultCenter: { lat: -8.8383, lng: 13.2344 },
      mapboxToken,
      hasMapboxToken: Boolean(mapboxToken),
      databaseEngine: isNeonConfigured() ? 'neon_postgresql' : 'local_store',
    });
  });

  app.get('/api/bootstrap', async (_req, res) => {
    try {
      const data = await getBootstrapData();
      res.json(data);
    } catch (error) {
      console.error('Bootstrap error:', error);
      res.status(500).json({ error: 'Não foi possível carregar os dados do MapaJuda.' });
    }
  });

  // --- Authentication & Hybrid Institutional Access Routes ---

  app.get('/api/auth/status', async (req, res) => {
    try {
      const adminCfg = await getAdminAuthConfig();
      const session = getSessionFromRequest(req);
      let user = null;
      if (session) {
        if (session.role === 'admin') {
          user = {
            id: session.userId,
            name: session.name,
            email: session.email,
            phone: '+244 923 410 220',
            role: 'admin' as AccountRole,
            province: 'Luanda',
            municipality: 'Luanda',
            approvalStatus: 'approved' as const,
            verified: true,
            createdAt: new Date(session.createdAt).toISOString(),
          };
        } else {
          const found = await findAccountById(session.userId);
          if (found && !found.suspended) {
            user = sanitizeAccount(found);
          }
        }
      }
      res.json({
        adminConfigured: adminCfg.adminConfigured,
        envAdminActive: adminCfg.envAdminActive,
        user,
      });
    } catch (error) {
      console.error('Auth status error:', error);
      res.status(500).json({ error: 'Erro ao verificar sessão.' });
    }
  });

  app.post('/api/auth/admin-bootstrap', async (req, res) => {
    try {
      const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
      if (password.length < 8) {
        res.status(400).json({ error: 'A senha de administrador deve ter pelo menos 8 caracteres.' });
        return;
      }
      const hashed = hashPassword(password);
      const claimed = await setInitialAdminPasswordHash(hashed);
      if (!claimed) {
        res.status(403).json({ error: 'A senha de administrador já foi configurada.' });
        return;
      }
      const adminUser = {
        id: 'admin-root',
        name: 'Administrador MapaJuda',
        email: 'admin@mapajuda.ao',
        phone: '+244 923 410 220',
        role: 'admin' as AccountRole,
        province: 'Luanda',
        municipality: 'Luanda',
        approvalStatus: 'approved' as const,
        verified: true,
        createdAt: new Date().toISOString(),
      };
      const session = issueSession(adminUser);
      await addAuditLog({
        userId: adminUser.id,
        userName: adminUser.name,
        userRole: 'admin',
        action: 'ADMIN_SETUP',
        entity: 'system',
        entityId: 'admin-root',
        details: 'Credencial inicial do Super Admin configurada.',
        ip: getClientIp(req),
      });
      res.status(201).json({ token: session.token, user: adminUser });
    } catch (error) {
      console.error('Admin bootstrap error:', error);
      res.status(500).json({ error: 'Não foi possível configurar o administrador.' });
    }
  });

  app.post('/api/auth/admin-login', async (req, res) => {
    try {
      const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
      if (!password) {
        res.status(400).json({ error: 'Digite a senha de administrador.' });
        return;
      }
      const cfg = await getAdminAuthConfig();
      if (!cfg.adminConfigured) {
        res.status(400).json({ error: 'Defina primeiro a senha de administrador.' });
        return;
      }

      const envPass = process.env.ADMIN_PASSCODE?.trim();
      const valid = envPass
        ? verifyPlainSecret(password, envPass)
        : Boolean(cfg.storedHash && verifyPassword(password, cfg.storedHash));

      if (!valid) {
        res.status(401).json({ error: 'Senha de administrador incorreta.' });
        return;
      }

      const adminUser = {
        id: 'admin-root',
        name: 'Administrador MapaJuda',
        email: 'admin@mapajuda.ao',
        phone: '+244 923 410 220',
        role: 'admin' as AccountRole,
        province: 'Luanda',
        municipality: 'Luanda',
        approvalStatus: 'approved' as const,
        verified: true,
        createdAt: new Date().toISOString(),
      };
      const session = issueSession(adminUser);
      res.json({ token: session.token, user: adminUser });
    } catch (error) {
      console.error('Admin login error:', error);
      res.status(500).json({ error: 'Erro ao iniciar sessão de administrador.' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const body = req.body ?? {};
      const name = cleanText(body.name, 100);
      const email = cleanText(body.email, 140).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      const entityType: EntityCategoryType = VALID_ENTITY_TYPES.has(body.entityType)
        ? body.entityType
        : body.role === 'empresa'
        ? 'empresa'
        : body.role === 'governo'
        ? 'governo'
        : body.role === 'cidadao'
        ? 'cidadao'
        : 'ong';
      const role = mapEntityTypeToRole(entityType, body.role);

      if (!name || !email || !email.includes('@')) {
        res.status(400).json({ error: 'Preencha um nome e e-mail válidos.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });
        return;
      }

      const existing = await findAccountByEmail(email);
      if (existing) {
        res.status(409).json({ error: 'Já existe uma conta registada com este e-mail.' });
        return;
      }

      const focusAreas = Array.isArray(body.focusAreas)
        ? body.focusAreas.filter((c: unknown): c is SocialCategory =>
            VALID_CATEGORIES.has(c as SocialCategory)
          )
        : [];

      const physicalAddress = cleanText(body.physicalAddress, 180) || undefined;
      const isInstitution = role !== 'cidadao';

      const stored = {
        id: `acc-${crypto.randomUUID().slice(0, 8)}`,
        name,
        organizationName: cleanText(body.organizationName, 140) || (isInstitution ? name : undefined),
        entityType,
        focusAreas,
        physicalAddress,
        hasPhysicalPoint: Boolean(body.hasPhysicalPoint && physicalAddress),
        email,
        phone: cleanText(body.phone, 35) || '+244 923 000 000',
        role,
        province: cleanText(body.province, 80) || 'Luanda',
        municipality: cleanText(body.municipality, 80) || 'Luanda',
        registrationCode: cleanText(body.registrationCode, 80) || undefined,
        // Institutional accounts start as Pendente de Aprovação until Admin validates
        approvalStatus: (isInstitution ? 'pending_approval' : 'approved') as 'pending_approval' | 'approved',
        verified: !isInstitution,
        suspended: false,
        teamMembers: [],
        createdAt: new Date().toISOString(),
        passwordHash: hashPassword(password),
      };

      const user = await createAccount(stored);
      const session = issueSession(user);
      await addAuditLog({
        userId: user.id,
        userName: user.organizationName || user.name,
        userRole: user.role,
        action: 'REGISTER_ACCOUNT',
        entity: 'account',
        entityId: user.id,
        details: `Nova conta (${entityType}) criada em ${user.municipality}, ${user.province} — Estado: ${user.approvalStatus}.`,
        ip: getClientIp(req),
      });
      res.status(201).json({ token: session.token, user });
    } catch (error) {
      console.error('Register error:', error);
      res.status(500).json({ error: 'Erro ao criar conta.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const email = cleanText(req.body?.email, 140).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || !password) {
        res.status(400).json({ error: 'Informe e-mail e senha.' });
        return;
      }
      const account = await findAccountByEmail(email);
      if (!account || !account.passwordHash || !verifyPassword(password, account.passwordHash)) {
        res.status(401).json({ error: 'E-mail ou senha inválidos.' });
        return;
      }
      if (account.suspended) {
        res.status(403).json({ error: 'Esta conta encontra-se suspensa pela moderação.' });
        return;
      }
      const user = sanitizeAccount(account);
      const session = issueSession(user);
      res.json({ token: session.token, user });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ error: 'Erro ao iniciar sessão.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      revokeSession(header.slice('Bearer '.length).trim());
    }
    res.json({ ok: true });
  });

  // --- Organization Panel Protected Routes (/api/org/*) ---

  app.post('/api/org/requests/batch-assume', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const ids = Array.isArray(req.body?.ids)
        ? req.body.ids.map((i: unknown) => cleanText(i, 60)).filter(Boolean).slice(0, 30)
        : [];
      if (ids.length === 0) {
        res.status(400).json({ error: 'Selecione pelo menos um caso para assumir.' });
        return;
      }
      const account = req.session?.userId ? await findAccountById(req.session.userId) : null;
      if (account?.suspended) {
        res.status(403).json({ error: 'Conta suspensa.' });
        return;
      }
      const actorName = account?.organizationName || req.session?.name || 'Organização Parceira';
      const updated = await batchAssumeHelpRequests(ids, req.session!.userId, actorName);
      await addAuditLog({
        userId: req.session!.userId,
        userName: actorName,
        userRole: req.session!.role,
        action: 'BATCH_ASSUME_REQUESTS',
        entity: 'help_request',
        entityId: ids.join(',').slice(0, 120),
        details: `${actorName} assumiu ${updated.length} caso(s) em lote para atendimento.`,
        ip: getClientIp(req),
      });
      res.json({ updated, count: updated.length });
    } catch (error) {
      console.error('Batch assume error:', error);
      res.status(500).json({ error: 'Erro ao assumir casos em lote.' });
    }
  });

  app.post('/api/org/requests/:id/resolve', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const id = cleanText(req.params.id, 60);
      const summary = cleanText(req.body?.resolutionSummary, 500);
      if (!summary) {
        res.status(400).json({ error: 'Escreva um breve resumo do que foi feito.' });
        return;
      }
      const photoUrl = cleanResolutionPhoto(req.body?.resolutionPhotoUrl);
      const account = req.session?.userId ? await findAccountById(req.session.userId) : null;
      if (account?.suspended) {
        res.status(403).json({ error: 'Conta suspensa.' });
        return;
      }
      const actorName = account?.organizationName || req.session?.name || 'Organização Parceira';
      const updated = await resolveHelpRequestWithReport(id, {
        resolvedBy: actorName,
        resolvedByOrgId: req.session!.userId,
        resolutionSummary: summary,
        resolutionPhotoUrl: photoUrl,
      });
      if (!updated) {
        res.status(404).json({ error: 'Caso não encontrado.' });
        return;
      }
      await addAuditLog({
        userId: req.session!.userId,
        userName: actorName,
        userRole: req.session!.role,
        action: 'RESOLVE_REQUEST',
        entity: 'help_request',
        entityId: id,
        details: `Caso "${updated.safeDisplayName}" marcado como resolvido (Verde): ${summary.slice(0, 120)}`,
        ip: getClientIp(req),
      });
      res.json({ request: updated });
    } catch (error) {
      console.error('Resolve request error:', error);
      res.status(500).json({ error: 'Erro ao concluir caso.' });
    }
  });

  app.post('/api/org/team', requireAuth, async (req: AuthedRequest, res) => {
    try {
      if (!req.session || req.session.role === 'admin') {
        res.status(400).json({ error: 'Apenas contas de organização gerem equipa interna.' });
        return;
      }
      const name = cleanText(req.body?.name, 100);
      const email = cleanText(req.body?.email, 140).toLowerCase();
      const roleTitle = cleanText(req.body?.roleTitle, 80) || 'Colaborador de Campo';
      if (!name || !email || !email.includes('@')) {
        res.status(400).json({ error: 'Indique nome e e-mail válidos do colaborador.' });
        return;
      }
      const updatedUser = await addTeamMemberToAccount(req.session.userId, {
        name,
        email,
        roleTitle,
      });
      if (!updatedUser) {
        res.status(404).json({ error: 'Conta não encontrada.' });
        return;
      }
      await addAuditLog({
        userId: req.session.userId,
        userName: updatedUser.organizationName || updatedUser.name,
        userRole: req.session.role,
        action: 'ADD_TEAM_MEMBER',
        entity: 'account',
        entityId: req.session.userId,
        details: `Colaborador "${name}" (${roleTitle}) adicionado à equipa interna.`,
        ip: getClientIp(req),
      });
      res.status(201).json({ user: updatedUser });
    } catch (error) {
      console.error('Add team member error:', error);
      res.status(500).json({ error: 'Erro ao adicionar colaborador.' });
    }
  });

  app.delete('/api/org/team/:memberId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      if (!req.session) return;
      const memberId = cleanText(req.params.memberId, 60);
      const updatedUser = await removeTeamMemberFromAccount(req.session.userId, memberId);
      if (!updatedUser) {
        res.status(404).json({ error: 'Conta ou membro não encontrado.' });
        return;
      }
      await addAuditLog({
        userId: req.session.userId,
        userName: updatedUser.organizationName || updatedUser.name,
        userRole: req.session.role,
        action: 'REMOVE_TEAM_MEMBER',
        entity: 'account',
        entityId: req.session.userId,
        details: `Colaborador ${memberId} removido da equipa interna.`,
        ip: getClientIp(req),
      });
      res.json({ user: updatedUser });
    } catch (error) {
      console.error('Remove team member error:', error);
      res.status(500).json({ error: 'Erro ao remover colaborador.' });
    }
  });

  // --- Authenticated Community Campaigns & Help Groups ---

  app.post('/api/campaigns', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const body = req.body ?? {};
      const title = cleanText(body.title, 140);
      const description = cleanText(body.description, 500);
      if (!title || !description) {
        res.status(400).json({ error: 'Título e descrição da campanha são obrigatórios.' });
        return;
      }
      const category = VALID_CATEGORIES.has(body.category)
        ? (body.category as SocialCategory)
        : 'alimentacao';
      const financialGoal = Math.min(500_000_000, Math.max(50_000, Number(body.financialGoal) || 500_000));
      const foodGoalUnits = Math.min(100_000, Math.max(10, Number(body.foodGoalUnits) || 100));
      const expectedBeneficiaries = Math.min(100_000, Math.max(5, Number(body.expectedBeneficiaries) || 150));

      const account = req.session?.userId ? await findAccountById(req.session.userId) : null;
      const orgLabel =
        cleanText(body.organizationName, 120) ||
        account?.organizationName ||
        req.session?.name ||
        'Iniciativa Solidária MapaJuda';

      const province = cleanText(body.province, 80) || account?.province || 'Luanda';
      const municipality = cleanText(body.municipality, 80) || account?.municipality || 'Luanda';
      const region = REGIONS_ANGOLA.find((r) => r.name.toLowerCase() === province.toLowerCase());
      const today = new Date().toISOString().slice(0, 10);

      const campaign: Campaign = {
        id: `camp-${crypto.randomUUID().slice(0, 8)}`,
        category,
        organizationId: req.session?.userId || 'org-community',
        organizationName: orgLabel,
        title,
        description,
        imageUrl: pickCampaignImage(category),
        financialGoal,
        financialRaised: 0,
        foodGoalUnits,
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
        expectedBeneficiaries,
        status: 'active',
      };

      await addCampaign(campaign);
      await addAuditLog({
        userId: req.session!.userId,
        userName: orgLabel,
        userRole: req.session!.role,
        action: 'CREATE_CAMPAIGN',
        entity: 'campaign',
        entityId: campaign.id,
        details: `Campanha "${campaign.title}" criada em ${campaign.municipality}, ${campaign.province}.`,
        ip: getClientIp(req),
      });
      res.status(201).json({ campaign });
    } catch (error) {
      console.error('Create campaign error:', error);
      res.status(500).json({ error: 'Erro ao criar campanha.' });
    }
  });

  app.post('/api/groups', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const body = req.body ?? {};
      const name = cleanText(body.name, 140);
      const description = cleanText(body.description, 450);
      if (!name || !description) {
        res.status(400).json({ error: 'Nome e descrição do grupo são obrigatórios.' });
        return;
      }
      const category = VALID_CATEGORIES.has(body.category)
        ? (body.category as SocialCategory)
        : 'alimentacao';
      const account = req.session?.userId ? await findAccountById(req.session.userId) : null;
      const itemsCollecting = Array.isArray(body.itemsCollecting)
        ? body.itemsCollecting.map((i: unknown) => cleanText(i, 60)).filter(Boolean).slice(0, 8)
        : cleanText(body.itemsCollecting, 200)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 8);

      const group: HelpGroup = {
        id: `grp-${crypto.randomUUID().slice(0, 8)}`,
        category,
        name,
        description,
        organizerName:
          account?.organizationName || req.session?.name || 'Organizador Comunitário',
        organizerRole: req.session?.role || 'cidadao',
        province: cleanText(body.province, 80) || account?.province || 'Luanda',
        municipality: cleanText(body.municipality, 80) || account?.municipality || 'Luanda',
        meetingPoint: cleanText(body.meetingPoint, 180) || 'Ponto de recolha a combinar no grupo',
        itemsCollecting: itemsCollecting.length > 0 ? itemsCollecting : ['Donativos essenciais'],
        whatsappLink: cleanOptionalUrl(body.whatsappLink),
        membersCount: 1,
        status: 'active',
        createdAt: new Date().toISOString(),
      };

      await addHelpGroup(group);
      res.status(201).json({ group });
    } catch (error) {
      console.error('Create group error:', error);
      res.status(500).json({ error: 'Erro ao criar grupo de ajuda.' });
    }
  });

  app.post('/api/groups/:id/join', async (req, res) => {
    try {
      const id = cleanText(req.params.id, 60);
      const group = await joinHelpGroup(id);
      if (!group) {
        res.status(404).json({ error: 'Grupo não encontrado.' });
        return;
      }
      res.json({ group });
    } catch (error) {
      console.error('Join group error:', error);
      res.status(500).json({ error: 'Erro ao entrar no grupo.' });
    }
  });

  // --- Public Anonymous Citizen Routes (No Login Required) ---

  app.post('/api/requests', async (req, res) => {
    try {
      const config = await getSiteConfig();
      const clientIp = getClientIp(req);
      if (!checkHourlyRateLimit(clientIp, config.maxReportsPerHour || 25)) {
        res.status(429).json({
          error: 'Limite temporário de envios atingido para evitar spam. Tente novamente mais tarde.',
        });
        return;
      }

      const body = req.body ?? {};
      const category = VALID_CATEGORIES.has(body.category)
        ? (body.category as SocialCategory)
        : 'alimentacao';

      if (category === 'seguranca' && config.enableSafetyAlerts === false) {
        res.status(403).json({
          error: 'O envio de alertas de segurança está temporariamente pausado pela administração.',
        });
        return;
      }

      const urgency = VALID_URGENCIES.has(body.urgency)
        ? (body.urgency as UrgencyLevel)
        : 'high';

      const province = cleanText(body.province, 80) || 'Luanda';
      const municipality = cleanText(body.municipality, 80) || 'Cazenga';
      const neighborhood = cleanText(body.neighborhood, 100) || 'Zona Residencial';
      const rawName = cleanText(body.safeDisplayName, 90);
      const isAnonymous = body.isAnonymous === true || !rawName;
      const pinNumber = crypto.randomInt(1000, 9999);
      const trackingCode = `MJ-${pinNumber}`;
      const safeDisplayName = isAnonymous
        ? `${category === 'seguranca' ? 'Alerta Anónimo' : category === 'agua' || category === 'energia' ? 'Denúncia Anónima' : 'Pedido Anónimo'} #${pinNumber} — ${neighborhood}`
        : rawName;

      const needs = Array.isArray(body.needs)
        ? body.needs
            .map((n: unknown) => cleanText(n, 60))
            .filter(Boolean)
            .slice(0, 8)
        : ['Apoio prioritário'];

      const baseLat = clampCoord(body.lat, -8.8383, -18.5, -4.0);
      const baseLng = clampCoord(body.lng, 13.2344, 11.0, 24.5);
      const rawPhone = isAnonymous ? '' : cleanText(body.contactPhone || body.contactPhoneProtected, 30);

      const now = new Date().toISOString();
      const created: HelpRequest = {
        id: `req-${crypto.randomUUID().slice(0, 8)}`,
        category,
        beneficiaryType:
          body.beneficiaryType === 'self' || body.beneficiaryType === 'other'
            ? body.beneficiaryType
            : 'family',
        safeDisplayName,
        isAnonymous,
        trackingCode,
        householdTotal: Math.min(50, Math.max(1, Number(body.householdTotal) || 1)),
        childrenCount: Math.min(30, Math.max(0, Number(body.childrenCount) || 0)),
        elderlyCount: Math.min(20, Math.max(0, Number(body.elderlyCount) || 0)),
        urgency,
        needs: needs.length > 0 ? needs : ['Apoio prioritário'],
        notes: cleanText(body.notes, 450),
        country: 'Angola',
        province,
        municipality,
        neighborhood,
        lat: fuzzCoordinate(baseLat),
        lng: fuzzCoordinate(baseLng),
        status: config.autoApproveRequests ? 'approved' : 'pending_review',
        contactPhoneProtected: maskPhone(rawPhone, trackingCode),
        whatsappPublic: '+244923410220',
        spamReportsCount: 0,
        createdAt: now,
        updatedAt: now,
      };

      await addHelpRequest(created);
      res.status(201).json({ request: created, trackingCode });
    } catch (error) {
      console.error('Create request error:', error);
      res.status(500).json({ error: 'Erro ao registar pedido de ajuda.' });
    }
  });

  app.post('/api/requests/:id/confirm-anonymous', async (req, res) => {
    try {
      const id = cleanText(req.params.id, 60);
      const trackingCode = cleanText(req.body?.trackingCode, 20);
      if (!trackingCode) {
        res.status(400).json({ error: 'Indique o código/PIN local (ex: MJ-1234).' });
        return;
      }
      const updated = await confirmAnonymousResolution(id, trackingCode);
      if (!updated) {
        res.status(403).json({ error: 'Código/PIN incorreto ou registo não encontrado.' });
        return;
      }
      res.json({ request: updated });
    } catch (error) {
      console.error('Anonymous confirm error:', error);
      res.status(500).json({ error: 'Erro ao confirmar resolução.' });
    }
  });

  app.post('/api/requests/:id/spam', async (req, res) => {
    try {
      const config = await getSiteConfig();
      if (!checkHourlyRateLimit(`spam:${getClientIp(req)}`, config.maxReportsPerHour || 25)) {
        res.status(429).json({ error: 'Demasiadas sinalizações nesta hora.' });
        return;
      }
      const id = cleanText(req.params.id, 60);
      const updated = await reportHelpRequestSpam(id);
      if (!updated) {
        res.status(404).json({ error: 'Registo não encontrado.' });
        return;
      }
      res.json({ request: updated });
    } catch (error) {
      console.error('Report spam error:', error);
      res.status(500).json({ error: 'Erro ao sinalizar spam.' });
    }
  });

  app.patch('/api/requests/:id/status', async (req, res) => {
    try {
      const id = cleanText(req.params.id, 60);
      const status = req.body?.status;
      if (!VALID_STATUSES.has(status)) {
        res.status(400).json({ error: 'Estado inválido.' });
        return;
      }
      const session = getSessionFromRequest(req);
      const matchedOrgName =
        cleanText(req.body?.matchedOrgName, 120) ||
        session?.name ||
        undefined;
      const updated = await updateHelpRequestStatus(id, status, matchedOrgName, session?.userId);
      if (!updated) {
        res.status(404).json({ error: 'Pedido não encontrado.' });
        return;
      }
      if (session) {
        await addAuditLog({
          userId: session.userId,
          userName: matchedOrgName || session.name,
          userRole: session.role,
          action: 'UPDATE_REQUEST_STATUS',
          entity: 'help_request',
          entityId: id,
          details: `Estado alterado para "${status}" em "${updated.safeDisplayName}".`,
          ip: getClientIp(req),
        });
      }
      res.json({ request: updated });
    } catch (error) {
      console.error('Update status error:', error);
      res.status(500).json({ error: 'Erro ao atualizar estado do pedido.' });
    }
  });

  app.post('/api/support-points', async (req, res) => {
    try {
      const config = await getSiteConfig();
      if (!checkHourlyRateLimit(`pt:${getClientIp(req)}`, config.maxReportsPerHour || 25)) {
        res.status(429).json({ error: 'Limite de registos por hora atingido.' });
        return;
      }
      const body = req.body ?? {};
      const name = cleanText(body.name, 120);
      if (!name) {
        res.status(400).json({ error: 'Nome do ponto de apoio é obrigatório.' });
        return;
      }
      const category = VALID_CATEGORIES.has(body.category)
        ? (body.category as SocialCategory)
        : 'alimentacao';

      const session = getSessionFromRequest(req);
      const account = session?.userId ? await findAccountById(session.userId) : null;

      const point: DistributionPoint = {
        id: `dp-${crypto.randomUUID().slice(0, 8)}`,
        category,
        organizationId: session?.userId || 'org-community',
        organizationName:
          cleanText(body.organizationName, 120) ||
          account?.organizationName ||
          'Iniciativa Comunitária Local',
        verifiedEntity: Boolean(account?.verified || session?.role === 'admin'),
        name,
        addressApprox: cleanText(body.addressApprox, 180) || 'Referência comunitária',
        province: cleanText(body.province, 80) || 'Luanda',
        municipality: cleanText(body.municipality, 80) || 'Luanda',
        lat: clampCoord(body.lat, -8.8383, -18.5, -4.0),
        lng: clampCoord(body.lng, 13.2344, 11.0, 24.5),
        daysOfWeek: cleanText(body.daysOfWeek, 80) || 'Segunda a Sábado',
        operatingHours: cleanText(body.operatingHours, 60) || '08:00 - 16:00',
        supportType: cleanText(body.supportType, 180) || 'Apoio social gratuito',
        capacityPerDay: cleanText(body.capacityPerDay, 60) || 'Aberto à comunidade',
        isOpenToday: true,
        isOpenNow: true,
        contactPhone: cleanText(body.contactPhone, 30) || '+244 923 000 000',
        instructions: cleanText(body.instructions, 240) || 'Acesso gratuito mediante atendimento local.',
      };

      await addSupportPoint(point);
      res.status(201).json({ point });
    } catch (error) {
      console.error('Create support point error:', error);
      res.status(500).json({ error: 'Erro ao registar ponto de apoio.' });
    }
  });

  app.post('/api/donations', async (req, res) => {
    try {
      const body = req.body ?? {};
      const amount = Number(body.amount);
      const donation: Donation = {
        id: `don-${crypto.randomUUID().slice(0, 8)}`,
        donorName: cleanText(body.donorName, 100) || 'Apoiador Anónimo',
        donorEmail: cleanText(body.donorEmail, 120),
        campaignId: cleanText(body.campaignId, 60) || undefined,
        campaignTitle: cleanText(body.campaignTitle, 160) || undefined,
        organizationId: cleanText(body.organizationId, 60) || undefined,
        type: body.type === 'food' ? 'food' : 'financial',
        amount: Number.isFinite(amount) && amount > 0 ? Math.min(amount, 500_000_000) : undefined,
        currency: cleanText(body.currency, 8) || 'AOA',
        foodDescription: cleanText(body.foodDescription, 240) || undefined,
        paymentMethod: body.paymentMethod || 'multicaixa_express',
        transactionReference: cleanText(body.transactionReference, 60) || `MJ-${crypto.randomInt(100000, 999999)}`,
        status: 'paid',
        createdAt: new Date().toISOString(),
      };

      await addDonation(donation);
      res.status(201).json({ donation });
    } catch (error) {
      console.error('Donation error:', error);
      res.status(500).json({ error: 'Erro ao registar doação.' });
    }
  });

  app.post('/api/surpluses', async (req, res) => {
    try {
      const body = req.body ?? {};
      const category = VALID_CATEGORIES.has(body.category)
        ? (body.category as SocialCategory)
        : 'alimentacao';
      const surplus: FoodSurplus = {
        id: `surp-${crypto.randomUUID().slice(0, 8)}`,
        category,
        companyName: cleanText(body.companyName, 120) || 'Doador Local',
        companyType: body.companyType || 'distributor',
        title: cleanText(body.title, 140) || 'Doação de bens essenciais',
        description: cleanText(body.description, 320),
        quantity: Math.max(1, Number(body.quantity) || 10),
        unit: body.unit || 'unidades',
        expiryDate: body.expiryDate || new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
        storageRequirement: body.storageRequirement || 'ambiente',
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

      await addSurplus(surplus);
      res.status(201).json({ surplus });
    } catch (error) {
      console.error('Surplus error:', error);
      res.status(500).json({ error: 'Erro ao publicar doação de bens.' });
    }
  });

  app.post('/api/surpluses/:id/reserve', async (req, res) => {
    try {
      const id = cleanText(req.params.id, 60);
      const orgName = cleanText(req.body?.orgName, 120) || 'Rede Solidária MapaJuda';
      const reserved = await reserveSurplus(id, orgName);
      if (!reserved) {
        res.status(404).json({ error: 'Doação não encontrada.' });
        return;
      }
      res.json({ surplus: reserved });
    } catch (error) {
      console.error('Reserve surplus error:', error);
      res.status(500).json({ error: 'Erro ao reservar lote.' });
    }
  });

  app.post('/api/volunteers', async (req, res) => {
    try {
      const body = req.body ?? {};
      const name = cleanText(body.name, 100);
      if (!name) {
        res.status(400).json({ error: 'Nome é obrigatório.' });
        return;
      }
      const volunteer: Volunteer = {
        id: `vol-${crypto.randomUUID().slice(0, 8)}`,
        name,
        phone: cleanText(body.phone, 30),
        email: cleanText(body.email, 120),
        province: cleanText(body.province, 80) || 'Luanda',
        municipality: cleanText(body.municipality, 80) || 'Cazenga',
        lat: clampCoord(body.lat, -8.8383, -18.5, -4.0),
        lng: clampCoord(body.lng, 13.2344, 11.0, 24.5),
        radiusKm: Math.min(100, Math.max(2, Number(body.radiusKm) || 10)),
        interests: Array.isArray(body.interests)
          ? body.interests.map((i: unknown) => cleanText(i, 80)).filter(Boolean).slice(0, 8)
          : ['Apoio comunitário'],
        availableDays: ['Sábado', 'Domingo'],
        hoursPerWeek: Math.min(40, Math.max(1, Number(body.hoursPerWeek) || 6)),
        hasVehicle: Boolean(body.hasVehicle),
        tasksCompleted: 0,
        activeStatus: true,
      };
      await addVolunteer(volunteer);
      res.status(201).json({ volunteer });
    } catch (error) {
      console.error('Volunteer error:', error);
      res.status(500).json({ error: 'Erro ao inscrever voluntário.' });
    }
  });

  app.post('/api/tasks/:id/apply', async (req, res) => {
    try {
      const id = cleanText(req.params.id, 60);
      const task = await applyToTask(id);
      if (!task) {
        res.status(404).json({ error: 'Missão não encontrada.' });
        return;
      }
      res.json({ task });
    } catch (error) {
      console.error('Task apply error:', error);
      res.status(500).json({ error: 'Erro ao candidatar-se à missão.' });
    }
  });

  // --- Super Admin Console Endpoints (Strict RBAC via requireAdmin) ---

  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    try {
      const overview = await getAdminOverview();
      res.json(overview);
    } catch (error) {
      console.error('Admin overview error:', error);
      res.status(500).json({ error: 'Erro ao carregar painel de administração.' });
    }
  });

  app.get('/api/admin/audit-logs', requireAdmin, async (_req, res) => {
    const logs = await getAuditLogs();
    res.json({ auditLogs: logs });
  });

  app.patch('/api/admin/requests/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const id = cleanText(req.params.id, 60);
    const body = req.body ?? {};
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
    if (VALID_STATUSES.has(body.status)) {
      patch.status = body.status;
    }
    if (typeof body.spamReportsCount === 'number') {
      patch.spamReportsCount = body.spamReportsCount;
    }

    const updated = await adminUpdateHelpRequest(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Registo não encontrado.' });
      return;
    }
    await addAuditLog({
      userId: req.session!.userId,
      userName: req.session!.name,
      userRole: 'admin',
      action: 'ADMIN_EDIT_REQUEST',
      entity: 'help_request',
      entityId: id,
      details: `Registo "${updated.safeDisplayName}" atualizado (estado: ${updated.status}).`,
      ip: getClientIp(req),
    });
    res.json({ request: updated });
  });

  app.delete('/api/admin/requests/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const id = cleanText(req.params.id, 60);
    const removed = await deleteHelpRequestAdmin(id);
    if (!removed) {
      res.status(404).json({ error: 'Registo não encontrado.' });
      return;
    }
    await addAuditLog({
      userId: req.session!.userId,
      userName: req.session!.name,
      userRole: 'admin',
      action: 'ADMIN_DELETE_REQUEST',
      entity: 'help_request',
      entityId: id,
      details: `Registo ${id} removido permanentemente pelo Super Admin.`,
      ip: getClientIp(req),
    });
    res.json({ ok: true });
  });

  app.delete('/api/admin/support-points/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const id = cleanText(req.params.id, 60);
    const removed = await deleteSupportPointAdmin(id);
    if (!removed) {
      res.status(404).json({ error: 'Ponto de apoio não encontrado.' });
      return;
    }
    await addAuditLog({
      userId: req.session!.userId,
      userName: req.session!.name,
      userRole: 'admin',
      action: 'ADMIN_DELETE_POINT',
      entity: 'distribution_point',
      entityId: id,
      details: `Ponto de apoio ${id} removido.`,
      ip: getClientIp(req),
    });
    res.json({ ok: true });
  });

  app.patch('/api/admin/campaigns/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const id = cleanText(req.params.id, 60);
    const status = req.body?.status;
    if (status !== 'active' && status !== 'paused' && status !== 'completed') {
      res.status(400).json({ error: 'Estado de campanha inválido.' });
      return;
    }
    const updated = await updateCampaignAdmin(id, status);
    if (!updated) {
      res.status(404).json({ error: 'Campanha não encontrada.' });
      return;
    }
    await addAuditLog({
      userId: req.session!.userId,
      userName: req.session!.name,
      userRole: 'admin',
      action: 'ADMIN_UPDATE_CAMPAIGN',
      entity: 'campaign',
      entityId: id,
      details: `Campanha "${updated.title}" alterada para ${status}.`,
      ip: getClientIp(req),
    });
    res.json({ campaign: updated });
  });

  app.delete('/api/admin/campaigns/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const id = cleanText(req.params.id, 60);
    const removed = await deleteCampaignAdmin(id);
    if (!removed) {
      res.status(404).json({ error: 'Campanha não encontrada.' });
      return;
    }
    await addAuditLog({
      userId: req.session!.userId,
      userName: req.session!.name,
      userRole: 'admin',
      action: 'ADMIN_DELETE_CAMPAIGN',
      entity: 'campaign',
      entityId: id,
      details: `Campanha ${id} eliminada.`,
      ip: getClientIp(req),
    });
    res.json({ ok: true });
  });

  app.delete('/api/admin/groups/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const id = cleanText(req.params.id, 60);
    const removed = await deleteHelpGroupAdmin(id);
    if (!removed) {
      res.status(404).json({ error: 'Grupo não encontrado.' });
      return;
    }
    await addAuditLog({
      userId: req.session!.userId,
      userName: req.session!.name,
      userRole: 'admin',
      action: 'ADMIN_DELETE_GROUP',
      entity: 'help_group',
      entityId: id,
      details: `Grupo comunitário ${id} eliminado.`,
      ip: getClientIp(req),
    });
    res.json({ ok: true });
  });

  app.patch('/api/admin/accounts/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const id = cleanText(req.params.id, 60);
    const body = req.body ?? {};
    const patch: {
      verified?: boolean;
      suspended?: boolean;
      role?: AccountRole;
      approvalStatus?: 'pending_approval' | 'approved' | 'rejected';
      entityType?: EntityCategoryType;
    } = {};
    if (typeof body.verified === 'boolean') patch.verified = body.verified;
    if (typeof body.suspended === 'boolean') patch.suspended = body.suspended;
    if (VALID_PUBLIC_ROLES.has(body.role)) patch.role = body.role;
    if (
      body.approvalStatus === 'pending_approval' ||
      body.approvalStatus === 'approved' ||
      body.approvalStatus === 'rejected'
    ) {
      patch.approvalStatus = body.approvalStatus;
    }
    if (VALID_ENTITY_TYPES.has(body.entityType)) {
      patch.entityType = body.entityType;
    }

    const updated = await updateAccountAdmin(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }
    await addAuditLog({
      userId: req.session!.userId,
      userName: req.session!.name,
      userRole: 'admin',
      action: 'ADMIN_UPDATE_ACCOUNT',
      entity: 'account',
      entityId: id,
      details: `Conta "${updated.organizationName || updated.name}" atualizada (verificada=${updated.verified}, estado=${updated.approvalStatus}, suspensa=${Boolean(updated.suspended)}).`,
      ip: getClientIp(req),
    });
    res.json({ account: updated });
  });

  app.delete('/api/admin/accounts/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const id = cleanText(req.params.id, 60);
    const removed = await deleteAccountAdmin(id);
    if (!removed) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }
    await addAuditLog({
      userId: req.session!.userId,
      userName: req.session!.name,
      userRole: 'admin',
      action: 'ADMIN_DELETE_ACCOUNT',
      entity: 'account',
      entityId: id,
      details: `Conta ${id} eliminada.`,
      ip: getClientIp(req),
    });
    res.json({ ok: true });
  });

  app.patch('/api/admin/settings', requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body ?? {};
    const current = await getSiteConfig();
    const ps = body.platformSupport;

    const updated = await updateSiteConfigAdmin({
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
            enabled: typeof ps.enabled === 'boolean' ? ps.enabled : current.platformSupport.enabled,
            headline: cleanText(ps.headline, 160) || current.platformSupport.headline,
            explanation: cleanText(ps.explanation, 500) || current.platformSupport.explanation,
            bankName: cleanText(ps.bankName, 100) || current.platformSupport.bankName,
            accountHolder: cleanText(ps.accountHolder, 120) || current.platformSupport.accountHolder,
            ibanAngola: cleanText(ps.ibanAngola, 60) || current.platformSupport.ibanAngola,
            multicaixaPhone:
              cleanText(ps.multicaixaPhone, 40) || current.platformSupport.multicaixaPhone,
            multicaixaReference:
              cleanText(ps.multicaixaReference, 60) || current.platformSupport.multicaixaReference,
            internationalDonationUrl:
              cleanOptionalUrl(ps.internationalDonationUrl) ||
              current.platformSupport.internationalDonationUrl,
            internationalLabel:
              cleanText(ps.internationalLabel, 120) || current.platformSupport.internationalLabel,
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
    });

    await addAuditLog({
      userId: req.session!.userId,
      userName: req.session!.name,
      userRole: 'admin',
      action: 'ADMIN_UPDATE_SETTINGS',
      entity: 'site_config',
      entityId: 'global',
      details: 'Definições dinâmicas, regras anti-spam e/ou dados de apoio à plataforma atualizados.',
      ip: getClientIp(req),
    });

    res.json({ siteConfig: updated });
  });

  app.post('/api/admin/transparency-reports', requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body ?? {};
    const monthLabel = cleanText(body.monthLabel, 100);
    const summary = cleanText(body.summary, 400);
    if (!monthLabel || !summary) {
      res.status(400).json({ error: 'Indique período e resumo financeiro.' });
      return;
    }
    const updated = await addTransparencyReportAdmin({
      monthLabel,
      summary,
      serverCostsAoa: Math.max(0, Number(body.serverCostsAoa) || 0),
      donationsReceivedAoa: Math.max(0, Number(body.donationsReceivedAoa) || 0),
    });
    await addAuditLog({
      userId: req.session!.userId,
      userName: req.session!.name,
      userRole: 'admin',
      action: 'PUBLISH_TRANSPARENCY_REPORT',
      entity: 'site_config',
      entityId: 'transparency',
      details: `Relatório financeiro publicado: ${monthLabel}.`,
      ip: getClientIp(req),
    });
    res.status(201).json({ siteConfig: updated });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MapaJuda server running at http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default createApp();
