import { neon } from '@neondatabase/serverless';
import type {
  HelpRequest,
  DistributionPoint,
  FoodSurplus,
  Donation,
  Volunteer,
  ImpactMetrics,
  RequestStatus,
  Campaign,
  HelpGroup,
  AccountUser,
  AccountRole,
  AccountApprovalStatus,
  EntityCategoryType,
  OrgTeamMember,
  SiteConfig,
  AuditLog,
  TransparencyReportItem,
} from '../types';
import {
  createInitialSeedData,
  type MapaJudaDatabaseState,
  type StoredAccount,
} from './seedData';
import { REGIONS_ANGOLA } from '../services/territory';
import { randomId, type RuntimeEnv } from './edgeAuth';

export interface LocalPersistenceHooks {
  load: () => Promise<Partial<MapaJudaDatabaseState> | null>;
  save: (state: MapaJudaDatabaseState) => Promise<void>;
}

let localHooks: LocalPersistenceHooks | null = null;
let cachedState: MapaJudaDatabaseState | null = null;
let neonSchemaEnsured = false;

export function registerLocalPersistence(hooks: LocalPersistenceHooks): void {
  localHooks = hooks;
}

export function getNeonUrl(env?: RuntimeEnv): string | null {
  const raw = (env?.NEON_DATABASE_URL || env?.DATABASE_URL || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:') {
      return raw;
    }
  } catch {
    return null;
  }
  return null;
}

export function isNeonConfiguredEdge(env?: RuntimeEnv): boolean {
  return Boolean(getNeonUrl(env));
}

