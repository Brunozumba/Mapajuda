import { paginationOptsValidator } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import {
  moderationStatusValidator,
  staffAccessLevelValidator,
  staffPermissionValidator,
} from './schema';
import { mutation, query } from './lib/server';
import {
  isSuperAdmin,
  requireStaffPermission,
  writeAuditLog,
} from './lib/rbac';
import { enforceActionRateLimit } from './lib/rateLimit';
import {
  cleanEmail,
  cleanMultilineText,
  cleanOptionalHttpsUrl,
  cleanText,
} from './lib/validation';

// ---------------------------------------------------------------------------
// Public Site Settings & Active Broadcasts
// ---------------------------------------------------------------------------
export const getPublicSiteSettings = query({
  args: {},
  handler: async (ctx) => {
    return ctx.db
      .query('siteSettings')
      .withIndex('by_key', (q) => q.eq('key', 'primary'))
      .unique();
  },
});

export const listActiveBroadcasts = query({
  args: {
    targetPage: v.optional(
      v.union(
        v.literal('all'),
        v.literal('map'),
        v.literal('safety'),
        v.literal('points'),
        v.literal('campaigns'),
        v.literal('volunteers'),
        v.literal('impact')
      )
    ),
  },
  handler: async (ctx, args) => {
    const allActive = await ctx.db
      .query('broadcasts')
      .withIndex('by_active_page', (q) => q.eq('active', true))
      .collect();

    if (!args.targetPage || args.targetPage === 'all') {
      return allActive.sort((a, b) => b.createdAt - a.createdAt);
    }
    return allActive
      .filter((b) => b.targetPage === 'all' || b.targetPage === args.targetPage)
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

// ---------------------------------------------------------------------------
// Admin Overview & Account Moderation (Strict Backend RBAC)
// ---------------------------------------------------------------------------
export const getAdminDashboardCounts = query({
  args: {},
  handler: async (ctx) => {
    await requireStaffPermission(ctx, 'dashboard');
    const [requests, organizations, users, points, campaigns, groups, broadcasts] =
      await Promise.all([
        ctx.db.query('helpRequests').collect(),
        ctx.db.query('organizations').collect(),
        ctx.db.query('usersProfile').collect(),
        ctx.db.query('distributionPoints').collect(),
        ctx.db.query('campaigns').collect(),
        ctx.db.query('helpGroups').collect(),
        ctx.db.query('broadcasts').collect(),
      ]);

    return {
      totalRequests: requests.length,
      pendingRequests: requests.filter((r) => r.status === 'pending_review').length,
      activeRequests: requests.filter(
        (r) => r.status === 'approved' || r.status === 'matched' || r.status === 'in_progress'
      ).length,
      fulfilledRequests: requests.filter((r) => r.status === 'fulfilled').length,
      totalAccounts: users.length,
      pendingOrganizations: organizations.filter((o) => o.approvalStatus === 'pending_approval')
        .length,
      approvedOrganizations: organizations.filter((o) => o.approvalStatus === 'approved').length,
      restrictedAccounts: users.filter((u) => u.moderationStatus !== 'active').length,
      distributionPointsCount: points.length,
      campaignsCount: campaigns.length,
      groupsCount: groups.length,
      activeBroadcastsCount: broadcasts.filter((b) => b.active).length,
    };
  },
});

export const listAccountsAdmin = query({
  args: {
    paginationOpts: paginationOptsValidator,
    moderationStatus: v.optional(moderationStatusValidator),
  },
  handler: async (ctx, args) => {
    await requireStaffPermission(ctx, 'accounts');

    const baseQuery = args.moderationStatus
      ? ctx.db
          .query('usersProfile')
          .withIndex('by_moderation_status', (q) => q.eq('moderationStatus', args.moderationStatus!))
      : ctx.db.query('usersProfile');

    const page = await baseQuery.order('desc').paginate(args.paginationOpts);
    const enriched = await Promise.all(
      page.page.map(async (profile) => {
        const org = await ctx.db
          .query('organizations')
          .withIndex('by_owner_user_id', (q) => q.eq('ownerUserId', profile._id))
          .unique();
        return {
          ...profile,
          organization: org ?? null,
        };
      })
    );

    return {
      ...page,
      page: enriched,
    };
  },
});

export const moderateAccountAdmin = mutation({
  args: {
    userProfileId: v.id('usersProfile'),
    moderationStatus: moderationStatusValidator,
    moderationReason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'accounts');
    await enforceActionRateLimit(ctx, 'admin_op', authCtx.profile._id);
    const target = await ctx.db.get(args.userProfileId);
    if (!target) throw new ConvexError({ code: 'NOT_FOUND', message: 'Conta não encontrada.' });

    if (target.role === 'super_admin' && !isSuperAdmin(authCtx)) {
      throw new ConvexError({
        code: 'FORBIDDEN',
        message: 'Não pode moderar uma conta de Super Administrador.',
      });
    }
    if (target._id === authCtx.profile._id && args.moderationStatus !== 'active') {
      throw new ConvexError({
        code: 'FORBIDDEN',
        message: 'Não pode suspender ou banir a sua própria conta.',
      });
    }

    const now = Date.now();
    const reason =
      args.moderationStatus === 'active'
        ? undefined
        : cleanText(args.moderationReason, 260) || undefined;

    await ctx.db.patch(target._id, {
      moderationStatus: args.moderationStatus,
      moderationReason: reason,
      moderatedAt: now,
      moderatedBy: authCtx.profile.name,
      updatedAt: now,
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: `ADMIN_${args.moderationStatus.toUpperCase()}_ACCOUNT`,
      entity: 'users_profile',
      entityId: target._id,
      details: `Conta "${target.name}" (${target.email}) atualizada para estado "${args.moderationStatus}".`,
      outcome: 'success',
    });

    return { ok: true };
  },
});

export const deleteAccountAdmin = mutation({
  args: {
    userProfileId: v.id('usersProfile'),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'accounts');
    await enforceActionRateLimit(ctx, 'admin_op', authCtx.profile._id);

    const target = await ctx.db.get(args.userProfileId);
    if (!target) throw new ConvexError({ code: 'NOT_FOUND', message: 'Conta não encontrada.' });

    if (target._id === authCtx.profile._id) {
      throw new ConvexError({
        code: 'FORBIDDEN',
        message: 'Não pode eliminar a sua própria conta.',
      });
    }
    if (target.role === 'super_admin' && !isSuperAdmin(authCtx)) {
      throw new ConvexError({
        code: 'FORBIDDEN',
        message: 'Apenas o Super Administrador pode eliminar outro Super Administrador.',
      });
    }

    const [org, staff] = await Promise.all([
      ctx.db
        .query('organizations')
        .withIndex('by_owner_user_id', (q) => q.eq('ownerUserId', target._id))
        .unique(),
      ctx.db
        .query('staffAccess')
        .withIndex('by_user_profile', (q) => q.eq('userProfileId', target._id))
        .unique(),
    ]);
    if (org) await ctx.db.delete(org._id);
    if (staff) await ctx.db.delete(staff._id);
    await ctx.db.delete(target._id);

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_DELETE_ACCOUNT',
      entity: 'users_profile',
      entityId: args.userProfileId,
      details: `Conta "${target.name}" (${target.email}) eliminada permanentemente.`,
      outcome: 'success',
    });

    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Internal Staff Management (Strict Granular RBAC)
// ---------------------------------------------------------------------------
export const listStaffAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireStaffPermission(ctx, 'staff_manage');
    return ctx.db.query('staffAccess').order('desc').take(100);
  },
});

