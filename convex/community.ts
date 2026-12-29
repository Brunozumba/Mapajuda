import { ConvexError, v } from 'convex/values';
import { socialCategoryValidator } from './schema';
import { mutation, query } from './lib/server';
import {
  hasStaffPermission,
  requireApprovedOrganization,
  requireAuthenticatedContext,
  requireStaffPermission,
  writeAuditLog,
} from './lib/rbac';
import { enforceRateLimit } from './lib/rateLimit';
import {
  clampAngolaLat,
  clampAngolaLng,
  cleanEmail,
  cleanOptionalHttpsUrl,
  cleanText,
  sha256Hex,
} from './lib/validation';

// ---------------------------------------------------------------------------
// Distribution / Support Points
// ---------------------------------------------------------------------------
export const listDistributionPoints = query({
  args: {
    province: v.optional(v.string()),
    category: v.optional(socialCategoryValidator),
  },
  handler: async (ctx, args) => {
    const docs = args.province
      ? await ctx.db
          .query('distributionPoints')
          .withIndex('by_province', (q) => q.eq('province', args.province!))
          .collect()
      : args.category
      ? await ctx.db
          .query('distributionPoints')
          .withIndex('by_category', (q) => q.eq('category', args.category!))
          .collect()
      : await ctx.db.query('distributionPoints').order('desc').take(300);

    return docs.filter((pt) => {
      if (args.province && pt.province !== args.province) return false;
      if (args.category && pt.category !== args.category) return false;
      return true;
    });
  },
});

export const createSupportPoint = mutation({
  args: {
    category: socialCategoryValidator,
    name: v.string(),
    organizationName: v.optional(v.string()),
    supportType: v.optional(v.string()),
    province: v.string(),
    municipality: v.string(),
    addressApprox: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    daysOfWeek: v.optional(v.string()),
    operatingHours: v.optional(v.string()),
    capacityPerDay: v.optional(v.string()),
    contactPhone: v.optional(v.string()),
    instructions: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireAuthenticatedContext(ctx);
    const isStaffAllowed = hasStaffPermission(authCtx, 'points');
    const isApprovedOrg = Boolean(
      authCtx.organization &&
        authCtx.organization.approvalStatus === 'approved' &&
        authCtx.organization.verified
    );

    if (!isStaffAllowed && !isApprovedOrg) {
      throw new ConvexError({
        code: 'FORBIDDEN',
        message:
          'Apenas organizações aprovadas ou administradores podem publicar pontos de apoio.',
      });
    }

    const name = cleanText(args.name, 140);
    if (!name) {
      throw new ConvexError({
        code: 'BAD_REQUEST',
        message: 'Nome do ponto de apoio é obrigatório.',
      });
    }

    const now = Date.now();
    const orgName =
      authCtx.organization?.organizationName ||
      cleanText(args.organizationName, 140) ||
      'Rede MapaJuda Angola';

    const pointId = await ctx.db.insert('distributionPoints', {
      category: args.category,
      organizationId: authCtx.organization?._id,
      organizationName: orgName,
      verifiedEntity: isApprovedOrg || isStaffAllowed,
      name,
      supportType: cleanText(args.supportType, 180) || 'Apoio social gratuito',
      province: cleanText(args.province, 80) || 'Luanda',
      municipality: cleanText(args.municipality, 80) || 'Luanda',
      addressApprox: cleanText(args.addressApprox, 180) || 'Zona comunitária',
      lat: clampAngolaLat(args.lat, -8.8383),
      lng: clampAngolaLng(args.lng, 13.2344),
      daysOfWeek: cleanText(args.daysOfWeek, 80) || 'Segunda a Sábado',
      operatingHours: cleanText(args.operatingHours, 60) || '08h00 – 16h30',
      capacityPerDay: cleanText(args.capacityPerDay, 60) || 'Aberto à comunidade',
      isOpenToday: true,
      isOpenNow: true,
      contactPhone: cleanText(args.contactPhone, 40) || '+244 923 410 220',
      instructions: cleanText(args.instructions, 300) || 'Atendimento gratuito por ordem de chegada.',
      createdAt: now,
      updatedAt: now,
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: orgName,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'CREATE_SUPPORT_POINT',
      entity: 'distribution_point',
      entityId: pointId,
      details: `Ponto de apoio "${name}" criado.`,
    });

    return { pointId };
  },
});

