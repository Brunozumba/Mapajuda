import { paginationOptsValidator } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import {
  approvalStatusValidator,
  entityCategoryValidator,
  socialCategoryValidator,
} from './schema';
import { mutation, query } from './lib/server';
import {
  getAuthenticatedContext,
  requireApprovedOrg,
  requireAuth,
  requireStaffPermission,
  writeAuditLog,
} from './lib/rbac';
import { enforceActionRateLimit } from './lib/rateLimit';
import { cleanEmail, cleanText } from './lib/validation';

export const getMyAccountState = query({
  args: {},
  handler: async (ctx) => {
    const authCtx = await getAuthenticatedContext(ctx);
    if (!authCtx) return null;

    const teamMembers = authCtx.organization
      ? await ctx.db
          .query('organizationMembers')
          .withIndex('by_organization', (q) => q.eq('organizationId', authCtx.organization!._id))
          .collect()
      : [];

    return {
      profile: authCtx.profile,
      organization: authCtx.organization,
      staff: authCtx.staff,
      teamMembers: teamMembers.filter((m) => m.status === 'active'),
    };
  },
});

/**
 * Links an authenticated Better Auth user to a MapaJuda profile (citizen or institutional).
 * Self-elevation to `staff` or `super_admin` is strictly rejected.
 * Institutional accounts ALWAYS start as `pending_approval` and `verified: false`.
 */
export const completeOnboardingProfile = mutation({
  args: {
    name: v.string(),
    phone: v.string(),
    role: v.union(
      v.literal('cidadao'),
      v.literal('ong'),
      v.literal('empresa'),
      v.literal('governo')
    ),
    entityType: entityCategoryValidator,
    organizationName: v.optional(v.string()),
    registrationCode: v.optional(v.string()),
    focusAreas: v.optional(v.array(socialCategoryValidator)),
    province: v.string(),
    municipality: v.string(),
    physicalAddress: v.optional(v.string()),
    hasPhysicalPoint: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new ConvexError({
        code: 'UNAUTHORIZED',
        message: 'Inicie sessão antes de completar o registo.',
      });
    }

    await enforceActionRateLimit(ctx, 'org_register', identity.subject);

    const email = cleanEmail(identity.email || '');
    const name = cleanText(args.name, 120) || cleanText(identity.name, 120);
    const phone = cleanText(args.phone, 40);
    const province = cleanText(args.province, 80);
    const municipality = cleanText(args.municipality, 80);

    if (!name || !email || province.length < 2 || municipality.length < 2) {
      throw new ConvexError({
        code: 'INVALID_INPUT',
        message: 'Nome, e-mail, província e município válidos são obrigatórios.',
      });
    }

    const existing = await ctx.db
      .query('usersProfile')
      .withIndex('by_auth_user_id', (q) => q.eq('authUserId', identity.subject))
      .unique();

    if (existing) {
      return { profileId: existing._id, alreadyExists: true };
    }

    const now = Date.now();
    const bootstrapAdminEmail = cleanEmail(process.env.INITIAL_SUPER_ADMIN_EMAIL || '');
    const existingSuperAdmins = await ctx.db
      .query('usersProfile')
      .withIndex('by_role', (q) => q.eq('role', 'super_admin'))
      .take(1);

    const isInitialBootstrapAdmin =
      Boolean(bootstrapAdminEmail) &&
      email === bootstrapAdminEmail &&
      existingSuperAdmins.length === 0;

    if (!isInitialBootstrapAdmin && args.role !== 'cidadao') {
      const orgNameCheck = cleanText(args.organizationName, 140);
      if (orgNameCheck.length < 2) {
        throw new ConvexError({
          code: 'INVALID_INPUT',
          message: 'O nome oficial da organização é obrigatório para contas institucionais.',
        });
      }
    }

    const assignedRole = isInitialBootstrapAdmin ? 'super_admin' : args.role;
    const profileId = await ctx.db.insert('usersProfile', {
      authUserId: identity.subject,
      email,
      name,
      phone: phone || undefined,
      role: assignedRole,
      entityType: isInitialBootstrapAdmin ? 'outro' : args.entityType,
      province,
      municipality,
      moderationStatus: 'active',
      createdAt: now,
      updatedAt: now,
    });

    let organizationId = undefined;
    if (!isInitialBootstrapAdmin && args.role !== 'cidadao') {
      const orgName = cleanText(args.organizationName, 140);
      organizationId = await ctx.db.insert('organizations', {
        ownerUserId: profileId,
        organizationName: orgName,
        entityType: args.entityType,
        registrationCode: cleanText(args.registrationCode, 80) || undefined,
        focusAreas: (args.focusAreas || []).slice(0, 6),
        province,
        municipality,
        physicalAddress: cleanText(args.physicalAddress, 180) || undefined,
        hasPhysicalPoint: Boolean(args.hasPhysicalPoint),
        phone: phone || '+244',
        email,
        approvalStatus: 'pending_approval',
        verified: false,
        documentAttachmentIds: [],
        createdAt: now,
        updatedAt: now,
      });
    }

    await writeAuditLog(ctx, {
      actorUserId: profileId,
      actorName: name,
      actorRole: assignedRole,
      action: isInitialBootstrapAdmin ? 'BOOTSTRAP_SUPER_ADMIN' : 'REGISTER_PROFILE',
      entity: organizationId ? 'organization' : 'users_profile',
      entityId: organizationId || profileId,
      details: isInitialBootstrapAdmin
        ? `Super Admin inicial configurado via INITIAL_SUPER_ADMIN_EMAIL.`
        : `Nova conta (${assignedRole}) registada em ${municipality}, ${province}.`,
      outcome: 'success',
    });

    return { profileId, organizationId, alreadyExists: false };
  },
});