export const upsertStaffAccessAdmin = mutation({
  args: {
    email: v.string(),
    name: v.string(),
    department: v.string(),
    accessLevel: staffAccessLevelValidator,
    permissions: v.array(staffPermissionValidator),
    status: v.union(v.literal('active'), v.literal('suspended')),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'staff_manage');
    if (args.accessLevel === 'super_admin' && !isSuperAdmin(authCtx)) {
      throw new ConvexError({
        code: 'FORBIDDEN',
        message: 'Apenas o Super Administrador pode atribuir o nível super_admin.',
      });
    }

    const email = cleanEmail(args.email);
    const name = cleanText(args.name, 120);
    const department = cleanText(args.department, 100) || 'Operações';
    if (!email || !name) {
      throw new ConvexError({
        code: 'BAD_REQUEST',
        message: 'Informe o nome e o e-mail válido do funcionário.',
      });
    }

    const userProfile = await ctx.db
      .query('usersProfile')
      .withIndex('by_email', (q) => q.eq('email', email))
      .unique();

    if (!userProfile) {
      throw new ConvexError({
        code: 'NOT_FOUND',
        message:
          'Este utilizador ainda não criou conta na plataforma. Peça primeiro o registo via Better Auth.',
      });
    }

    const now = Date.now();
    const uniquePermissions = Array.from(new Set(args.permissions));
    const existing = await ctx.db
      .query('staffAccess')
      .withIndex('by_user_profile', (q) => q.eq('userProfileId', userProfile._id))
      .unique();

    let staffId;
    if (existing) {
      await ctx.db.patch(existing._id, {
        name,
        email,
        department,
        accessLevel: args.accessLevel,
        permissions: uniquePermissions.length > 0 ? uniquePermissions : ['dashboard'],
        status: args.status,
        updatedAt: now,
      });
      staffId = existing._id;
    } else {
      staffId = await ctx.db.insert('staffAccess', {
        userProfileId: userProfile._id,
        name,
        email,
        department,
        accessLevel: args.accessLevel,
        permissions: uniquePermissions.length > 0 ? uniquePermissions : ['dashboard'],
        status: args.status,
        addedBy: authCtx.profile.name,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (userProfile.role !== 'super_admin') {
      await ctx.db.patch(userProfile._id, {
        role: args.accessLevel === 'super_admin' ? 'super_admin' : 'staff',
        updatedAt: now,
      });
    }

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: existing ? 'ADMIN_UPDATE_STAFF' : 'ADMIN_CREATE_STAFF',
      entity: 'staff_access',
      entityId: staffId,
      details: `Funcionário "${name}" configurado com nível ${args.accessLevel} (${uniquePermissions.length} permissões, estado=${args.status}).`,
    });

    return { staffId };
  },
});