export const adminUpdateSupportPoint = mutation({
  args: {
    pointId: v.id('distributionPoints'),
    name: v.optional(v.string()),
    organizationName: v.optional(v.string()),
    supportType: v.optional(v.string()),
    operatingHours: v.optional(v.string()),
    daysOfWeek: v.optional(v.string()),
    province: v.optional(v.string()),
    municipality: v.optional(v.string()),
    isOpenNow: v.optional(v.boolean()),
    isOpenToday: v.optional(v.boolean()),
    verifiedEntity: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'points');
    const pt = await ctx.db.get(args.pointId);
    if (!pt) throw new ConvexError({ code: 'NOT_FOUND', message: 'Ponto de apoio não encontrado.' });

    await ctx.db.patch(pt._id, {
      name: args.name?.trim() ? cleanText(args.name, 140) : pt.name,
      organizationName: args.organizationName?.trim()
        ? cleanText(args.organizationName, 140)
        : pt.organizationName,
      supportType: args.supportType?.trim() ? cleanText(args.supportType, 180) : pt.supportType,
      operatingHours: args.operatingHours?.trim()
        ? cleanText(args.operatingHours, 60)
        : pt.operatingHours,
      daysOfWeek: args.daysOfWeek?.trim() ? cleanText(args.daysOfWeek, 80) : pt.daysOfWeek,
      province: args.province?.trim() ? cleanText(args.province, 80) : pt.province,
      municipality: args.municipality?.trim() ? cleanText(args.municipality, 80) : pt.municipality,
      isOpenNow: typeof args.isOpenNow === 'boolean' ? args.isOpenNow : pt.isOpenNow,
      isOpenToday: typeof args.isOpenToday === 'boolean' ? args.isOpenToday : pt.isOpenToday,
      verifiedEntity:
        typeof args.verifiedEntity === 'boolean' ? args.verifiedEntity : pt.verifiedEntity,
      updatedAt: Date.now(),
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_UPDATE_POINT',
      entity: 'distribution_point',
      entityId: pt._id,
      details: `Ponto de apoio "${args.name || pt.name}" atualizado.`,
    });

    return { ok: true };
  },
});

export const adminDeleteSupportPoint = mutation({
  args: { pointId: v.id('distributionPoints') },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'points');
    const pt = await ctx.db.get(args.pointId);
    if (!pt) throw new ConvexError({ code: 'NOT_FOUND', message: 'Ponto de apoio não encontrado.' });
    await ctx.db.delete(pt._id);

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_DELETE_POINT',
      entity: 'distribution_point',
      entityId: args.pointId,
      details: `Ponto de apoio "${pt.name}" eliminado.`,
    });
    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Campaigns
// ---------------------------------------------------------------------------
export const listCampaigns = query({
  args: {
    status: v.optional(v.union(v.literal('active'), v.literal('paused'), v.literal('completed'))),
  },
  handler: async (ctx, args) => {
    if (args.status) {
      return ctx.db
        .query('campaigns')
        .withIndex('by_status_created', (q) => q.eq('status', args.status!))
        .order('desc')
        .take(150);
    }
    return ctx.db.query('campaigns').order('desc').take(150);
  },
});

