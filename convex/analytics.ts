import { v } from 'convex/values';
import { mutation, query } from './lib/server';
import { requireStaffPermission } from './lib/rbac';
import { enforceActionRateLimit } from './lib/rateLimit';
import { cleanText, sha256Hex, todayIsoDate } from './lib/validation';

/**
 * Atomic per-day/per-page visit recording.
 * Uses Convex serializable transactions so concurrent visits never suffer lost updates.
 */
export const recordVisit = mutation({
  args: {
    page: v.string(),
    event: v.optional(v.string()),
    visitorId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const page = cleanText(args.page, 40) || 'home';
    const event = cleanText(args.event, 40) || 'page_view';
    const visitorRaw = cleanText(args.visitorId, 64) || 'anonymous';
    const visitorHash = (await sha256Hex(`vis:${visitorRaw}`)).slice(0, 24);

    await enforceActionRateLimit(ctx, 'visit', visitorHash, page);

    const date = todayIsoDate();
    const now = Date.now();

    const seenToday = await ctx.db
      .query('analyticsEvents')
      .withIndex('by_date_visitor', (q) => q.eq('date', date).eq('visitorHash', visitorHash))
      .first();

    await ctx.db.insert('analyticsEvents', {
      date,
      page,
      event,
      visitorHash,
      createdAt: now,
    });

    const daily = await ctx.db
      .query('analyticsDaily')
      .withIndex('by_date_page', (q) => q.eq('date', date).eq('page', page))
      .unique();

    if (daily) {
      await ctx.db.patch(daily._id, {
        visits: daily.visits + 1,
        uniqueVisitors: seenToday ? daily.uniqueVisitors : daily.uniqueVisitors + 1,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert('analyticsDaily', {
        date,
        page,
        visits: 1,
        uniqueVisitors: seenToday ? 0 : 1,
        updatedAt: now,
      });
    }

    return { ok: true };
  },
});

/**
 * Live impact KPIs derived strictly from normalized tables (zero personal data exposed).
 */
export const getPublicImpactMetrics = query({
  args: {},
  handler: async (ctx) => {
    const [requests, points, campaigns, donations, surpluses, volunteers, orgs, assignments] =
      await Promise.all([
        ctx.db.query('helpRequests').collect(),
        ctx.db.query('distributionPoints').collect(),
        ctx.db.query('campaigns').collect(),
        ctx.db
          .query('donations')
          .withIndex('by_status_created', (q) => q.eq('status', 'verified_paid'))
          .collect(),
        ctx.db.query('surpluses').collect(),
        ctx.db
          .query('volunteers')
          .withIndex('by_active', (q) => q.eq('activeStatus', true))
          .collect(),
        ctx.db
          .query('organizations')
          .withIndex('by_approval_status', (q) => q.eq('approvalStatus', 'approved'))
          .collect(),
        ctx.db.query('requestAssignments').collect(),
      ]);

    const visibleRequests = requests.filter(
      (r) => r.status !== 'rejected' && r.status !== 'cancelled'
    );
    const fulfilled = visibleRequests.filter((r) => r.status === 'fulfilled');
    const active = visibleRequests.filter(
      (r) =>
        r.status === 'approved' ||
        r.status === 'in_progress' ||
        r.status === 'matched' ||
        r.status === 'pending_review'
    );
    const reportsCount = visibleRequests.filter((r) => r.kind !== 'help_request').length;
    const helpRequestsCount = visibleRequests.filter((r) => r.kind === 'help_request').length;
    const peopleFromFulfilled = fulfilled.reduce((acc, r) => acc + r.householdTotal, 0);
    const verifiedDonationsTotal = donations.reduce((acc, d) => acc + (d.amount || 0), 0);
    const rescuedKg = surpluses.reduce(
      (acc, s) =>
        acc +
        (s.status === 'picked_up' || s.status === 'delivered' || s.status === 'reserved'
          ? s.quantity
          : 0),
      0
    );

    const categoryCounts: Record<string, number> = {};
    for (const r of visibleRequests) {
      categoryCounts[r.category] = (categoryCounts[r.category] || 0) + 1;
    }

    return {
      peopleHelped: peopleFromFulfilled,
      mealsDistributed: campaigns.reduce((acc, c) => acc + c.foodRaisedUnits * 8, 0),
      foodBasketsDelivered: fulfilled.length,
      foodRescuedKg: rescuedKg,
      financialDonationsTotal: verifiedDonationsTotal,
      activeVolunteers: volunteers.length,
      registeredOrganizations: orgs.filter((o) => o.verified).length,
      institutionalActivitiesCount: assignments.length,
      helpRequestsCount,
      reportsCount,
      activeCasesCount: active.length,
      resolvedCasesCount: fulfilled.length,
      supportPointsCount: points.length,
      categoryCounts,
    };
  },
});

/**
 * Aggregated public metrics grouped by province and social category (zero PII).
 */
export const getMetricsByProvinceAndCategory = query({
  args: {},
  handler: async (ctx) => {
    const [requests, orgs, points] = await Promise.all([
      ctx.db.query('helpRequests').collect(),
      ctx.db
        .query('organizations')
        .withIndex('by_approval_status', (q) => q.eq('approvalStatus', 'approved'))
        .collect(),
      ctx.db.query('distributionPoints').collect(),
    ]);

    const byProvince: Record<
      string,
      {
        totalRequests: number;
        totalReports: number;
        resolved: number;
        activeOrgs: number;
        supportPoints: number;
      }
    > = {};

    const byCategory: Record<string, { total: number; resolved: number; active: number }> = {};

    const ensureProvince = (province: string) => {
      if (!byProvince[province]) {
        byProvince[province] = {
          totalRequests: 0,
          totalReports: 0,
          resolved: 0,
          activeOrgs: 0,
          supportPoints: 0,
        };
      }
      return byProvince[province];
    };

    for (const r of requests) {
      if (r.status === 'rejected' || r.status === 'cancelled') continue;
      const pEntry = ensureProvince(r.province);
      if (r.kind === 'help_request') pEntry.totalRequests += 1;
      else pEntry.totalReports += 1;
      if (r.status === 'fulfilled') pEntry.resolved += 1;

      if (!byCategory[r.category]) {
        byCategory[r.category] = { total: 0, resolved: 0, active: 0 };
      }
      byCategory[r.category].total += 1;
      if (r.status === 'fulfilled') byCategory[r.category].resolved += 1;
      else byCategory[r.category].active += 1;
    }

    for (const org of orgs) {
      if (!org.verified) continue;
      ensureProvince(org.province).activeOrgs += 1;
    }

    for (const pt of points) {
      ensureProvince(pt.province).supportPoints += 1;
    }

    return { byProvince, byCategory };
  },
});

/**
 * Public UN SDG indicators for Angola aligned with Agenda 2030 (zero PII).
 */
export const getSdgIndicators = query({
  args: {},
  handler: async (ctx) => {
    const [requests, points, campaigns, groups, orgs] = await Promise.all([
      ctx.db.query('helpRequests').collect(),
      ctx.db.query('distributionPoints').collect(),
      ctx.db.query('campaigns').collect(),
      ctx.db.query('helpGroups').collect(),
      ctx.db
        .query('organizations')
        .withIndex('by_approval_status', (q) => q.eq('approvalStatus', 'approved'))
        .collect(),
    ]);

    const visibleRequests = requests.filter(
      (r) => r.status !== 'rejected' && r.status !== 'cancelled'
    );
    const verifiedOrgs = orgs.filter((o) => o.verified);

    const sdgCategoryMap: Array<{ sdg: number; title: string; category?: string }> = [
      { sdg: 1, title: 'Erradicação da Pobreza', category: 'vulneraveis' },
      { sdg: 2, title: 'Fome Zero e Agricultura Sustentável', category: 'alimentacao' },
      { sdg: 3, title: 'Saúde e Bem-Estar', category: 'saude' },
      { sdg: 4, title: 'Educação de Qualidade', category: 'educacao' },
      { sdg: 6, title: 'Água Potável e Saneamento', category: 'agua' },
      { sdg: 7, title: 'Energia Limpa e Acessível', category: 'energia' },
      { sdg: 8, title: 'Trabalho Decente e Crescimento Económico', category: 'emprego' },
      { sdg: 11, title: 'Cidades e Comunidades Sustentáveis', category: 'habitacao' },
      { sdg: 16, title: 'Paz, Justiça e Instituições Eficazes', category: 'seguranca' },
      { sdg: 17, title: 'Parcerias e Meios de Implementação' },
    ];

    return sdgCategoryMap.map((item) => {
      if (!item.category) {
        return {
          sdg: item.sdg,
          title: item.title,
          totalActions: verifiedOrgs.length + campaigns.length + groups.length,
          resolvedCases: visibleRequests.filter((r) => r.status === 'fulfilled').length,
        };
      }

      const catRequests = visibleRequests.filter((r) => r.category === item.category);
      const catPoints = points.filter((p) => p.category === item.category);
      const catCampaigns = campaigns.filter((c) => c.category === item.category);
      const catGroups = groups.filter((g) => g.category === item.category);

      return {
        sdg: item.sdg,
        title: item.title,
        category: item.category,
        totalActions:
          catRequests.length + catPoints.length + catCampaigns.length + catGroups.length,
        resolvedCases: catRequests.filter((r) => r.status === 'fulfilled').length,
      };
    });
  },
});

export const getAdminVisitAnalytics = query({
  args: {},
  handler: async (ctx) => {
    await requireStaffPermission(ctx, 'analytics');

    const [dailyRows, recentEvents] = await Promise.all([
      ctx.db.query('analyticsDaily').order('desc').take(180),
      ctx.db.query('analyticsEvents').withIndex('by_created').order('desc').take(120),
    ]);

    const today = todayIsoDate();
    let totalVisits = 0;
    let uniqueVisitors = 0;
    let todayVisits = 0;
    const byPage: Record<string, number> = {};
    const byDateMap = new Map<string, number>();

    for (const row of dailyRows) {
      totalVisits += row.visits;
      uniqueVisitors += row.uniqueVisitors;
      byPage[row.page] = (byPage[row.page] || 0) + row.visits;
      byDateMap.set(row.date, (byDateMap.get(row.date) || 0) + row.visits);
      if (row.date === today) todayVisits += row.visits;
    }

    const dailyHistory = Array.from(byDateMap.entries())
      .map(([date, visits]) => ({ date, visits }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);

    return {
      totalVisits,
      uniqueVisitors,
      todayVisits,
      byPage,
      dailyHistory,
      recentEvents: recentEvents.map((e) => ({
        id: e._id,
        page: e.page,
        event: e.event,
        visitorHash: e.visitorHash,
        timestamp: new Date(e.createdAt).toISOString(),
      })),
    };
  },
});