export const deleteStaffAccessAdmin = mutation({
  args: { staffId: v.id('staffAccess') },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'staff_manage');
    const target = await ctx.db.get(args.staffId);
    if (!target) throw new ConvexError({ code: 'NOT_FOUND', message: 'Funcionário não encontrado.' });

    if (target.accessLevel === 'super_admin' && !isSuperAdmin(authCtx)) {
      throw new ConvexError({
        code: 'FORBIDDEN',
        message: 'Apenas um Super Administrador pode remover outro Super Administrador.',
      });
    }

    await ctx.db.delete(target._id);
    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_DELETE_STAFF',
      entity: 'staff_access',
      entityId: args.staffId,
      details: `Acesso interno de "${target.name}" (${target.email}) removido.`,
    });

    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Broadcasts (Notifications, Popups, Announcements, Ads, CTAs)
// ---------------------------------------------------------------------------
export const listBroadcastsAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireStaffPermission(ctx, 'broadcasts');
    return ctx.db.query('broadcasts').withIndex('by_created').order('desc').take(100);
  },
});

export const createBroadcastAdmin = mutation({
  args: {
    type: v.union(
      v.literal('notification'),
      v.literal('popup'),
      v.literal('announcement'),
      v.literal('ad'),
      v.literal('cta')
    ),
    placement: v.union(
      v.literal('top_banner'),
      v.literal('modal_popup'),
      v.literal('floating_toast'),
      v.literal('inline_card')
    ),
    targetPage: v.union(
      v.literal('all'),
      v.literal('map'),
      v.literal('safety'),
      v.literal('points'),
      v.literal('campaigns'),
      v.literal('volunteers'),
      v.literal('impact')
    ),
    title: v.string(),
    message: v.string(),
    ctaLabel: v.optional(v.string()),
    ctaUrl: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    priority: v.union(v.literal('low'), v.literal('normal'), v.literal('high')),
    active: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'broadcasts');
    const title = cleanText(args.title, 160);
    const message = cleanText(args.message, 1000);
    if (!title || !message) {
      throw new ConvexError({ code: 'BAD_REQUEST', message: 'Indique título e mensagem.' });
    }

    const now = Date.now();
    const broadcastId = await ctx.db.insert('broadcasts', {
      type: args.type,
      placement: args.placement,
      targetPage: args.targetPage,
      title,
      message,
      ctaLabel: cleanText(args.ctaLabel, 80) || undefined,
      ctaUrl: cleanText(args.ctaUrl, 360) || undefined,
      imageUrl: cleanOptionalHttpsUrl(args.imageUrl),
      priority: args.priority,
      active: args.active !== false,
      createdBy: authCtx.profile.name,
      createdAt: now,
      updatedAt: now,
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_CREATE_BROADCAST',
      entity: 'broadcast',
      entityId: broadcastId,
      details: `Comunicação (${args.type}) "${title}" publicada.`,
    });

    return { broadcastId };
  },
});