export const createCampaign = mutation({
  args: {
    category: socialCategoryValidator,
    title: v.string(),
    description: v.string(),
    province: v.string(),
    municipality: v.string(),
    collectionPoint: v.optional(v.string()),
    financialGoal: v.number(),
    foodGoalUnits: v.number(),
    foodUnitLabel: v.optional(v.string()),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
    expectedBeneficiaries: v.optional(v.number()),
    coverAttachmentId: v.optional(v.id('attachments')),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireAuthenticatedContext(ctx);
    const isStaffAllowed = hasStaffPermission(authCtx, 'campaigns');
    const isApprovedOrg = Boolean(
      authCtx.organization &&
        authCtx.organization.approvalStatus === 'approved' &&
        authCtx.organization.verified
    );

    if (!isStaffAllowed && !isApprovedOrg) {
      throw new ConvexError({
        code: 'ORG_PENDING_APPROVAL',
        message:
          'Apenas organizações aprovadas pela administração podem publicar campanhas oficiais.',
      });
    }

    const title = cleanText(args.title, 140);
    const description = cleanText(args.description, 1000);
    if (!title || !description) {
      throw new ConvexError({
        code: 'BAD_REQUEST',
        message: 'Título e descrição da campanha são obrigatórios.',
      });
    }

    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const orgName = authCtx.organization?.organizationName || authCtx.profile.name;

    const campaignId = await ctx.db.insert('campaigns', {
      category: args.category,
      organizationId: authCtx.organization?._id,
      createdByUserId: authCtx.profile._id,
      organizationName: orgName,
      title,
      description,
      coverAttachmentId: args.coverAttachmentId,
      financialGoal: Math.min(500_000_000, Math.max(0, Math.round(args.financialGoal))),
      financialRaised: 0,
      foodGoalUnits: Math.min(100_000, Math.max(0, Math.round(args.foodGoalUnits))),
      foodRaisedUnits: 0,
      foodUnitLabel: cleanText(args.foodUnitLabel, 40) || 'kits solidários',
      currency: 'AOA',
      startDate: cleanText(args.startDate, 20) || today,
      endDate: cleanText(args.endDate, 20) || '2026-12-31',
      province: cleanText(args.province, 80) || authCtx.profile.province || 'Luanda',
      municipality: cleanText(args.municipality, 80) || authCtx.profile.municipality || 'Luanda',
      collectionPoint: cleanText(args.collectionPoint, 180) || undefined,
      lat: clampAngolaLat(args.lat, -8.8383),
      lng: clampAngolaLng(args.lng, 13.2344),
      expectedBeneficiaries: Math.min(100_000, Math.max(1, Math.round(args.expectedBeneficiaries ?? 100))),
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: orgName,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'CREATE_CAMPAIGN',
      entity: 'campaign',
      entityId: campaignId,
      details: `Campanha "${title}" criada.`,
    });

    return { campaignId };
  },
});

export const adminUpdateCampaign = mutation({
  args: {
    campaignId: v.id('campaigns'),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    status: v.optional(v.union(v.literal('active'), v.literal('paused'), v.literal('completed'))),
    province: v.optional(v.string()),
    municipality: v.optional(v.string()),
    financialGoal: v.optional(v.number()),
    foodGoalUnits: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'campaigns');
    const camp = await ctx.db.get(args.campaignId);
    if (!camp) throw new ConvexError({ code: 'NOT_FOUND', message: 'Campanha não encontrada.' });

    await ctx.db.patch(camp._id, {
      title: args.title?.trim() ? cleanText(args.title, 140) : camp.title,
      description:
        typeof args.description === 'string' ? cleanText(args.description, 1000) : camp.description,
      status: args.status || camp.status,
      province: args.province?.trim() ? cleanText(args.province, 80) : camp.province,
      municipality: args.municipality?.trim() ? cleanText(args.municipality, 80) : camp.municipality,
      financialGoal:
        typeof args.financialGoal === 'number' && args.financialGoal >= 0
          ? args.financialGoal
          : camp.financialGoal,
      foodGoalUnits:
        typeof args.foodGoalUnits === 'number' && args.foodGoalUnits >= 0
          ? args.foodGoalUnits
          : camp.foodGoalUnits,
      updatedAt: Date.now(),
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_UPDATE_CAMPAIGN',
      entity: 'campaign',
      entityId: camp._id,
      details: `Campanha "${args.title || camp.title}" atualizada.`,
    });
    return { ok: true };
  },
});

