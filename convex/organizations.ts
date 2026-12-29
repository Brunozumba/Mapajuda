import { ConvexError, v } from 'convex/values';
import {
  approvalStatusValidator,
  entityCategoryValidator,
  socialCategoryValidator,
} from './schema';
import { mutation, query } from './lib/server';
import {
  getAuthenticatedContext,
  requireApprovedOrganization,
  requireStaffPermission,
  writeAuditLog,
} from './lib/rbac';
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

    const email = cleanEmail(identity.email || '');
    const name = cleanText(args.name, 120) || cleanText(identity.name, 120);
    const phone = cleanText(args.phone, 40);
    if (!name || !email) {
      throw new ConvexError({
        code: 'BAD_REQUEST',
        message: 'Nome e e-mail válidos são obrigatórios.',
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
    const province = cleanText(args.province, 80) || 'Luanda';
    const municipality = cleanText(args.municipality, 80) || province;

    const bootstrapAdminEmail = cleanEmail(process.env.INITIAL_SUPER_ADMIN_EMAIL || '');
    const existingSuperAdmins = await ctx.db
      .query('usersProfile')
      .withIndex('by_role', (q) => q.eq('role', 'super_admin'))
      .take(1);

    const isInitialBootstrapAdmin =
      Boolean(bootstrapAdminEmail) &&
      email === bootstrapAdminEmail &&
      existingSuperAdmins.length === 0;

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
      const orgName = cleanText(args.organizationName, 140) || name;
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
    });

    return { profileId, organizationId, alreadyExists: false };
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
    const { organization } = await requireApprovedOrganization(ctx);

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

export const addTeamMember = mutation({
  args: {
    name: v.string(),
    email: v.string(),
    roleTitle: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { authCtx, organization } = await requireApprovedOrganization(ctx);
    const name = cleanText(args.name, 100);
    const email = cleanEmail(args.email);
    const roleTitle = cleanText(args.roleTitle, 80) || 'Colaborador de Campo';
    if (!name || !email) {
      throw new ConvexError({
        code: 'BAD_REQUEST',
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
    });

    return { memberId };
  },
});

export const removeTeamMember = mutation({
  args: {
    memberId: v.id('organizationMembers'),
  },
  handler: async (ctx, args) => {
    const { authCtx, organization } = await requireApprovedOrganization(ctx);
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
    });

    return { ok: true };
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
    });

    return { ok: true, approvalStatus: args.approvalStatus };
  },
});
