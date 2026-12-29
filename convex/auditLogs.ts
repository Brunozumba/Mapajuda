import { paginationOptsValidator } from 'convex/server';
import { v } from 'convex/values';
import { internalMutation, query } from './lib/server';
import { requireStaffPermission } from './lib/rbac';
import { cleanText } from './lib/validation';

/**
 * Paginated, filterable audit log query protected by `audit_logs` staff permission.
 */
export const listAuditLogs = query({
  args: {
    paginationOpts: paginationOptsValidator,
    entity: v.optional(v.string()),
    action: v.optional(v.string()),
    actorUserId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireStaffPermission(ctx, 'audit_logs');

    const indexed = args.actorUserId
      ? ctx.db
          .query('auditLogs')
          .withIndex('by_actor', (q) => q.eq('actorUserId', args.actorUserId!))
      : args.action
      ? ctx.db
          .query('auditLogs')
          .withIndex('by_action', (q) => q.eq('action', args.action!))
      : ctx.db.query('auditLogs').withIndex('by_created');

    let ordered = indexed.order('desc');
    if (args.entity) {
      ordered = ordered.filter((q) => q.eq(q.field('entity'), args.entity!));
    }
    if (args.action) {
      ordered = ordered.filter((q) => q.eq(q.field('action'), args.action!));
    }
    if (args.actorUserId) {
      ordered = ordered.filter((q) => q.eq(q.field('actorUserId'), args.actorUserId!));
    }

    return ordered.paginate(args.paginationOpts);
  },
});

export const getAuditSummary = query({
  args: {},
  handler: async (ctx) => {
    await requireStaffPermission(ctx, 'audit_logs');
    const recent = await ctx.db.query('auditLogs').withIndex('by_created').order('desc').take(500);

    const byEntity: Record<string, number> = {};
    const byOutcome: Record<string, number> = { success: 0, denied: 0, error: 0 };

    for (const log of recent) {
      byEntity[log.entity] = (byEntity[log.entity] || 0) + 1;
      const outcomeKey = log.outcome ?? 'success';
      byOutcome[outcomeKey] = (byOutcome[outcomeKey] || 0) + 1;
    }

    return {
      totalSampled: recent.length,
      byEntity,
      byOutcome,
    };
  },
});

/**
 * Internal mutation for system-level / scheduled / auth-hook audit events.
 */
export const recordSystemAuditEvent = internalMutation({
  args: {
    actorUserId: v.optional(v.string()),
    actorName: v.string(),
    actorRole: v.string(),
    action: v.string(),
    entity: v.string(),
    entityId: v.string(),
    details: v.string(),
    outcome: v.optional(v.union(v.literal('success'), v.literal('denied'), v.literal('error'))),
    ipHash: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert('auditLogs', {
      actorUserId: args.actorUserId,
      actorName: cleanText(args.actorName, 120) || 'Sistema',
      actorRole: cleanText(args.actorRole, 40) || 'system',
      action: cleanText(args.action, 80) || 'SYSTEM_EVENT',
      entity: cleanText(args.entity, 60) || 'system',
      entityId: cleanText(args.entityId, 120) || 'global',
      details: cleanText(args.details, 500),
      outcome: args.outcome ?? 'success',
      ipHash: args.ipHash,
      createdAt: Date.now(),
    });
    return { auditLogId: id };
  },
});