export const adminDeleteCampaign = mutation({
  args: { campaignId: v.id('campaigns') },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'campaigns');
    const camp = await ctx.db.get(args.campaignId);
    if (!camp) throw new ConvexError({ code: 'NOT_FOUND', message: 'Campanha não encontrada.' });
    await ctx.db.delete(camp._id);

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_DELETE_CAMPAIGN',
      entity: 'campaign',
      entityId: args.campaignId,
      details: `Campanha "${camp.title}" eliminada.`,
    });
    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Help Groups
// ---------------------------------------------------------------------------
export const listHelpGroups = query({
  args: {},
  handler: async (ctx) => {
    return ctx.db.query('helpGroups').order('desc').take(150);
  },
});

export const createHelpGroup = mutation({
  args: {
    category: socialCategoryValidator,
    name: v.string(),
    description: v.string(),
    province: v.string(),
    municipality: v.string(),
    meetingPoint: v.optional(v.string()),
    itemsCollecting: v.array(v.string()),
    whatsappLink: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireAuthenticatedContext(ctx);
    const name = cleanText(args.name, 140);
    const description = cleanText(args.description, 800);
    if (!name || !description) {
      throw new ConvexError({
        code: 'BAD_REQUEST',
        message: 'Nome e descrição do grupo são obrigatórios.',
      });
    }

    const now = Date.now();
    const items = args.itemsCollecting.map((i) => cleanText(i, 60)).filter(Boolean).slice(0, 8);
    const groupId = await ctx.db.insert('helpGroups', {
      category: args.category,
      createdByUserId: authCtx.profile._id,
      name,
      description,
      organizerName: authCtx.organization?.organizationName || authCtx.profile.name,
      organizerRole: authCtx.profile.role,
      province: cleanText(args.province, 80) || authCtx.profile.province || 'Luanda',
      municipality: cleanText(args.municipality, 80) || authCtx.profile.municipality || 'Luanda',
      meetingPoint: cleanText(args.meetingPoint, 180) || 'Ponto de recolha a combinar no grupo',
      itemsCollecting: items.length > 0 ? items : ['Donativos essenciais'],
      whatsappLink: cleanOptionalHttpsUrl(args.whatsappLink),
      membersCount: 1,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.profile.role,
      action: 'CREATE_HELP_GROUP',
      entity: 'help_group',
      entityId: groupId,
      details: `Grupo comunitário "${name}" criado.`,
    });

    return { groupId };
  },
});

export const joinHelpGroup = mutation({
  args: {
    groupId: v.id('helpGroups'),
    clientFingerprint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const hash = (
      await sha256Hex(`join:${args.groupId}:${cleanText(args.clientFingerprint, 80) || 'anon'}`)
    ).slice(0, 24);
    await enforceRateLimit(ctx, {
      bucketKey: `join_group:${hash}`,
      limit: 1,
      windowMs: 24 * 60 * 60 * 1000,
      errorMessage: 'A sua participação neste grupo já foi registada.',
    });

    const grp = await ctx.db.get(args.groupId);
    if (!grp) throw new ConvexError({ code: 'NOT_FOUND', message: 'Grupo não encontrado.' });

    const nextCount = grp.membersCount + 1;
    await ctx.db.patch(grp._id, { membersCount: nextCount, updatedAt: Date.now() });
    return { membersCount: nextCount };
  },
});

export const adminUpdateHelpGroup = mutation({
  args: {
    groupId: v.id('helpGroups'),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    meetingPoint: v.optional(v.string()),
    province: v.optional(v.string()),
    municipality: v.optional(v.string()),
    status: v.optional(v.union(v.literal('active'), v.literal('paused'))),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'campaigns');
    const grp = await ctx.db.get(args.groupId);
    if (!grp) throw new ConvexError({ code: 'NOT_FOUND', message: 'Grupo não encontrado.' });

    await ctx.db.patch(grp._id, {
      name: args.name?.trim() ? cleanText(args.name, 140) : grp.name,
      description:
        typeof args.description === 'string' ? cleanText(args.description, 800) : grp.description,
      meetingPoint: args.meetingPoint?.trim() ? cleanText(args.meetingPoint, 180) : grp.meetingPoint,
      province: args.province?.trim() ? cleanText(args.province, 80) : grp.province,
      municipality: args.municipality?.trim() ? cleanText(args.municipality, 80) : grp.municipality,
      status: args.status || grp.status,
      updatedAt: Date.now(),
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_UPDATE_GROUP',
      entity: 'help_group',
      entityId: grp._id,
      details: `Grupo "${args.name || grp.name}" atualizado.`,
    });
    return { ok: true };
  },
});