export const updateBroadcastAdmin = mutation({
  args: {
    broadcastId: v.id('broadcasts'),
    title: v.optional(v.string()),
    message: v.optional(v.string()),
    active: v.optional(v.boolean()),
    priority: v.optional(v.union(v.literal('low'), v.literal('normal'), v.literal('high'))),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'broadcasts');
    const target = await ctx.db.get(args.broadcastId);
    if (!target) {
      throw new ConvexError({ code: 'NOT_FOUND', message: 'Comunicação não encontrada.' });
    }

    await ctx.db.patch(target._id, {
      title: args.title?.trim() ? cleanText(args.title, 160) : target.title,
      message: args.message?.trim() ? cleanText(args.message, 1000) : target.message,
      active: typeof args.active === 'boolean' ? args.active : target.active,
      priority: args.priority || target.priority,
      updatedAt: Date.now(),
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_UPDATE_BROADCAST',
      entity: 'broadcast',
      entityId: target._id,
      details: `Comunicação "${args.title || target.title}" atualizada.`,
    });
    return { ok: true };
  },
});

export const deleteBroadcastAdmin = mutation({
  args: { broadcastId: v.id('broadcasts') },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'broadcasts');
    const target = await ctx.db.get(args.broadcastId);
    if (!target) {
      throw new ConvexError({ code: 'NOT_FOUND', message: 'Comunicação não encontrada.' });
    }
    await ctx.db.delete(target._id);

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_DELETE_BROADCAST',
      entity: 'broadcast',
      entityId: args.broadcastId,
      details: `Comunicação "${target.title}" eliminada.`,
    });
    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Site Settings & CMS Page Texts
// ---------------------------------------------------------------------------
export const updatePageTextsAdmin = mutation({
  args: {
    pageTexts: v.record(v.string(), v.string()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'cms_texts');
    const current = await ctx.db
      .query('siteSettings')
      .withIndex('by_key', (q) => q.eq('key', 'primary'))
      .unique();
    if (!current) {
      throw new ConvexError({
        code: 'NOT_INITIALIZED',
        message: 'Configurações iniciais ainda não semeadas. Execute seed:seedReferenceData.',
      });
    }

    const merged: Record<string, string> = { ...current.pageTexts };
    for (const [k, val] of Object.entries(args.pageTexts)) {
      const cleanKey = cleanText(k, 80);
      const cleanVal = cleanText(val, 500);
      if (cleanKey && cleanVal) merged[cleanKey] = cleanVal;
    }

    await ctx.db.patch(current._id, {
      pageTexts: merged,
      updatedAt: Date.now(),
      updatedBy: authCtx.profile.name,
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_UPDATE_CMS_TEXTS',
      entity: 'site_settings',
      entityId: current._id,
      details: 'Textos editoriais das páginas atualizados.',
    });

    return { ok: true };
  },
});

