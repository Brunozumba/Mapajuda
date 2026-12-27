import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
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
} from './seedData.ts';
import { REGIONS_ANGOLA } from '../services/territory.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.resolve(DATA_DIR, 'mapajuda-db.json');

function assertConfinedPath(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path boundary');
  }
  return resolved;
}

export function sanitizeAccount(acc: StoredAccount): AccountUser {
  return {
    id: acc.id,
    name: acc.name,
    organizationName: acc.organizationName,
    entityType: acc.entityType || (acc.role === 'cidadao' ? 'cidadao' : acc.role === 'empresa' ? 'empresa' : acc.role === 'governo' ? 'governo' : 'ong'),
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

/**
 * Optional Neon PostgreSQL Serverless HTTP query helper.
 * Uses Neon's official SQL-over-HTTP API when NEON_DATABASE_URL is configured
 * so the backend works seamlessly on Vercel, Cloudflare Workers, and Node.js.
 */
export function isNeonConfigured(): boolean {
  const raw = process.env.NEON_DATABASE_URL?.trim();
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return (
      (parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:') &&
      parsed.hostname.endsWith('.neon.tech')
    );
  } catch {
    return false;
  }
}

export async function runNeonQuery(query: string, params: unknown[] = []): Promise<unknown[]> {
  const connectionString = process.env.NEON_DATABASE_URL?.trim();
  if (!connectionString || !isNeonConfigured()) {
    throw new Error('NEON_DATABASE_URL is not configured with a valid Neon endpoint.');
  }

  const parsed = new URL(connectionString);
  const endpoint = `https://${parsed.hostname}/sql`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Neon-Connection-String': connectionString,
    },
    body: JSON.stringify({ query, params }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => 'Unknown error');
    throw new Error(`Neon SQL HTTP error (${response.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as { rows?: unknown[] };
  return data.rows ?? [];
}

let cachedState: MapaJudaDatabaseState | null = null;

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

async function ensureLocalState(): Promise<MapaJudaDatabaseState> {
  if (cachedState) return cachedState;

  const safePath = assertConfinedPath(STORE_FILE);
  try {
    const content = await fs.readFile(safePath, 'utf-8');
    const parsed = JSON.parse(content) as Partial<MapaJudaDatabaseState>;
    if (Array.isArray(parsed.helpRequests) && Array.isArray(parsed.distributionPoints)) {
      const freshSeed = createInitialSeedData();
      let dirty = false;

      // Remove deprecated BI / juridico records if present from earlier seed
      const reqBefore = parsed.helpRequests.length;
      parsed.helpRequests = parsed.helpRequests.filter(
        (r) => (r.category as string) !== 'juridico'
      );
      if (parsed.helpRequests.length !== reqBefore) dirty = true;

      const ptBefore = parsed.distributionPoints.length;
      parsed.distributionPoints = parsed.distributionPoints.filter(
        (p) => (p.category as string) !== 'juridico'
      );
      if (parsed.distributionPoints.length !== ptBefore) dirty = true;

      if (Array.isArray(parsed.organizations)) {
        parsed.organizations = parsed.organizations.map((o) =>
          o.id === 'org-ao-5' ? freshSeed.organizations.find((f) => f.id === 'org-ao-5') || o : o
        );
      }

      if (!parsed.helpRequests.some((r) => r.category === 'energia')) {
        parsed.helpRequests.unshift(
          ...freshSeed.helpRequests.filter((r) => r.category === 'energia')
        );
        dirty = true;
      }
      if (!parsed.helpRequests.some((r) => r.category === 'seguranca')) {
        parsed.helpRequests.unshift(
          ...freshSeed.helpRequests.filter((r) => r.category === 'seguranca')
        );
        dirty = true;
      }
      if (!parsed.helpRequests.some((r) => r.status === 'fulfilled')) {
        const fulfilledSeed = freshSeed.helpRequests.filter((r) => r.status === 'fulfilled');
        parsed.helpRequests.push(...fulfilledSeed);
        dirty = true;
      }
      if (!parsed.distributionPoints.some((p) => p.category === 'seguranca')) {
        parsed.distributionPoints.unshift(
          ...freshSeed.distributionPoints.filter((p) => p.category === 'seguranca')
        );
        dirty = true;
      }

      // Deduplicate by id across all collections so React keys are always unique
      const dedupedRequests = dedupeById(parsed.helpRequests);
      if (dedupedRequests.length !== parsed.helpRequests.length) {
        parsed.helpRequests = dedupedRequests;
        dirty = true;
      }
      const dedupedPoints = dedupeById(parsed.distributionPoints);
      if (dedupedPoints.length !== parsed.distributionPoints.length) {
        parsed.distributionPoints = dedupedPoints;
        dirty = true;
      }
      if (Array.isArray(parsed.campaigns)) {
        const dedupedCampaigns = dedupeById(parsed.campaigns);
        if (dedupedCampaigns.length !== parsed.campaigns.length) {
          parsed.campaigns = dedupedCampaigns;
          dirty = true;
        }
      }

      if (!Array.isArray(parsed.helpGroups)) {
        parsed.helpGroups = freshSeed.helpGroups;
        dirty = true;
      } else {
        const dedupedGroups = dedupeById(parsed.helpGroups);
        if (dedupedGroups.length !== parsed.helpGroups.length) {
          parsed.helpGroups = dedupedGroups;
          dirty = true;
        }
      }

      if (!Array.isArray(parsed.accounts)) {
        parsed.accounts = freshSeed.accounts;
        dirty = true;
      } else {
        const dedupedAccounts = dedupeById(parsed.accounts);
        if (dedupedAccounts.length !== parsed.accounts.length) {
          parsed.accounts = dedupedAccounts;
          dirty = true;
        }
        // Ensure pending sample account exists for admin review demo if accounts list is small
        for (const seedAcc of freshSeed.accounts) {
          if (!parsed.accounts.some((a) => a.id === seedAcc.id || a.email === seedAcc.email)) {
            parsed.accounts.push(seedAcc);
            dirty = true;
          }
        }
      }

      if (!Array.isArray(parsed.auditLogs)) {
        parsed.auditLogs = freshSeed.auditLogs;
        dirty = true;
      }

      if (!parsed.siteConfig) {
        parsed.siteConfig = freshSeed.siteConfig;
        dirty = true;
      } else {
        const sc = parsed.siteConfig as Partial<SiteConfig>;
        if (!sc.platformSupport) {
          parsed.siteConfig = {
            ...freshSeed.siteConfig,
            ...sc,
            platformSupport: freshSeed.siteConfig.platformSupport,
          };
          dirty = true;
        } else {
          if (typeof sc.enableSafetyAlerts !== 'boolean') {
            sc.enableSafetyAlerts = true;
            dirty = true;
          }
          if (typeof sc.maxReportsPerHour !== 'number') {
            sc.maxReportsPerHour = 25;
            dirty = true;
          }
          if (!sc.privacyPolicyText) {
            sc.privacyPolicyText = freshSeed.siteConfig.privacyPolicyText;
            dirty = true;
          }
          if (!sc.termsOfUseText) {
            sc.termsOfUseText = freshSeed.siteConfig.termsOfUseText;
            dirty = true;
          }
          if (!sc.legalLastUpdated) {
            sc.legalLastUpdated = freshSeed.siteConfig.legalLastUpdated;
            dirty = true;
          }
        }
      }

      if (parsed.adminPasswordHash === undefined) {
        parsed.adminPasswordHash = null;
        dirty = true;
      }

      cachedState = {
        ...freshSeed,
        ...parsed,
      } as MapaJudaDatabaseState;

      if (dirty) {
        await saveLocalState(cachedState);
      }
      return cachedState;
    }
  } catch {
    // Initialize fresh seed file on first run
  }

  cachedState = createInitialSeedData();
  await saveLocalState(cachedState);
  return cachedState;
}

async function saveLocalState(state: MapaJudaDatabaseState): Promise<void> {
  cachedState = state;
  const safePath = assertConfinedPath(STORE_FILE);
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(safePath, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Could not persist local JSON snapshot (running in memory):', (err as Error).message);
  }
}

export async function getSiteConfig(): Promise<SiteConfig> {
  const state = await ensureLocalState();
  return state.siteConfig;
}

export async function getBootstrapData() {
  const state = await ensureLocalState();
  const metrics = computeImpactMetrics(state);
  return {
    helpRequests: state.helpRequests,
    organizations: state.organizations,
    distributionPoints: state.distributionPoints,
    surpluses: state.surpluses,
    campaigns: state.campaigns,
    donations: state.donations,
    volunteers: state.volunteers,
    volunteerTasks: state.volunteerTasks,
    helpGroups: state.helpGroups,
    siteConfig: state.siteConfig,
    metrics,
    storageEngine: isNeonConfigured() ? 'neon_postgres' : 'local_persistent_api',
  };
}

export function computeImpactMetrics(state: MapaJudaDatabaseState): ImpactMetrics {
  const activeCasesCount = state.helpRequests.filter(
    (r) =>
      r.status === 'approved' ||
      r.status === 'pending_review' ||
      r.status === 'matched' ||
      r.status === 'in_progress'
  ).length;
  const resolvedCasesCount =
    184 + state.helpRequests.filter((r) => r.status === 'fulfilled').length;
  const totalDonations =
    state.campaigns.reduce((sum, c) => sum + (c.financialRaised || 0), 0) +
    state.donations.reduce((sum, d) => sum + (d.amount || 0), 0);

  return {
    peopleHelped:
      state.organizations.reduce((sum, o) => sum + (o.peopleHelpedCount || 0), 0) +
      state.helpRequests.reduce((sum, r) => sum + (r.householdTotal || 0), 0),
    mealsDistributed: state.organizations.reduce(
      (sum, o) => sum + (o.mealsDistributedCount || 0),
      0
    ),
    foodBasketsDelivered:
      1280 + state.campaigns.reduce((sum, c) => sum + (c.foodRaisedUnits || 0), 0),
    foodRescuedKg: 4820,
    financialDonationsTotal: totalDonations,
    activeVolunteers: 312 + state.volunteers.length,
    registeredOrganizations:
      state.organizations.length +
      state.accounts.filter((a) => a.role !== 'cidadao' && a.role !== 'admin').length,
    averageResponseHours: 3.4,
    matchSuccessRate: 92,
    activeCasesCount,
    resolvedCasesCount,
    supportPointsCount: state.distributionPoints.length,
  };
}

// --- Audit Logging ---

export async function addAuditLog(entry: Omit<AuditLog, 'id' | 'timestamp'>): Promise<AuditLog> {
  const state = await ensureLocalState();
  const log: AuditLog = {
    id: `log-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  state.auditLogs.unshift(log);
  if (state.auditLogs.length > 250) {
    state.auditLogs = state.auditLogs.slice(0, 250);
  }
  await saveLocalState(state);
  return log;
}

export async function getAuditLogs(): Promise<AuditLog[]> {
  const state = await ensureLocalState();
  return state.auditLogs;
}

// --- Auth & Admin Security Helpers ---

export async function getAdminAuthConfig() {
  const state = await ensureLocalState();
  const envAdminActive = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const storedHash = state.adminPasswordHash;
  return {
    envAdminActive,
    storedHash,
    adminConfigured: envAdminActive || Boolean(storedHash),
  };
}

export async function setInitialAdminPasswordHash(passwordHash: string): Promise<boolean> {
  const state = await ensureLocalState();
  if (process.env.ADMIN_PASSCODE?.trim() || state.adminPasswordHash) {
    return false;
  }
  state.adminPasswordHash = passwordHash;
  await saveLocalState(state);
  return true;
}

export async function findAccountByEmail(email: string): Promise<StoredAccount | null> {
  const state = await ensureLocalState();
  const normalized = email.trim().toLowerCase();
  return state.accounts.find((a) => a.email.toLowerCase() === normalized) || null;
}

export async function findAccountById(id: string): Promise<StoredAccount | null> {
  const state = await ensureLocalState();
  return state.accounts.find((a) => a.id === id) || null;
}

export async function createAccount(account: StoredAccount): Promise<AccountUser> {
  const state = await ensureLocalState();
  state.accounts.unshift(account);
  await saveLocalState(state);
  return sanitizeAccount(account);
}

// --- Organization Team Management ---

export async function addTeamMemberToAccount(
  accountId: string,
  member: Omit<OrgTeamMember, 'id' | 'addedAt'>
): Promise<AccountUser | null> {
  const state = await ensureLocalState();
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) return null;
  if (!Array.isArray(acc.teamMembers)) acc.teamMembers = [];
  acc.teamMembers.push({
    id: `tm-${crypto.randomUUID().slice(0, 8)}`,
    name: member.name,
    email: member.email,
    roleTitle: member.roleTitle,
    addedAt: new Date().toISOString(),
  });
  await saveLocalState(state);
  return sanitizeAccount(acc);
}

export async function removeTeamMemberFromAccount(
  accountId: string,
  memberId: string
): Promise<AccountUser | null> {
  const state = await ensureLocalState();
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc || !Array.isArray(acc.teamMembers)) return null;
  acc.teamMembers = acc.teamMembers.filter((m) => m.id !== memberId);
  await saveLocalState(state);
  return sanitizeAccount(acc);
}