export const adminDeleteHelpGroup = mutation({
  args: { groupId: v.id('helpGroups') },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'campaigns');
    const grp = await ctx.db.get(args.groupId);
    if (!grp) throw new ConvexError({ code: 'NOT_FOUND', message: 'Grupo não encontrado.' });
    await ctx.db.delete(grp._id);

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_DELETE_GROUP',
      entity: 'help_group',
      entityId: args.groupId,
      details: `Grupo "${grp.name}" eliminado.`,
    });
    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Donations (Pledges vs Verified Paid — fixes unverified auto-paid audit bug)
// ---------------------------------------------------------------------------
export const listPublicDonations = query({
  args: {},
  handler: async (ctx) => {
    const docs = await ctx.db.query('donations').order('desc').take(100);
    return docs.map((d) => ({
      id: d._id,
      donorName: d.isAnonymous ? 'Doador Anónimo' : d.donorName,
      campaignId: d.campaignId,
      campaignTitle: d.campaignTitle,
      type: d.type,
      amount: d.amount,
      currency: d.currency,
      foodDescription: d.foodDescription,
      paymentMethod: d.paymentMethod,
      transactionReference: d.transactionReference,
      status: d.status,
      createdAt: new Date(d.createdAt).toISOString(),
    }));
  },
});

export const createDonationPledge = mutation({
  args: {
    donorName: v.optional(v.string()),
    donorEmail: v.optional(v.string()),
    isAnonymous: v.optional(v.boolean()),
    campaignId: v.optional(v.id('campaigns')),
    campaignTitle: v.optional(v.string()),
    organizationId: v.optional(v.id('organizations')),
    type: v.union(
      v.literal('financial'),
      v.literal('food'),
      v.literal('hygiene'),
      v.literal('logistics')
    ),
    amount: v.optional(v.number()),
    currency: v.optional(v.string()),
    foodDescription: v.optional(v.string()),
    paymentMethod: v.union(
      v.literal('multicaixa_express'),
      v.literal('multicaixa_ref'),
      v.literal('bank_transfer'),
      v.literal('mpesa'),
      v.literal('card'),
      v.literal('in_kind')
    ),
    clientFingerprint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const hash = (await sha256Hex(`don:${cleanText(args.clientFingerprint, 80) || 'anon'}`)).slice(
      0,
      24
    );
    await enforceRateLimit(ctx, {
      bucketKey: `donation_pledge:${hash}`,
      limit: 10,
      windowMs: 60 * 60 * 1000,
    });

    const isAnonymous = Boolean(args.isAnonymous);
    const safeAmount =
      typeof args.amount === 'number' && Number.isFinite(args.amount) && args.amount > 0
        ? Math.min(500_000_000, Math.round(args.amount))
        : undefined;

    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    const refNumber = Array.from(bytes)
      .map((b) => (b % 10).toString())
      .join('')
      .padEnd(6, '0')
      .slice(0, 6);

    const donationId = await ctx.db.insert('donations', {
      donorName: isAnonymous ? 'Doador Anónimo' : cleanText(args.donorName, 100) || 'Doador Solidário',
      donorEmailPrivate: cleanEmail(args.donorEmail) || undefined,
      isAnonymous,
      campaignId: args.campaignId,
      campaignTitle: cleanText(args.campaignTitle, 160) || undefined,
      organizationId: args.organizationId,
      type: args.type,
      amount: safeAmount,
      currency: cleanText(args.currency, 8) || 'AOA',
      foodDescription: cleanText(args.foodDescription, 240) || undefined,
      paymentMethod: args.paymentMethod,
      transactionReference: `MJ-AO-${refNumber}`,
      status: 'pledged',
      createdAt: Date.now(),
    });

    return { donationId, status: 'pledged', transactionReference: `MJ-AO-${refNumber}` };
  },
});