/**
 * Allows an authenticated organization (even while `pending_approval`) to attach
 * verified institutional documentation (`organization_doc` in R2) for admin review.
 */
export const submitOrganizationDocument = mutation({
  args: {
    attachmentId: v.id('attachments'),
    registrationCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireAuth(ctx);
    if (!authCtx.organization) {
      throw new ConvexError({
        code: 'FORBIDDEN',
        message: 'Apenas contas institucionais podem submeter documentação.',
      });
    }

    const attachment = await ctx.db.get(args.attachmentId);
    if (
      !attachment ||
      attachment.linkedEntityType !== 'organization_doc' ||
      attachment.linkedEntityId !== authCtx.organization._id ||
      attachment.status === 'rejected' ||
      attachment.status === 'deleted'
    ) {
      throw new ConvexError({
        code: 'INVALID_ATTACHMENT',
        message: 'Documento institucional inválido ou não associado a esta organização.',
      });
    }

    const existingDocs = authCtx.organization.documentAttachmentIds || [];
    const nextDocs = existingDocs.includes(attachment._id)
      ? existingDocs
      : [...existingDocs, attachment._id].slice(0, 10);

    await ctx.db.patch(authCtx.organization._id, {
      documentAttachmentIds: nextDocs,
      registrationCode:
        cleanText(args.registrationCode, 80) || authCtx.organization.registrationCode,
      updatedAt: Date.now(),
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.organization.organizationName,
      actorRole: authCtx.profile.role,
      action: 'ORG_SUBMIT_DOCUMENT',
      entity: 'organization',
      entityId: authCtx.organization._id,
      details: `Documentação institucional (${attachment.kind}) submetida para revisão.`,
      outcome: 'success',
    });

    return { ok: true, documentCount: nextDocs.length };
  },
});

