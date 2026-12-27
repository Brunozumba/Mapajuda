import type {
  HelpRequest,
  Organization,
  DistributionPoint,
  FoodSurplus,
  Campaign,
  Donation,
  Volunteer,
  VolunteerTask,
  ImpactMetrics,
  RequestStatus,
  AccountUser,
  AccountRole,
  AccountApprovalStatus,
  EntityCategoryType,
  HelpGroup,
  SiteConfig,
  SocialCategory,
  AuditLog,
} from '../types';
import { createInitialSeedData } from '../server/seedData';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export interface BootstrapPayload {
  helpRequests: HelpRequest[];
  organizations: Organization[];
  distributionPoints: DistributionPoint[];
  surpluses: FoodSurplus[];
  campaigns: Campaign[];
  donations: Donation[];
  volunteers: Volunteer[];
  volunteerTasks: VolunteerTask[];
  helpGroups: HelpGroup[];
  siteConfig: SiteConfig;
  metrics: ImpactMetrics;
  storageEngine?: string;
}

export interface PublicMapConfig {
  platformName: string;
  country: string;
  defaultCenter: { lat: number; lng: number };
  mapboxToken: string;
  hasMapboxToken: boolean;
  databaseEngine: string;
}

export interface AuthStatusPayload {
  adminConfigured: boolean;
  envAdminActive: boolean;
  user: AccountUser | null;
}