export const adminVerifyDonation = mutation({
  args: {
    donationId: v.id('donations'),
    status: v.union(v.literal('verified_paid'), v.literal('cancelled')),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'campaigns');
    const donation = await ctx.db.get(args.donationId);
    if (!donation) throw new ConvexError({ code: 'NOT_FOUND', message: 'Donativo não encontrado.' });

    const prevStatus = donation.status;
    await ctx.db.patch(donation._id, {
      status: args.status,
      verifiedBy: authCtx.profile.name,
    });

    if (
      prevStatus !== 'verified_paid' &&
      args.status === 'verified_paid' &&
      donation.campaignId &&
      donation.amount
    ) {
      const campaign = await ctx.db.get(donation.campaignId);
      if (campaign) {
        await ctx.db.patch(campaign._id, {
          financialRaised: campaign.financialRaised + donation.amount,
          updatedAt: Date.now(),
        });
      }
    }

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_VERIFY_DONATION',
      entity: 'donation',
      entityId: donation._id,
      details: `Donativo ${donation.transactionReference} marcado como ${args.status}.`,
    });

    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Surpluses (Authenticated creation + Approved Org reservation)
// ---------------------------------------------------------------------------
export const listSurpluses = query({
  args: {},
  handler: async (ctx) => {
    return ctx.db.query('surpluses').order('desc').take(150);
  },
});

export const createSurplus = mutation({
  args: {
    category: socialCategoryValidator,
    companyName: v.string(),
    companyType: v.union(
      v.literal('supermarket'),
      v.literal('restaurant'),
      v.literal('hotel'),
      v.literal('bakery'),
      v.literal('producer'),
      v.literal('distributor'),
      v.literal('logistics')
    ),
    title: v.string(),
    description: v.optional(v.string()),
    quantity: v.number(),
    unit: v.union(
      v.literal('kg'),
      v.literal('refeicoes'),
      v.literal('caixas'),
      v.literal('litros'),
      v.literal('unidades')
    ),
    expiryDate: v.string(),
    storageRequirement: v.union(
      v.literal('ambiente'),
      v.literal('refrigerado'),
      v.literal('congelado')
    ),
    pickupWindow: v.string(),
    province: v.string(),
    municipality: v.string(),
    address: v.string(),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireAuthenticatedContext(ctx);
    const now = Date.now();
    const surplusId = await ctx.db.insert('surpluses', {
      category: args.category,
      companyName: cleanText(args.companyName, 120) || authCtx.profile.name,
      companyType: args.companyType,
      title: cleanText(args.title, 140) || 'Doação de bens essenciais',
      description: cleanText(args.description, 320),
      quantity: Math.max(1, Math.round(args.quantity)),
      unit: args.unit,
      expiryDate: cleanText(args.expiryDate, 40),
      storageRequirement: args.storageRequirement,
      pickupWindow: cleanText(args.pickupWindow, 80) || 'Hoje, 09:00 - 17:00',
      country: 'Angola',
      province: cleanText(args.province, 80) || 'Luanda',
      municipality: cleanText(args.municipality, 80) || 'Luanda',
      address: cleanText(args.address, 180) || 'Centro Urbano',
      lat: clampAngolaLat(args.lat, -8.8383),
      lng: clampAngolaLng(args.lng, 13.2344),
      status: 'available',
      createdAt: now,
      updatedAt: now,
    });
    return { surplusId };
  },
});