export const listPublicVerified = query({
  args: {},
  handler: async (ctx) => {
    const approved = await ctx.db
      .query('organizations')
      .withIndex('by_approval_status', (q) => q.eq('approvalStatus', 'approved'))
      .collect();

    return approved
      .filter((org) => org.verified)
      .map((org) => ({
        id: org._id,
        name: org.organizationName,
        entityType: org.entityType,
        focusAreas: org.focusAreas,
        province: org.province,
        municipality: org.municipality,
        hasPhysicalPoint: org.hasPhysicalPoint,
        verified: org.verified,
        createdAt: new Date(org.createdAt).toISOString(),
      }));
  },
});

export const getOrganizationDashboard = query({
  args: {},
  handler: async (ctx) => {
    const { organization } = await requireApprovedOrg(ctx);

    const [assignedCases, teamMembers, campaigns] = await Promise.all([
      ctx.db
        .query('helpRequests')
        .withIndex('by_assigned_org', (q) => q.eq('assignedOrgId', organization._id))
        .order('desc')
        .take(100),
      ctx.db
        .query('organizationMembers')
        .withIndex('by_organization', (q) => q.eq('organizationId', organization._id))
        .collect(),
      ctx.db
        .query('campaigns')
        .withIndex('by_organization', (q) => q.eq('organizationId', organization._id))
        .order('desc')
        .take(50),
    ]);

    return {
      organization,
      assignedCases: assignedCases.map((doc) => ({
        id: doc._id,
        category: doc.category,
        safeDisplayName: doc.safeDisplayName,
        urgency: doc.urgency,
        status: doc.status,
        province: doc.province,
        municipality: doc.municipality,
        neighborhood: doc.neighborhood,
        householdTotal: doc.householdTotal,
        needs: doc.needs,
        notes: doc.notes,
        privateContactPhone: doc.privateContactPhone,
        resolutionSummary: doc.resolutionSummary,
        createdAt: new Date(doc.createdAt).toISOString(),
      })),
      teamMembers: teamMembers.filter((m) => m.status === 'active'),
      campaigns,
    };
  },
});

/**
 * Returns chronological activity history for cases assigned to the approved organization.
 */
export const listOrganizationActivityHistory = query({
  args: {},
  handler: async (ctx) => {
    const { organization } = await requireApprovedOrg(ctx);
    const assignments = await ctx.db
      .query('requestAssignments')
      .withIndex('by_organization_status', (q) => q.eq('organizationId', organization._id))
      .order('desc')
      .take(50);

    const uniqueRequestIds = Array.from(new Set(assignments.map((a) => a.requestId)));
    const historyLists = await Promise.all(
      uniqueRequestIds.map((requestId) =>
        ctx.db
          .query('requestActivityHistory')
          .withIndex('by_request_created', (q) => q.eq('requestId', requestId))
          .order('desc')
          .take(15)
      )
    );

    return historyLists
      .flat()
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 100);
  },
});

export const addTeamMember = mutation({
  args: {
    name: v.string(),
    email: v.string(),
    roleTitle: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { authCtx, organization } = await requireApprovedOrg(ctx);
    const name = cleanText(args.name, 100);
    const email = cleanEmail(args.email);
    const roleTitle = cleanText(args.roleTitle, 80) || 'Colaborador de Campo';
    if (!name || !email) {
      throw new ConvexError({
        code: 'INVALID_INPUT',
        message: 'Informe o nome e o e-mail válido do colaborador.',
      });
    }

    const memberId = await ctx.db.insert('organizationMembers', {
      organizationId: organization._id,
      name,
      email,
      roleTitle,
      status: 'active',
      addedBy: authCtx.profile.name,
      addedAt: Date.now(),
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: organization.organizationName,
      actorRole: authCtx.profile.role,
      action: 'ORG_ADD_TEAM_MEMBER',
      entity: 'organization',
      entityId: organization._id,
      details: `Colaborador ${name} (${roleTitle}) adicionado à equipa.`,
      outcome: 'success',
    });

    return { memberId };
  },
});

