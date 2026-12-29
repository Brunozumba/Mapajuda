import { v } from 'convex/values';
import { mutation, query } from './lib/server';
import { requireStaffPermission } from './lib/rbac';
import { enforceRateLimit } from './lib/rateLimit';
import { cleanText, sha256Hex, todayIsoDate } from './lib/validation';

/**
 * Atomic per-day/per-page visit recording.
 * Eliminates the single-JSON-blob race condition found in the legacy database.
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

    await enforceRateLimit(ctx, {
      bucketKey: `visit:${visitorHash}`,
      limit: 120,
      windowMs: 60 * 60 * 1000,
    });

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
 * Live impact KPIs and dynamic UN SDG counts derived from normalized tables.
 */
export const getPublicImpactMetrics = query({
  args: {},
  handler: async (ctx) => {
    const [requests, points, campaigns, donations, surpluses, volunteers, orgs] =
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
      ]);

    const fulfilled = requests.filter((r) => r.status === 'fulfilled');
    const active = requests.filter(
      (r) =>
        r.status === 'approved' ||
        r.status === 'in_progress' ||
        r.status === 'matched' ||
        r.status === 'pending_review'
    );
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
    for (const r of requests) {
      if (r.status === 'rejected') continue;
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
      activeCasesCount: active.length,
      resolvedCasesCount: fulfilled.length,
      supportPointsCount: points.length,
      categoryCounts,
    };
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