export interface AdminOverviewPayload {
  metrics: ImpactMetrics;
  accounts: AccountUser[];
  helpRequests: HelpRequest[];
  campaigns: Campaign[];
  helpGroups: HelpGroup[];
  distributionPoints: DistributionPoint[];
  donations: Donation[];
  auditLogs: AuditLog[];
  siteConfig: SiteConfig;
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  authToken?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Pedido falhou (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export function getFallbackBootstrap(): BootstrapPayload {
  const seed = createInitialSeedData();
  return {
    helpRequests: seed.helpRequests,
    organizations: seed.organizations,
    distributionPoints: seed.distributionPoints,
    surpluses: seed.surpluses,
    campaigns: seed.campaigns,
    donations: seed.donations,
    volunteers: seed.volunteers,
    volunteerTasks: seed.volunteerTasks,
    helpGroups: seed.helpGroups,
    siteConfig: seed.siteConfig,
    metrics: {
      peopleHelped: 48570,
      mealsDistributed: 99700,
      foodBasketsDelivered: 2188,
      foodRescuedKg: 4820,
      financialDonationsTotal: 5785000,
      activeVolunteers: 315,
      registeredOrganizations: seed.organizations.length + 3,
      averageResponseHours: 3.4,
      matchSuccessRate: 92,
      activeCasesCount: seed.helpRequests.length,
      resolvedCasesCount: 185,
      supportPointsCount: seed.distributionPoints.length,
    },
  };
}

export const mapaJudaApi = {
  async getConfig(): Promise<PublicMapConfig> {
    const envToken = (import.meta.env.VITE_MAPBOX_ACCESS_TOKEN || '').trim();
    try {
      const cfg = await requestJson<PublicMapConfig>('/api/config');
      return {
        ...cfg,
        mapboxToken: cfg.mapboxToken || envToken,
        hasMapboxToken: Boolean(cfg.mapboxToken || envToken),
      };
    } catch {
      return {
        platformName: 'MapaJuda',
        country: 'Angola',
        defaultCenter: { lat: -8.8383, lng: 13.2344 },
        mapboxToken: envToken,
        hasMapboxToken: Boolean(envToken),
        databaseEngine: 'local_store',
      };
    }
  },

  async getBootstrap(): Promise<BootstrapPayload> {
    try {
      return await requestJson<BootstrapPayload>('/api/bootstrap');
    } catch {
      return getFallbackBootstrap();
    }
  },

  // --- Auth & Hybrid Institutional Registration ---
  async getAuthStatus(token?: string | null): Promise<AuthStatusPayload> {
    return requestJson<AuthStatusPayload>('/api/auth/status', undefined, token);
  },

  async bootstrapAdmin(password: string) {
    return requestJson<{ token: string; user: AccountUser }>('/api/auth/admin-bootstrap', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  async loginAdmin(password: string) {
    return requestJson<{ token: string; user: AccountUser }>('/api/auth/admin-login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  async registerAccount(payload: {
    name: string;
    organizationName?: string;
    entityType: EntityCategoryType;
    focusAreas?: SocialCategory[];
    physicalAddress?: string;
    hasPhysicalPoint?: boolean;
    email: string;
    phone: string;
    password: string;
    role: Exclude<AccountRole, 'admin'>;
    province: string;
    municipality: string;
    registrationCode?: string;
  }) {
    return requestJson<{ token: string; user: AccountUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async loginAccount(email: string, password: string) {
    return requestJson<{ token: string; user: AccountUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  async logout(token?: string | null) {
    return requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token);
  },

  // --- Organization Panel Routes ---
  async orgBatchAssumeRequests(ids: string[], token: string) {
    return requestJson<{ updated: HelpRequest[]; count: number }>(
      '/api/org/requests/batch-assume',
      { method: 'POST', body: JSON.stringify({ ids }) },
      token
    );
  },

  async orgResolveRequest(
    id: string,
    payload: { resolutionSummary: string; resolutionPhotoUrl?: string },
    token: string
  ) {
    return requestJson<{ request: HelpRequest }>(
      `/api/org/requests/${encodeURIComponent(id)}/resolve`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  async orgAddTeamMember(
    payload: { name: string; email: string; roleTitle: string },
    token: string
  ) {
    return requestJson<{ user: AccountUser }>(
      '/api/org/team',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  async orgRemoveTeamMember(memberId: string, token: string) {
    return requestJson<{ user: AccountUser }>(
      `/api/org/team/${encodeURIComponent(memberId)}`,
      { method: 'DELETE' },
      token
    );
  },

  // --- Campaigns & Help Groups ---
  async createCampaign(
    payload: {
      category: SocialCategory;
      title: string;
      description: string;
      organizationName?: string;
      financialGoal: number;
      foodGoalUnits: number;
      foodUnitLabel: string;
      startDate?: string;
      endDate?: string;
      collectionPoint?: string;
      province: string;
      municipality: string;
      expectedBeneficiaries: number;
    },
    token: string
  ) {
    return requestJson<{ campaign: Campaign }>(
      '/api/campaigns',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  async createHelpGroup(
    payload: {
      category: SocialCategory;
      name: string;
      description: string;
      province: string;
      municipality: string;
      meetingPoint: string;
      itemsCollecting: string[];
      whatsappLink?: string;
    },
    token: string
  ) {
    return requestJson<{ group: HelpGroup }>(
      '/api/groups',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  async joinHelpGroup(groupId: string) {
    return requestJson<{ group: HelpGroup }>(
      `/api/groups/${encodeURIComponent(groupId)}/join`,
      { method: 'POST' }
    );
  },

  // --- Super Admin Console API ---
  async getAdminOverview(token: string): Promise<AdminOverviewPayload> {
    return requestJson<AdminOverviewPayload>('/api/admin/overview', undefined, token);
  },

  async adminUpdateRequest(
    id: string,
    patch: {
      safeDisplayName?: string;
      notes?: string;
      status?: RequestStatus;
      spamReportsCount?: number;
    },
    token: string
  ) {
    return requestJson<{ request: HelpRequest }>(
      `/api/admin/requests/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      token
    );
  },

  async adminDeleteRequest(id: string, token: string) {
    return requestJson<{ ok: boolean }>(
      `/api/admin/requests/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    );
  },

  async adminDeleteSupportPoint(id: string, token: string) {
    return requestJson<{ ok: boolean }>(
      `/api/admin/support-points/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    );
  },

  async adminUpdateCampaign(id: string, status: Campaign['status'], token: string) {
    return requestJson<{ campaign: Campaign }>(
      `/api/admin/campaigns/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      token
    );
  },

  async adminDeleteCampaign(id: string, token: string) {
    return requestJson<{ ok: boolean }>(
      `/api/admin/campaigns/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    );
  },

  async adminDeleteGroup(id: string, token: string) {
    return requestJson<{ ok: boolean }>(
      `/api/admin/groups/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    );
  },

  async adminUpdateAccount(
    id: string,
    patch: {
      verified?: boolean;
      suspended?: boolean;
      role?: Exclude<AccountRole, 'admin'>;
      approvalStatus?: AccountApprovalStatus;
      entityType?: EntityCategoryType;
    },
    token: string
  ) {
    return requestJson<{ account: AccountUser }>(
      `/api/admin/accounts/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      token
    );
  },

  async adminDeleteAccount(id: string, token: string) {
    return requestJson<{ ok: boolean }>(
      `/api/admin/accounts/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    );
  },

  async adminUpdateSettings(patch: Partial<SiteConfig>, token: string) {
    return requestJson<{ siteConfig: SiteConfig }>(
      '/api/admin/settings',
      { method: 'PATCH', body: JSON.stringify(patch) },
      token
    );
  },

  async adminAddTransparencyReport(
    payload: {
      monthLabel: string;
      summary: string;
      serverCostsAoa: number;
      donationsReceivedAoa: number;
    },
    token: string
  ) {
    return requestJson<{ siteConfig: SiteConfig }>(
      '/api/admin/transparency-reports',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  // --- Civic Anonymous & Public Submissions ---
  async createHelpRequest(payload: Partial<HelpRequest> & { contactPhone?: string }) {
    return requestJson<{ request: HelpRequest; trackingCode?: string }>('/api/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async confirmAnonymousResolution(id: string, trackingCode: string) {
    return requestJson<{ request: HelpRequest }>(
      `/api/requests/${encodeURIComponent(id)}/confirm-anonymous`,
      { method: 'POST', body: JSON.stringify({ trackingCode }) }
    );
  },

  async reportSpam(id: string) {
    return requestJson<{ request: HelpRequest }>(
      `/api/requests/${encodeURIComponent(id)}/spam`,
      { method: 'POST' }
    );
  },

  async updateRequestStatus(
    id: string,
    status: RequestStatus,
    matchedOrgName?: string,
    authToken?: string | null
  ) {
    return requestJson<{ request: HelpRequest }>(
      `/api/requests/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status, matchedOrgName }),
      },
      authToken
    );
  },

  async createSupportPoint(payload: Partial<DistributionPoint>, authToken?: string | null) {
    return requestJson<{ point: DistributionPoint }>(
      '/api/support-points',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      authToken
    );
  },

  async createDonation(payload: Partial<Donation>) {
    return requestJson<{ donation: Donation }>('/api/donations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async createSurplus(payload: Partial<FoodSurplus>) {
    return requestJson<{ surplus: FoodSurplus }>('/api/surpluses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async reserveSurplus(id: string, orgName: string) {
    return requestJson<{ surplus: FoodSurplus }>(
      `/api/surpluses/${encodeURIComponent(id)}/reserve`,
      {
        method: 'POST',
        body: JSON.stringify({ orgName }),
      }
    );
  },

  async registerVolunteer(payload: Partial<Volunteer>) {
    return requestJson<{ volunteer: Volunteer }>('/api/volunteers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async applyToTask(taskId: string) {
    return requestJson<{ task: VolunteerTask }>(
      `/api/tasks/${encodeURIComponent(taskId)}/apply`,
      {
        method: 'POST',
      }
    );
  },
};