export const removeTeamMember = mutation({
  args: {
    memberId: v.id('organizationMembers'),
  },
  handler: async (ctx, args) => {
    const { authCtx, organization } = await requireApprovedOrg(ctx);
    const member = await ctx.db.get(args.memberId);
    if (!member || member.organizationId !== organization._id) {
      throw new ConvexError({ code: 'NOT_FOUND', message: 'Colaborador não encontrado.' });
    }

    await ctx.db.patch(member._id, { status: 'removed' });
    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: organization.organizationName,
      actorRole: authCtx.profile.role,
      action: 'ORG_REMOVE_TEAM_MEMBER',
      entity: 'organization',
      entityId: organization._id,
      details: `Colaborador ${member.name} removido da equipa.`,
      outcome: 'success',
    });

    return { ok: true };
  },
});

export const adminListOrganizations = query({
  args: {
    paginationOpts: paginationOptsValidator,
    approvalStatus: v.optional(approvalStatusValidator),
  },
  handler: async (ctx, args) => {
    await requireStaffPermission(ctx, 'accounts');
    const baseQuery = args.approvalStatus
      ? ctx.db
          .query('organizations')
          .withIndex('by_approval_status', (q) => q.eq('approvalStatus', args.approvalStatus!))
      : ctx.db.query('organizations');

    return baseQuery.order('desc').paginate(args.paginationOpts);
  },
});

export const adminReviewOrganization = mutation({
  args: {
    organizationId: v.id('organizations'),
    approvalStatus: approvalStatusValidator,
    rejectionReason: v.optional(v.string()),
    centerLat: v.optional(v.number()),
    centerLng: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'accounts');
    await enforceActionRateLimit(ctx, 'admin_op', authCtx.profile._id);

    const org = await ctx.db.get(args.organizationId);
    if (!org) {
      throw new ConvexError({ code: 'NOT_FOUND', message: 'Organização não encontrada.' });
    }

    const now = Date.now();
    const isApproved = args.approvalStatus === 'approved';
    await ctx.db.patch(org._id, {
      approvalStatus: args.approvalStatus,
      verified: isApproved,
      approvedAt: isApproved ? now : undefined,
      approvedBy: isApproved ? authCtx.profile.name : undefined,
      rejectionReason:
        args.approvalStatus === 'rejected' ? cleanText(args.rejectionReason, 300) : undefined,
      updatedAt: now,
    });

    const existingPoints = await ctx.db
      .query('distributionPoints')
      .withIndex('by_organization', (q) => q.eq('organizationId', org._id))
      .collect();

    if (isApproved && org.hasPhysicalPoint && existingPoints.length === 0) {
      await ctx.db.insert('distributionPoints', {
        category: org.focusAreas[0] || 'alimentacao',
        organizationId: org._id,
        organizationName: org.organizationName,
        verifiedEntity: true,
        name: `Ponto Oficial — ${org.organizationName}`,
        supportType: 'Entidade Verificada · Atendimento e recolha de donativos',
        province: org.province,
        municipality: org.municipality,
        addressApprox: org.physicalAddress || `${org.municipality}, ${org.province}`,
        lat: args.centerLat ?? -8.8383,
        lng: args.centerLng ?? 13.2344,
        daysOfWeek: 'Segunda a Sábado',
        operatingHours: '08h30 – 16h30',
        capacityPerDay: '150 atendimentos / dia',
        isOpenToday: true,
        isOpenNow: true,
        contactPhone: org.phone,
        instructions: 'Entidade verificada no MapaJuda Angola. Atendimento presencial gratuito.',
        createdAt: now,
        updatedAt: now,
      });
    } else if (args.approvalStatus === 'rejected' && existingPoints.length > 0) {
      for (const pt of existingPoints) {
        await ctx.db.delete(pt._id);
      }
    }

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: isApproved ? 'ADMIN_APPROVE_ORG' : 'ADMIN_REVIEW_ORG',
      entity: 'organization',
      entityId: org._id,
      details: `Organização "${org.organizationName}" definida como ${args.approvalStatus}.`,
      outcome: 'success',
    });

    return { ok: true, approvalStatus: args.approvalStatus };
  },
});