export function sanitizeAccount(acc: StoredAccount): AccountUser {
  return {
    id: acc.id,
    name: acc.name,
    organizationName: acc.organizationName,
    entityType:
      acc.entityType ||
      (acc.role === 'cidadao'
        ? 'cidadao'
        : acc.role === 'empresa'
        ? 'empresa'
        : acc.role === 'governo'
        ? 'governo'
        : 'ong'),
    focusAreas: acc.focusAreas || [],
    physicalAddress: acc.physicalAddress,
    hasPhysicalPoint: Boolean(acc.hasPhysicalPoint),
    email: acc.email,
    phone: acc.phone,
    role: acc.role,
    province: acc.province,
    municipality: acc.municipality,
    registrationCode: acc.registrationCode,
    approvalStatus: acc.approvalStatus || (acc.verified ? 'approved' : 'pending_approval'),
    verified: acc.verified,
    suspended: Boolean(acc.suspended),
    teamMembers: Array.isArray(acc.teamMembers) ? acc.teamMembers : [],
    createdAt: acc.createdAt,
  };
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (!item || !item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

function hydrateState(parsed: Partial<MapaJudaDatabaseState>): {
  state: MapaJudaDatabaseState;
  dirty: boolean;
} {
  const freshSeed = createInitialSeedData();
  let dirty = false;

  const helpRequests = Array.isArray(parsed.helpRequests)
    ? parsed.helpRequests.filter((r) => (r.category as string) !== 'juridico')
    : [...freshSeed.helpRequests];

  const distributionPoints = Array.isArray(parsed.distributionPoints)
    ? parsed.distributionPoints.filter((p) => (p.category as string) !== 'juridico')
    : [...freshSeed.distributionPoints];

  if (!helpRequests.some((r) => r.category === 'energia')) {
    helpRequests.unshift(...freshSeed.helpRequests.filter((r) => r.category === 'energia'));
    dirty = true;
  }
  if (!helpRequests.some((r) => r.category === 'seguranca')) {
    helpRequests.unshift(...freshSeed.helpRequests.filter((r) => r.category === 'seguranca'));
    dirty = true;
  }
  if (!helpRequests.some((r) => r.status === 'fulfilled')) {
    helpRequests.push(...freshSeed.helpRequests.filter((r) => r.status === 'fulfilled'));
    dirty = true;
  }
  if (!distributionPoints.some((p) => p.category === 'seguranca')) {
    distributionPoints.unshift(
      ...freshSeed.distributionPoints.filter((p) => p.category === 'seguranca')
    );
    dirty = true;
  }

  const dedupedRequests = dedupeById(helpRequests);
  const dedupedPoints = dedupeById(distributionPoints);
  const dedupedCampaigns = dedupeById(
    Array.isArray(parsed.campaigns) ? parsed.campaigns : freshSeed.campaigns
  );
  const dedupedGroups = dedupeById(
    Array.isArray(parsed.helpGroups) ? parsed.helpGroups : freshSeed.helpGroups
  );

  const accounts = dedupeById(
    Array.isArray(parsed.accounts) ? parsed.accounts : freshSeed.accounts
  );
  for (const seedAcc of freshSeed.accounts) {
    if (!accounts.some((a) => a.id === seedAcc.id || a.email === seedAcc.email)) {
      accounts.push(seedAcc);
      dirty = true;
    }
  }

  const sc: Partial<SiteConfig> = parsed.siteConfig || {};
  const siteConfig: SiteConfig = {
    ...freshSeed.siteConfig,
    ...sc,
    platformSupport: {
      ...freshSeed.siteConfig.platformSupport,
      ...(sc.platformSupport || {}),
      transparencyReports: Array.isArray(sc.platformSupport?.transparencyReports)
        ? sc.platformSupport.transparencyReports
        : freshSeed.siteConfig.platformSupport.transparencyReports,
    },
    privacyPolicyText: sc.privacyPolicyText || freshSeed.siteConfig.privacyPolicyText,
    termsOfUseText: sc.termsOfUseText || freshSeed.siteConfig.termsOfUseText,
    legalLastUpdated: sc.legalLastUpdated || freshSeed.siteConfig.legalLastUpdated,
  };

  const state: MapaJudaDatabaseState = {
    ...freshSeed,
    ...parsed,
    helpRequests: dedupedRequests,
    distributionPoints: dedupedPoints,
    campaigns: dedupedCampaigns,
    helpGroups: dedupedGroups,
    accounts,
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : freshSeed.auditLogs,
    siteConfig,
    adminPasswordHash: parsed.adminPasswordHash ?? null,
  };

  return { state, dirty };
}

/**
 * Loads full application state from Neon PostgreSQL over HTTP (`@neondatabase/serverless`)
 * when NEON_DATABASE_URL is configured (Vercel + Cloudflare Workers/Pages compatible).
 * Falls back to local dev hooks or in-memory seed when running without Neon.
 */
async function loadState(env: RuntimeEnv): Promise<MapaJudaDatabaseState> {
  const neonUrl = getNeonUrl(env);

  if (neonUrl) {
    const sql = neon(neonUrl);
    if (!neonSchemaEnsured) {
      await sql`
        CREATE TABLE IF NOT EXISTS mapajuda_app_state (
          id TEXT PRIMARY KEY,
          state JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      neonSchemaEnsured = true;
    }

    const rows = (await sql`
      SELECT state FROM mapajuda_app_state WHERE id = 'primary' LIMIT 1
    `) as Array<{ state?: Partial<MapaJudaDatabaseState> }>;

    if (rows.length > 0 && rows[0]?.state) {
      const { state, dirty } = hydrateState(rows[0].state);
      cachedState = state;
      if (dirty) {
        await saveState(state, env);
      }
      return state;
    }

    const initial = createInitialSeedData();
    cachedState = initial;
    await saveState(initial, env);
    return initial;
  }

  if (cachedState) return cachedState;

  if (localHooks) {
    try {
      const parsed = await localHooks.load();
      if (parsed && Array.isArray(parsed.helpRequests)) {
        const { state, dirty } = hydrateState(parsed);
        cachedState = state;
        if (dirty) {
          await localHooks.save(state).catch(() => {});
        }
        return state;
      }
    } catch {
      // Fall through to seed
    }
  }

  cachedState = createInitialSeedData();
  if (localHooks) {
    await localHooks.save(cachedState).catch(() => {});
  }
  return cachedState;
}

async function saveState(state: MapaJudaDatabaseState, env: RuntimeEnv): Promise<void> {
  cachedState = state;
  const neonUrl = getNeonUrl(env);

  if (neonUrl) {
    const sql = neon(neonUrl);
    const serialized = JSON.stringify(state);
    await sql`
      INSERT INTO mapajuda_app_state (id, state, updated_at)
      VALUES ('primary', ${serialized}::jsonb, NOW())
      ON CONFLICT (id)
      DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()
    `;
    return;
  }

  if (localHooks) {
    await localHooks.save(state);
  }
}

function computeImpactMetrics(state: MapaJudaDatabaseState): ImpactMetrics {
  const fulfilled = state.helpRequests.filter((r) => r.status === 'fulfilled');
  const active = state.helpRequests.filter(
    (r) =>
      r.status === 'approved' ||
      r.status === 'in_progress' ||
      r.status === 'matched' ||
      r.status === 'pending_review'
  );
  const peopleFromFulfilled = fulfilled.reduce((acc, r) => acc + r.householdTotal, 0);
  const donationsTotal = state.donations.reduce((acc, d) => acc + (d.amount || 0), 0);
  const totalRescuedKg = state.surpluses.reduce(
    (acc, s) =>
      acc +
      (s.status === 'picked_up' || s.status === 'delivered' || s.status === 'reserved'
        ? s.quantity
        : 0),
    0
  );

  return {
    peopleHelped: 18420 + peopleFromFulfilled,
    mealsDistributed: 46800 + state.campaigns.reduce((acc, c) => acc + c.foodRaisedUnits * 8, 0),
    foodBasketsDelivered: 3920 + fulfilled.length * 4,
    foodRescuedKg: 14250 + totalRescuedKg,
    financialDonationsTotal: 19450000 + donationsTotal,
    activeVolunteers: 640 + state.volunteers.length,
    registeredOrganizations:
      state.organizations.length +
      state.accounts.filter((a) => a.role !== 'cidadao' && a.role !== 'admin' && a.verified).length,
    averageResponseHours: 3.1,
    matchSuccessRate: 93,
    activeCasesCount: active.length,
    resolvedCasesCount: fulfilled.length,
    supportPointsCount: state.distributionPoints.length,
  };
}

export async function getBootstrapPayloadEdge(env: RuntimeEnv) {
  const state = await loadState(env);
  return {
    helpRequests: state.helpRequests.filter((r) => r.status !== 'rejected'),
    organizations: state.organizations,
    distributionPoints: state.distributionPoints,
    surpluses: state.surpluses,
    campaigns: state.campaigns,
    donations: state.donations,
    helpGroups: state.helpGroups,
    volunteers: state.volunteers,
    volunteerTasks: state.volunteerTasks,
    siteConfig: state.siteConfig,
    metrics: computeImpactMetrics(state),
    storageEngine: isNeonConfiguredEdge(env) ? 'neon-http-serverless' : 'local-persistent',
  };
}

export async function getAdminOverviewEdge(env: RuntimeEnv) {
  const state = await loadState(env);
  return {
    helpRequests: state.helpRequests,
    distributionPoints: state.distributionPoints,
    campaigns: state.campaigns,
    helpGroups: state.helpGroups,
    donations: state.donations,
    accounts: state.accounts.map(sanitizeAccount),
    siteConfig: state.siteConfig,
    auditLogs: state.auditLogs,
    metrics: computeImpactMetrics(state),
  };
}

export async function addAuditLogEdge(
  entry: Omit<AuditLog, 'id' | 'timestamp'>,
  env: RuntimeEnv
): Promise<AuditLog> {
  const state = await loadState(env);
  const log: AuditLog = {
    id: randomId('log'),
    timestamp: new Date().toISOString(),
    ...entry,
  };
  state.auditLogs.unshift(log);
  if (state.auditLogs.length > 250) {
    state.auditLogs = state.auditLogs.slice(0, 250);
  }
  await saveState(state, env);
  return log;
}

export async function getAuditLogsEdge(env: RuntimeEnv): Promise<AuditLog[]> {
  const state = await loadState(env);
  return state.auditLogs;
}

export async function getAdminPasswordHashEdge(env: RuntimeEnv): Promise<string | null> {
  const state = await loadState(env);
  return state.adminPasswordHash;
}

export async function setAdminPasswordHashEdge(hash: string, env: RuntimeEnv): Promise<void> {
  const state = await loadState(env);
  state.adminPasswordHash = hash;
  await saveState(state, env);
}

export async function getSiteConfigEdge(env: RuntimeEnv): Promise<SiteConfig> {
  const state = await loadState(env);
  return state.siteConfig;
}

export async function updateSiteConfigAdminEdge(
  patch: Partial<SiteConfig>,
  env: RuntimeEnv
): Promise<SiteConfig> {
  const state = await loadState(env);
  state.siteConfig = {
    ...state.siteConfig,
    ...patch,
    platformSupport: patch.platformSupport
      ? { ...state.siteConfig.platformSupport, ...patch.platformSupport }
      : state.siteConfig.platformSupport,
  };
  await saveState(state, env);
  return state.siteConfig;
}

export async function addTransparencyReportAdminEdge(
  report: Omit<TransparencyReportItem, 'id' | 'publishedAt'>,
  env: RuntimeEnv
): Promise<SiteConfig> {
  const state = await loadState(env);
  const item: TransparencyReportItem = {
    id: randomId('rep'),
    publishedAt: new Date().toISOString(),
    ...report,
  };
  state.siteConfig.platformSupport.transparencyReports.unshift(item);
  await saveState(state, env);
  return state.siteConfig;
}

export async function addHelpRequestEdge(
  request: HelpRequest,
  env: RuntimeEnv
): Promise<HelpRequest> {
  const state = await loadState(env);
  state.helpRequests.unshift(request);
  await saveState(state, env);
  return request;
}

export async function updateHelpRequestStatusEdge(
  id: string,
  status: RequestStatus,
  env: RuntimeEnv,
  matchedOrgName?: string
): Promise<HelpRequest | null> {
  const state = await loadState(env);
  const target = state.helpRequests.find((r) => r.id === id);
  if (!target) return null;
  target.status = status;
  if (matchedOrgName) target.matchedOrgName = matchedOrgName;
  if (status === 'fulfilled') {
    target.resolvedAt = new Date().toISOString();
    if (matchedOrgName && !target.resolvedBy) target.resolvedBy = matchedOrgName;
  }
  target.updatedAt = new Date().toISOString();
  await saveState(state, env);
  return target;
}

export async function confirmAnonymousResolutionEdge(
  id: string,
  trackingCode: string,
  env: RuntimeEnv
): Promise<{ ok: boolean; request?: HelpRequest; error?: string }> {
  const state = await loadState(env);
  const target = state.helpRequests.find((r) => r.id === id);
  if (!target) return { ok: false, error: 'Pedido não encontrado.' };
  if (!target.trackingCode) {
    return { ok: false, error: 'Este registo não possui PIN local de confirmação.' };
  }
  if (target.trackingCode.trim().toUpperCase() !== trackingCode.trim().toUpperCase()) {
    return { ok: false, error: 'PIN incorreto. Verifique o código gerado na criação.' };
  }
  target.status = 'fulfilled';
  target.resolvedAt = new Date().toISOString();
  target.resolvedBy = target.resolvedBy || target.matchedOrgName || 'Confirmado pelo Cidadão (PIN)';
  target.resolutionSummary =
    target.resolutionSummary || 'Ajuda recebida e confirmada anonimamente pelo cidadão.';
  target.updatedAt = new Date().toISOString();
  await saveState(state, env);
  return { ok: true, request: target };
}

export async function reportHelpRequestSpamEdge(
  id: string,
  env: RuntimeEnv
): Promise<HelpRequest | null> {
  const state = await loadState(env);
  const target = state.helpRequests.find((r) => r.id === id);
  if (!target) return null;
  target.spamReportsCount = (target.spamReportsCount || 0) + 1;
  target.updatedAt = new Date().toISOString();
  await saveState(state, env);
  return target;
}

export async function batchAssumeHelpRequestsEdge(
  ids: string[],
  orgId: string,
  orgName: string,
  env: RuntimeEnv
): Promise<HelpRequest[]> {
  const state = await loadState(env);
  const updated: HelpRequest[] = [];
  const now = new Date().toISOString();
  for (const id of ids) {
    const target = state.helpRequests.find((r) => r.id === id);
    if (!target || target.status === 'fulfilled' || target.status === 'rejected') continue;
    target.status = 'in_progress';
    target.matchedOrgId = orgId;
    target.matchedOrgName = orgName;
    target.updatedAt = now;
    updated.push(target);
  }
  if (updated.length > 0) {
    await saveState(state, env);
  }
  return updated;
}

export async function resolveHelpRequestWithReportEdge(
  id: string,
  orgId: string,
  orgName: string,
  resolutionSummary: string,
  env: RuntimeEnv,
  resolutionPhotoUrl?: string
): Promise<HelpRequest | null> {
  const state = await loadState(env);
  const target = state.helpRequests.find((r) => r.id === id);
  if (!target) return null;
  const now = new Date().toISOString();
  target.status = 'fulfilled';
  target.matchedOrgId = target.matchedOrgId || orgId;
  target.matchedOrgName = target.matchedOrgName || orgName;
  target.resolvedBy = orgName;
  target.resolvedAt = now;
  target.resolutionSummary = resolutionSummary;
  if (resolutionPhotoUrl) target.resolutionPhotoUrl = resolutionPhotoUrl;
  target.updatedAt = now;
  await saveState(state, env);
  return target;
}

export async function adminUpdateHelpRequestEdge(
  id: string,
  patch: {
    safeDisplayName?: string;
    notes?: string;
    status?: RequestStatus;
    spamReportsCount?: number;
  },
  env: RuntimeEnv
): Promise<HelpRequest | null> {
  const state = await loadState(env);
  const target = state.helpRequests.find((r) => r.id === id);
  if (!target) return null;
  if (typeof patch.safeDisplayName === 'string' && patch.safeDisplayName.trim()) {
    target.safeDisplayName = patch.safeDisplayName.trim();
  }
  if (typeof patch.notes === 'string') {
    target.notes = patch.notes.trim();
  }
  if (patch.status) {
    target.status = patch.status;
    if (patch.status === 'fulfilled' && !target.resolvedAt) {
      target.resolvedAt = new Date().toISOString();
    }
  }
  if (typeof patch.spamReportsCount === 'number' && patch.spamReportsCount >= 0) {
    target.spamReportsCount = patch.spamReportsCount;
  }
  target.updatedAt = new Date().toISOString();
  await saveState(state, env);
  return target;
}

export async function deleteHelpRequestAdminEdge(id: string, env: RuntimeEnv): Promise<boolean> {
  const state = await loadState(env);
  const before = state.helpRequests.length;
  state.helpRequests = state.helpRequests.filter((r) => r.id !== id);
  if (state.helpRequests.length === before) return false;
  await saveState(state, env);
  return true;
}

export async function addSupportPointEdge(
  point: DistributionPoint,
  env: RuntimeEnv
): Promise<DistributionPoint> {
  const state = await loadState(env);
  state.distributionPoints.unshift(point);
  await saveState(state, env);
  return point;
}

export async function deleteSupportPointAdminEdge(id: string, env: RuntimeEnv): Promise<boolean> {
  const state = await loadState(env);
  const before = state.distributionPoints.length;
  state.distributionPoints = state.distributionPoints.filter((p) => p.id !== id);
  if (state.distributionPoints.length === before) return false;
  await saveState(state, env);
  return true;
}

export async function addDonationEdge(donation: Donation, env: RuntimeEnv): Promise<Donation> {
  const state = await loadState(env);
  state.donations.unshift(donation);
  if (donation.campaignId && donation.amount) {
    const campaign = state.campaigns.find((c) => c.id === donation.campaignId);
    if (campaign) {
      campaign.financialRaised += donation.amount;
    }
  }
  await saveState(state, env);
  return donation;
}

export async function addSurplusEdge(surplus: FoodSurplus, env: RuntimeEnv): Promise<FoodSurplus> {
  const state = await loadState(env);
  state.surpluses.unshift(surplus);
  await saveState(state, env);
  return surplus;
}

export async function reserveSurplusEdge(
  id: string,
  reservedByOrgName: string,
  env: RuntimeEnv
): Promise<FoodSurplus | null> {
  const state = await loadState(env);
  const target = state.surpluses.find((s) => s.id === id);
  if (!target) return null;
  target.status = 'reserved';
  target.reservedByOrgName = reservedByOrgName;
  await saveState(state, env);
  return target;
}

export async function addVolunteerEdge(volunteer: Volunteer, env: RuntimeEnv): Promise<Volunteer> {
  const state = await loadState(env);
  state.volunteers.unshift(volunteer);
  await saveState(state, env);
  return volunteer;
}

export async function applyToVolunteerTaskEdge(taskId: string, env: RuntimeEnv) {
  const state = await loadState(env);
  const task = state.volunteerTasks.find((t) => t.id === taskId);
  if (!task) return null;
  task.volunteersAssigned = Math.min(task.volunteersNeeded, task.volunteersAssigned + 1);
  await saveState(state, env);
  return task;
}

export async function addCampaignEdge(campaign: Campaign, env: RuntimeEnv): Promise<Campaign> {
  const state = await loadState(env);
  state.campaigns.unshift(campaign);
  await saveState(state, env);
  return campaign;
}

export async function updateCampaignAdminEdge(
  id: string,
  status: Campaign['status'],
  env: RuntimeEnv
): Promise<Campaign | null> {
  const state = await loadState(env);
  const camp = state.campaigns.find((c) => c.id === id);
  if (!camp) return null;
  camp.status = status;
  await saveState(state, env);
  return camp;
}

export async function deleteCampaignAdminEdge(id: string, env: RuntimeEnv): Promise<boolean> {
  const state = await loadState(env);
  const before = state.campaigns.length;
  state.campaigns = state.campaigns.filter((c) => c.id !== id);
  if (state.campaigns.length === before) return false;
  await saveState(state, env);
  return true;
}

export async function addHelpGroupEdge(group: HelpGroup, env: RuntimeEnv): Promise<HelpGroup> {
  const state = await loadState(env);
  state.helpGroups.unshift(group);
  await saveState(state, env);
  return group;
}

export async function joinHelpGroupEdge(id: string, env: RuntimeEnv): Promise<HelpGroup | null> {
  const state = await loadState(env);
  const grp = state.helpGroups.find((g) => g.id === id);
  if (!grp) return null;
  grp.membersCount += 1;
  await saveState(state, env);
  return grp;
}

export async function deleteHelpGroupAdminEdge(id: string, env: RuntimeEnv): Promise<boolean> {
  const state = await loadState(env);
  const before = state.helpGroups.length;
  state.helpGroups = state.helpGroups.filter((g) => g.id !== id);
  if (state.helpGroups.length === before) return false;
  await saveState(state, env);
  return true;
}

export async function findAccountByEmailEdge(
  email: string,
  env: RuntimeEnv
): Promise<StoredAccount | null> {
  const state = await loadState(env);
  const lower = email.trim().toLowerCase();
  return state.accounts.find((a) => a.email.toLowerCase() === lower) ?? null;
}

export async function findAccountByIdEdge(
  id: string,
  env: RuntimeEnv
): Promise<StoredAccount | null> {
  const state = await loadState(env);
  return state.accounts.find((a) => a.id === id) ?? null;
}

export async function registerAccountEdge(
  account: StoredAccount,
  env: RuntimeEnv
): Promise<AccountUser> {
  const state = await loadState(env);
  state.accounts.unshift(account);
  await saveState(state, env);
  return sanitizeAccount(account);
}

export async function updateAccountAdminEdge(
  id: string,
  patch: {
    verified?: boolean;
    suspended?: boolean;
    role?: AccountRole;
    approvalStatus?: AccountApprovalStatus;
    entityType?: EntityCategoryType;
  },
  env: RuntimeEnv
): Promise<AccountUser | null> {
  const state = await loadState(env);
  const acc = state.accounts.find((a) => a.id === id);
  if (!acc) return null;
  if (typeof patch.verified === 'boolean') acc.verified = patch.verified;
  if (typeof patch.suspended === 'boolean') acc.suspended = patch.suspended;
  if (patch.role && patch.role !== 'admin') acc.role = patch.role;
  if (patch.entityType) acc.entityType = patch.entityType;
  if (patch.approvalStatus) {
    acc.approvalStatus = patch.approvalStatus;
    if (patch.approvalStatus === 'approved') acc.verified = true;
    if (patch.approvalStatus === 'rejected') acc.verified = false;
  }

  // Automatic Blue fixed map marker when verified and physical point is provided
  const pointId = `pt-org-${acc.id}`;
  if (acc.verified && acc.hasPhysicalPoint && !acc.suspended) {
    const exists = state.distributionPoints.some((p) => p.id === pointId);
    if (!exists) {
      const region =
        REGIONS_ANGOLA.find((r) => r.name.toLowerCase() === acc.province.toLowerCase()) ||
        REGIONS_ANGOLA[0];
      state.distributionPoints.unshift({
        id: pointId,
        category: acc.focusAreas?.[0] || 'alimentacao',
        organizationId: acc.id,
        organizationName: acc.organizationName || acc.name,
        verifiedEntity: true,
        name: `Ponto Oficial — ${acc.organizationName || acc.name}`,
        supportType: 'Entidade Verificada · Atendimento e recolha de donativos',
        province: acc.province,
        municipality: acc.municipality,
        addressApprox: acc.physicalAddress || `${acc.municipality}, ${acc.province}`,
        lat: region.centerLat,
        lng: region.centerLng,
        daysOfWeek: 'Segunda a Sábado',
        operatingHours: '08h30 – 16h30',
        capacityPerDay: '150 atendimentos / dia',
        isOpenToday: true,
        isOpenNow: true,
        contactPhone: acc.phone,
        instructions: 'Entidade verificada no MapaJuda Angola. Atendimento presencial gratuito.',
      });
    }
  } else if (acc.suspended || acc.approvalStatus === 'rejected') {
    state.distributionPoints = state.distributionPoints.filter((p) => p.id !== pointId);
  }

  await saveState(state, env);
  return sanitizeAccount(acc);
}

export async function addTeamMemberToAccountEdge(
  accountId: string,
  member: Omit<OrgTeamMember, 'id' | 'addedAt'>,
  env: RuntimeEnv
): Promise<AccountUser | null> {
  const state = await loadState(env);
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) return null;
  if (!Array.isArray(acc.teamMembers)) acc.teamMembers = [];
  acc.teamMembers.push({
    id: randomId('tm'),
    name: member.name,
    email: member.email,
    roleTitle: member.roleTitle,
    addedAt: new Date().toISOString(),
  });
  await saveState(state, env);
  return sanitizeAccount(acc);
}

export async function removeTeamMemberFromAccountEdge(
  accountId: string,
  memberId: string,
  env: RuntimeEnv
): Promise<AccountUser | null> {
  const state = await loadState(env);
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) return null;
  acc.teamMembers = (acc.teamMembers || []).filter((m) => m.id !== memberId);
  await saveState(state, env);
  return sanitizeAccount(acc);
}

export async function deleteAccountAdminEdge(id: string, env: RuntimeEnv): Promise<boolean> {
  const state = await loadState(env);
  const before = state.accounts.length;
  state.accounts = state.accounts.filter((a) => a.id !== id);
  if (state.accounts.length === before) return false;
  await saveState(state, env);
  return true;
}