export const updateSiteSettingsAdmin = mutation({
  args: {
    platformTagline: v.optional(v.string()),
    supportPhone: v.optional(v.string()),
    supportEmail: v.optional(v.string()),
    announcementBanner: v.optional(v.string()),
    autoApproveRequests: v.optional(v.boolean()),
    allowAnonymousSafetyReports: v.optional(v.boolean()),
    enableSafetyAlerts: v.optional(v.boolean()),
    maxReportsPerHour: v.optional(v.number()),
    legalLastUpdated: v.optional(v.string()),
    privacyPolicyText: v.optional(v.string()),
    termsOfUseText: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'settings');
    const current = await ctx.db
      .query('siteSettings')
      .withIndex('by_key', (q) => q.eq('key', 'primary'))
      .unique();
    if (!current) {
      throw new ConvexError({
        code: 'NOT_INITIALIZED',
        message: 'Configurações iniciais ainda não semeadas.',
      });
    }

    await ctx.db.patch(current._id, {
      platformTagline: args.platformTagline?.trim()
        ? cleanText(args.platformTagline, 180)
        : current.platformTagline,
      supportPhone: args.supportPhone?.trim()
        ? cleanText(args.supportPhone, 40)
        : current.supportPhone,
      supportEmail: args.supportEmail?.trim()
        ? cleanEmail(args.supportEmail) || current.supportEmail
        : current.supportEmail,
      announcementBanner:
        typeof args.announcementBanner === 'string'
          ? cleanText(args.announcementBanner, 220)
          : current.announcementBanner,
      autoApproveRequests:
        typeof args.autoApproveRequests === 'boolean'
          ? args.autoApproveRequests
          : current.autoApproveRequests,
      allowAnonymousSafetyReports:
        typeof args.allowAnonymousSafetyReports === 'boolean'
          ? args.allowAnonymousSafetyReports
          : current.allowAnonymousSafetyReports,
      enableSafetyAlerts:
        typeof args.enableSafetyAlerts === 'boolean'
          ? args.enableSafetyAlerts
          : current.enableSafetyAlerts,
      maxReportsPerHour:
        typeof args.maxReportsPerHour === 'number'
          ? Math.min(200, Math.max(3, Math.round(args.maxReportsPerHour)))
          : current.maxReportsPerHour,
      legalLastUpdated: args.legalLastUpdated?.trim()
        ? cleanText(args.legalLastUpdated, 60)
        : current.legalLastUpdated,
      privacyPolicyText: args.privacyPolicyText?.trim()
        ? cleanMultilineText(args.privacyPolicyText, 12000)
        : current.privacyPolicyText,
      termsOfUseText: args.termsOfUseText?.trim()
        ? cleanMultilineText(args.termsOfUseText, 12000)
        : current.termsOfUseText,
      updatedAt: Date.now(),
      updatedBy: authCtx.profile.name,
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_UPDATE_SETTINGS',
      entity: 'site_settings',
      entityId: current._id,
      details: 'Configurações gerais e regras de moderação atualizadas.',
    });

    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Paginated Audit Logs
// ---------------------------------------------------------------------------
export const listAuditLogsAdmin = query({
  args: {
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    await requireStaffPermission(ctx, 'audit_logs');
    return ctx.db
      .query('auditLogs')
      .withIndex('by_created')
      .order('desc')
      .paginate(args.paginationOpts);
  },
});