// --- Domain Mutations ---

export async function addHelpRequest(item: HelpRequest): Promise<HelpRequest> {
  const state = await ensureLocalState();
  state.helpRequests.unshift(item);
  await saveLocalState(state);

  if (isNeonConfigured()) {
    try {
      await runNeonQuery(
        `INSERT INTO help_requests (
          id, category, beneficiary_type, safe_display_name, household_total,
          children_count, elderly_count, urgency, needs_categories, notes,
          province_name, municipality_name, neighborhood_name,
          public_lat, public_lng, status, contact_phone_masked, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          item.id,
          item.category,
          item.beneficiaryType,
          item.safeDisplayName,
          item.householdTotal,
          item.childrenCount,
          item.elderlyCount,
          item.urgency,
          item.needs,
          item.notes || '',
          item.province,
          item.municipality,
          item.neighborhood,
          item.lat,
          item.lng,
          item.status,
          item.contactPhoneProtected,
          item.createdAt,
        ]
      );
    } catch (err) {
      console.error('Neon sync warning (help_requests):', (err as Error).message);
    }
  }

  return item;
}

export async function updateHelpRequestStatus(
  id: string,
  status: RequestStatus,
  matchedOrgName?: string,
  matchedOrgId?: string
): Promise<HelpRequest | null> {
  const state = await ensureLocalState();
  const target = state.helpRequests.find((r) => r.id === id);
  if (!target) return null;

  target.status = status;
  if (matchedOrgName) {
    target.matchedOrgName = matchedOrgName;
  }
  if (matchedOrgId) {
    target.matchedOrgId = matchedOrgId;
  }
  if (status === 'fulfilled' && !target.resolvedAt) {
    target.resolvedAt = new Date().toISOString();
    if (matchedOrgName && !target.resolvedBy) {
      target.resolvedBy = matchedOrgName;
    }
  }
  target.updatedAt = new Date().toISOString();
  await saveLocalState(state);

  if (isNeonConfigured()) {
    try {
      await runNeonQuery(
        `UPDATE help_requests SET status = $1, updated_at = $2 WHERE id = $3`,
        [status, target.updatedAt, id]
      );
    } catch (err) {
      console.error('Neon sync warning (update status):', (err as Error).message);
    }
  }

  return target;
}

export async function batchAssumeHelpRequests(
  ids: string[],
  orgId: string,
  orgName: string
): Promise<HelpRequest[]> {
  const state = await ensureLocalState();
  const idSet = new Set(ids);
  const now = new Date().toISOString();
  const updated: HelpRequest[] = [];

  for (const req of state.helpRequests) {
    if (idSet.has(req.id) && req.status !== 'fulfilled' && req.status !== 'rejected') {
      req.status = 'in_progress';
      req.matchedOrgId = orgId;
      req.matchedOrgName = orgName;
      req.updatedAt = now;
      updated.push(req);
    }
  }

  if (updated.length > 0) {
    await saveLocalState(state);
  }
  return updated;
}

export async function resolveHelpRequestWithReport(
  id: string,
  payload: {
    resolvedBy: string;
    resolvedByOrgId?: string;
    resolutionSummary: string;
    resolutionPhotoUrl?: string;
  }
): Promise<HelpRequest | null> {
  const state = await ensureLocalState();
  const target = state.helpRequests.find((r) => r.id === id);
  if (!target) return null;

  const now = new Date().toISOString();
  target.status = 'fulfilled';
  target.matchedOrgName = payload.resolvedBy;
  if (payload.resolvedByOrgId) target.matchedOrgId = payload.resolvedByOrgId;
  target.resolvedBy = payload.resolvedBy;
  target.resolutionSummary = payload.resolutionSummary;
  if (payload.resolutionPhotoUrl) {
    target.resolutionPhotoUrl = payload.resolutionPhotoUrl;
  }
  target.resolvedAt = now;
  target.updatedAt = now;
  await saveLocalState(state);
  return target;
}

export async function confirmAnonymousResolution(
  id: string,
  trackingCode: string
): Promise<HelpRequest | null> {
  const state = await ensureLocalState();
  const target = state.helpRequests.find((r) => r.id === id);
  if (!target || !target.trackingCode) return null;
  if (target.trackingCode.trim().toUpperCase() !== trackingCode.trim().toUpperCase()) {
    return null;
  }
  const now = new Date().toISOString();
  target.status = 'fulfilled';
  target.resolvedBy = 'Confirmado pelo Cidadão (PIN local)';
  target.resolutionSummary = target.resolutionSummary || 'Ajuda confirmada pelo cidadão através do código de sessão.';
  target.resolvedAt = now;
  target.updatedAt = now;
  await saveLocalState(state);
  return target;
}

export async function reportHelpRequestSpam(id: string): Promise<HelpRequest | null> {
  const state = await ensureLocalState();
  const target = state.helpRequests.find((r) => r.id === id);
  if (!target) return null;
  target.spamReportsCount = (target.spamReportsCount || 0) + 1;
  target.updatedAt = new Date().toISOString();
  await saveLocalState(state);
  return target;
}

export async function adminUpdateHelpRequest(
  id: string,
  patch: {
    safeDisplayName?: string;
    notes?: string;
    status?: RequestStatus;
    spamReportsCount?: number;
  }
): Promise<HelpRequest | null> {
  const state = await ensureLocalState();
  const target = state.helpRequests.find((r) => r.id === id);
  if (!target) return null;
  if (patch.safeDisplayName !== undefined) target.safeDisplayName = patch.safeDisplayName;
  if (patch.notes !== undefined) target.notes = patch.notes;
  if (patch.status !== undefined) {
    target.status = patch.status;
    if (patch.status === 'fulfilled' && !target.resolvedAt) {
      target.resolvedAt = new Date().toISOString();
      target.resolvedBy = target.resolvedBy || 'Encerrado pela Administração';
    }
  }
  if (typeof patch.spamReportsCount === 'number') {
    target.spamReportsCount = Math.max(0, patch.spamReportsCount);
  }
  target.updatedAt = new Date().toISOString();
  await saveLocalState(state);
  return target;
}

export async function addSupportPoint(point: DistributionPoint): Promise<DistributionPoint> {
  const state = await ensureLocalState();
  state.distributionPoints.unshift(point);
  await saveLocalState(state);
  return point;
}

export async function addDonation(donation: Donation): Promise<Donation> {
  const state = await ensureLocalState();
  state.donations.unshift(donation);
  if (donation.campaignId && donation.amount) {
    const campaign = state.campaigns.find((c) => c.id === donation.campaignId);
    if (campaign) {
      campaign.financialRaised += donation.amount;
      campaign.foodRaisedUnits += Math.max(1, Math.floor(donation.amount / 10000));
    }
  }
  await saveLocalState(state);
  return donation;
}

export async function addSurplus(surplus: FoodSurplus): Promise<FoodSurplus> {
  const state = await ensureLocalState();
  state.surpluses.unshift(surplus);
  await saveLocalState(state);
  return surplus;
}

export async function reserveSurplus(id: string, orgName: string): Promise<FoodSurplus | null> {
  const state = await ensureLocalState();
  const target = state.surpluses.find((s) => s.id === id);
  if (!target) return null;
  target.status = 'reserved';
  target.reservedByOrgName = orgName;
  await saveLocalState(state);
  return target;
}

export async function addVolunteer(vol: Volunteer): Promise<Volunteer> {
  const state = await ensureLocalState();
  state.volunteers.unshift(vol);
  await saveLocalState(state);
  return vol;
}

export async function applyToTask(taskId: string) {
  const state = await ensureLocalState();
  const task = state.volunteerTasks.find((t) => t.id === taskId);
  if (!task) return null;
  if (task.volunteersAssigned < task.volunteersNeeded) {
    task.volunteersAssigned += 1;
  }
  await saveLocalState(state);
  return task;
}

export async function addCampaign(campaign: Campaign): Promise<Campaign> {
  const state = await ensureLocalState();
  state.campaigns.unshift(campaign);
  await saveLocalState(state);
  return campaign;
}

export async function addHelpGroup(group: HelpGroup): Promise<HelpGroup> {
  const state = await ensureLocalState();
  state.helpGroups.unshift(group);
  await saveLocalState(state);
  return group;
}

export async function joinHelpGroup(groupId: string): Promise<HelpGroup | null> {
  const state = await ensureLocalState();
  const group = state.helpGroups.find((g) => g.id === groupId);
  if (!group) return null;
  group.membersCount += 1;
  await saveLocalState(state);
  return group;
}

// --- Admin Management Operations ---

export async function getAdminOverview() {
  const state = await ensureLocalState();
  return {
    metrics: computeImpactMetrics(state),
    accounts: state.accounts.map(sanitizeAccount),
    helpRequests: state.helpRequests,
    campaigns: state.campaigns,
    helpGroups: state.helpGroups,
    distributionPoints: state.distributionPoints,
    donations: state.donations,
    auditLogs: state.auditLogs,
    siteConfig: state.siteConfig,
  };
}

export async function deleteHelpRequestAdmin(id: string): Promise<boolean> {
  const state = await ensureLocalState();
  const before = state.helpRequests.length;
  state.helpRequests = state.helpRequests.filter((r) => r.id !== id);
  if (state.helpRequests.length === before) return false;
  await saveLocalState(state);
  return true;
}

export async function deleteSupportPointAdmin(id: string): Promise<boolean> {
  const state = await ensureLocalState();
  const before = state.distributionPoints.length;
  state.distributionPoints = state.distributionPoints.filter((p) => p.id !== id);
  if (state.distributionPoints.length === before) return false;
  await saveLocalState(state);
  return true;
}

export async function updateCampaignAdmin(
  id: string,
  status: Campaign['status']
): Promise<Campaign | null> {
  const state = await ensureLocalState();
  const camp = state.campaigns.find((c) => c.id === id);
  if (!camp) return null;
  camp.status = status;
  await saveLocalState(state);
  return camp;
}

export async function deleteCampaignAdmin(id: string): Promise<boolean> {
  const state = await ensureLocalState();
  const before = state.campaigns.length;
  state.campaigns = state.campaigns.filter((c) => c.id !== id);
  if (state.campaigns.length === before) return false;
  await saveLocalState(state);
  return true;
}

export async function deleteHelpGroupAdmin(id: string): Promise<boolean> {
  const state = await ensureLocalState();
  const before = state.helpGroups.length;
  state.helpGroups = state.helpGroups.filter((g) => g.id !== id);
  if (state.helpGroups.length === before) return false;
  await saveLocalState(state);
  return true;
}

export async function updateAccountAdmin(
  id: string,
  patch: {
    verified?: boolean;
    suspended?: boolean;
    role?: AccountRole;
    approvalStatus?: AccountApprovalStatus;
    entityType?: EntityCategoryType;
  }
): Promise<AccountUser | null> {
  const state = await ensureLocalState();
  const acc = state.accounts.find((a) => a.id === id);
  if (!acc) return null;
  const wasVerified = acc.verified;

  if (typeof patch.verified === 'boolean') {
    acc.verified = patch.verified;
    if (patch.verified && acc.approvalStatus !== 'approved') {
      acc.approvalStatus = 'approved';
    }
  }
  if (patch.approvalStatus) {
    acc.approvalStatus = patch.approvalStatus;
    if (patch.approvalStatus === 'approved') {
      acc.verified = true;
      acc.suspended = false;
    } else if (patch.approvalStatus === 'rejected') {
      acc.verified = false;
    }
  }
  if (typeof patch.suspended === 'boolean') acc.suspended = patch.suspended;
  if (patch.role && patch.role !== 'admin') acc.role = patch.role;
  if (patch.entityType) acc.entityType = patch.entityType;

  // Automatically create fixed Blue map marker for newly verified entities with a physical location
  if (acc.verified && !wasVerified && acc.hasPhysicalPoint && acc.organizationName) {
    const pointId = `dp-ent-${acc.id}`;
    const exists = state.distributionPoints.some((p) => p.id === pointId);
    if (!exists) {
      const region = REGIONS_ANGOLA.find(
        (r) => r.name.toLowerCase() === acc.province.toLowerCase()
      );
      const jitter = () => crypto.randomInt(-30, 31) / 10000;
      state.distributionPoints.unshift({
        id: pointId,
        category: acc.focusAreas?.[0] || 'alimentacao',
        organizationId: acc.id,
        organizationName: acc.organizationName,
        verifiedEntity: true,
        name: `${acc.organizationName} (Ponto Verificado)`,
        addressApprox: acc.physicalAddress || `${acc.municipality}, ${acc.province}`,
        province: acc.province,
        municipality: acc.municipality,
        lat: Number(((region?.centerLat ?? -8.8383) + jitter()).toFixed(5)),
        lng: Number(((region?.centerLng ?? 13.2344) + jitter()).toFixed(5)),
        daysOfWeek: 'Segunda a Sábado',
        operatingHours: '08:00 - 17:00',
        supportType: 'Ponto oficial de atendimento e recolha de donativos',
        capacityPerDay: 'Entidade Verificada ✓',
        isOpenToday: true,
        isOpenNow: true,
        contactPhone: acc.phone,
        instructions: 'Entidade verificada pela administração do MapaJuda Angola.',
      });
    }
  }

  await saveLocalState(state);
  return sanitizeAccount(acc);
}

export async function deleteAccountAdmin(id: string): Promise<boolean> {
  const state = await ensureLocalState();
  const before = state.accounts.length;
  state.accounts = state.accounts.filter((a) => a.id !== id);
  if (state.accounts.length === before) return false;
  await saveLocalState(state);
  return true;
}

export async function updateSiteConfigAdmin(patch: Partial<SiteConfig>): Promise<SiteConfig> {
  const state = await ensureLocalState();
  const nextPlatformSupport = patch.platformSupport
    ? {
        ...state.siteConfig.platformSupport,
        ...patch.platformSupport,
      }
    : state.siteConfig.platformSupport;

  state.siteConfig = {
    ...state.siteConfig,
    ...patch,
    platformSupport: nextPlatformSupport,
  };
  await saveLocalState(state);
  return state.siteConfig;
}

export async function addTransparencyReportAdmin(
  report: Omit<TransparencyReportItem, 'id' | 'publishedAt'>
): Promise<SiteConfig> {
  const state = await ensureLocalState();
  const item: TransparencyReportItem = {
    id: `tr-${crypto.randomUUID().slice(0, 8)}`,
    publishedAt: new Date().toISOString(),
    ...report,
  };
  state.siteConfig.platformSupport.transparencyReports.unshift(item);
  await saveLocalState(state);
  return state.siteConfig;
}