export const reserveSurplus = mutation({
  args: { surplusId: v.id('surpluses') },
  handler: async (ctx, args) => {
    const { authCtx, organization } = await requireApprovedOrganization(ctx);
    const target = await ctx.db.get(args.surplusId);
    if (!target) throw new ConvexError({ code: 'NOT_FOUND', message: 'Lote não encontrado.' });
    if (target.status !== 'available') {
      throw new ConvexError({ code: 'CONFLICT', message: 'Este lote já foi reservado.' });
    }

    await ctx.db.patch(target._id, {
      status: 'reserved',
      reservedByOrgId: organization._id,
      reservedByOrgName: organization.organizationName,
      updatedAt: Date.now(),
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: organization.organizationName,
      actorRole: authCtx.profile.role,
      action: 'RESERVE_SURPLUS',
      entity: 'surplus',
      entityId: target._id,
      details: `${organization.organizationName} reservou o lote "${target.title}".`,
    });

    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Volunteers (Privacy-safe public projection — never leaks personal emails/phones)
// ---------------------------------------------------------------------------
export const listPublicVolunteerOverview = query({
  args: {},
  handler: async (ctx) => {
    const [volunteers, tasks] = await Promise.all([
      ctx.db
        .query('volunteers')
        .withIndex('by_active', (q) => q.eq('activeStatus', true))
        .collect(),
      ctx.db.query('volunteerTasks').order('desc').take(100),
    ]);

    return {
      activeVolunteersCount: volunteers.length,
      tasks,
    };
  },
});

export const registerVolunteer = mutation({
  args: {
    name: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    province: v.string(),
    municipality: v.string(),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    radiusKm: v.optional(v.number()),
    interests: v.array(v.string()),
    hoursPerWeek: v.optional(v.number()),
    hasVehicle: v.optional(v.boolean()),
    clientFingerprint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const hash = (await sha256Hex(`vol:${cleanText(args.clientFingerprint, 80) || 'anon'}`)).slice(
      0,
      24
    );
    await enforceRateLimit(ctx, {
      bucketKey: `volunteer_reg:${hash}`,
      limit: 5,
      windowMs: 60 * 60 * 1000,
    });

    const name = cleanText(args.name, 120);
    if (!name) {
      throw new ConvexError({ code: 'BAD_REQUEST', message: 'Nome é obrigatório.' });
    }

    const volunteerId = await ctx.db.insert('volunteers', {
      name,
      emailPrivate: cleanEmail(args.email) || undefined,
      phonePrivate: cleanText(args.phone, 40) || undefined,
      province: cleanText(args.province, 80) || 'Luanda',
      municipality: cleanText(args.municipality, 80) || 'Luanda',
      lat: clampAngolaLat(args.lat, -8.8383),
      lng: clampAngolaLng(args.lng, 13.2344),
      radiusKm: Math.min(100, Math.max(2, Math.round(args.radiusKm ?? 10))),
      interests: args.interests.map((s) => cleanText(s, 60)).filter(Boolean).slice(0, 6),
      availableDays: ['Sábado', 'Domingo'],
      hoursPerWeek: Math.min(40, Math.max(1, Math.round(args.hoursPerWeek ?? 4))),
      hasVehicle: Boolean(args.hasVehicle),
      tasksCompleted: 0,
      activeStatus: true,
      createdAt: Date.now(),
    });

    return { volunteerId };
  },
});

export const applyToVolunteerTask = mutation({
  args: {
    taskId: v.id('volunteerTasks'),
    clientFingerprint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const hash = (
      await sha256Hex(`task:${args.taskId}:${cleanText(args.clientFingerprint, 80) || 'anon'}`)
    ).slice(0, 24);
    await enforceRateLimit(ctx, {
      bucketKey: `apply_task:${hash}`,
      limit: 1,
      windowMs: 24 * 60 * 60 * 1000,
      errorMessage: 'Já se candidatou a esta missão.',
    });

    const task = await ctx.db.get(args.taskId);
    if (!task) throw new ConvexError({ code: 'NOT_FOUND', message: 'Missão não encontrada.' });

    const nextAssigned = Math.min(task.volunteersNeeded, task.volunteersAssigned + 1);
    await ctx.db.patch(task._id, {
      volunteersAssigned: nextAssigned,
      status: nextAssigned >= task.volunteersNeeded ? 'filled' : task.status,
    });
    return { volunteersAssigned: nextAssigned };
  },
});
