import { paginationOptsValidator } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import {
  requestKindValidator,
  requestStatusValidator,
  socialCategoryValidator,
  urgencyLevelValidator,
} from './schema';
import { mutation, query, type Doc } from './lib/server';
import {
  getAuthenticatedContext,
  requireApprovedOrganization,
  requireStaffPermission,
  writeAuditLog,
} from './lib/rbac';
import { enforceRateLimit } from './lib/rateLimit';
import {
  applyPrivacyJitter,
  clampAngolaLat,
  clampAngolaLng,
  cleanText,
  constantTimeEqual,
  generateTrackingPin,
  hashTrackingPin,
  inferRequestKind,
  maskPhoneNumber,
  sha256Hex,
} from './lib/validation';

/**
 * Strips all private/sensitive fields before sending any request to public clients.
 * Fixes the audit vulnerability where trackingCode PINs and private evidence were exposed publicly.
 */
function toPublicRequest(doc: Doc<'helpRequests'>) {
  return {
    id: doc._id,
    legacyId: doc.legacyId,
    kind: doc.kind,
    category: doc.category,
    beneficiaryType: doc.beneficiaryType,
    safeDisplayName: doc.safeDisplayName,
    isAnonymous: doc.isAnonymous,
    householdTotal: doc.householdTotal,
    childrenCount: doc.childrenCount,
    elderlyCount: doc.elderlyCount,
    urgency: doc.urgency,
    needs: doc.needs,
    notes: doc.notes,
    country: doc.country,
    province: doc.province,
    municipality: doc.municipality,
    neighborhood: doc.neighborhood,
    lat: doc.lat,
    lng: doc.lng,
    status: doc.status,
    contactPhoneProtected: doc.contactPhoneProtected,
    matchedOrgName: doc.assignedOrgName,
    resolvedBy: doc.resolvedBy,
    resolvedAt: doc.resolvedAt ? new Date(doc.resolvedAt).toISOString() : undefined,
    resolutionSummary: doc.resolutionSummary,
    spamReportsCount: doc.spamReportsCount,
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
  };
}

export const listPublic = query({
  args: {
    paginationOpts: paginationOptsValidator,
    category: v.optional(socialCategoryValidator),
    province: v.optional(v.string()),
    kind: v.optional(requestKindValidator),
    includePending: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const baseQuery = args.category
      ? ctx.db
          .query('helpRequests')
          .withIndex('by_category_status', (q) => q.eq('category', args.category!))
      : args.province
      ? ctx.db
          .query('helpRequests')
          .withIndex('by_province_status', (q) => q.eq('province', args.province!))
      : args.kind
      ? ctx.db
          .query('helpRequests')
          .withIndex('by_kind_status', (q) => q.eq('kind', args.kind!))
      : ctx.db.query('helpRequests').withIndex('by_status_created');

    const page = await baseQuery.order('desc').paginate(args.paginationOpts);
    const filtered = page.page.filter((doc) => {
      if (doc.status === 'rejected' || doc.status === 'cancelled') return false;
      if (!args.includePending && doc.status === 'pending_review') return false;
      if (args.province && doc.province !== args.province) return false;
      if (args.category && doc.category !== args.category) return false;
      if (args.kind && doc.kind !== args.kind) return false;
      return true;
    });

    return {
      ...page,
      page: filtered.map(toPublicRequest),
    };
  },
});

export const listAdmin = query({
  args: {
    paginationOpts: paginationOptsValidator,
    status: v.optional(requestStatusValidator),
    category: v.optional(socialCategoryValidator),
    province: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireStaffPermission(ctx, 'requests');

    const baseQuery = args.status
      ? ctx.db
          .query('helpRequests')
          .withIndex('by_status_created', (q) => q.eq('status', args.status!))
      : ctx.db.query('helpRequests').withIndex('by_status_created');

    const page = await baseQuery.order('desc').paginate(args.paginationOpts);
    const filtered = page.page.filter((doc) => {
      if (args.category && doc.category !== args.category) return false;
      if (args.province && doc.province !== args.province) return false;
      return true;
    });

    const itemsWithMeta = await Promise.all(
      filtered.map(async (doc) => {
        const attachments = await ctx.db
          .query('attachments')
          .withIndex('by_entity', (q) =>
            q.eq('linkedEntityType', 'help_request').eq('linkedEntityId', doc._id)
          )
          .collect();
        const verifiedAttachments = attachments
          .filter((a) => a.status === 'verified')
          .map((a) => ({
            id: a._id,
            kind: a.kind,
            mimeType: a.verifiedMimeType || a.declaredMimeType,
            sizeBytes: a.sizeBytes,
            visibility: a.visibility,
            createdAt: a.createdAt,
          }));

        return {
          ...toPublicRequest(doc),
          privateContactPhone: doc.privateContactPhone,
          assignedOrgId: doc.assignedOrgId,
          resolutionAttachmentId: doc.resolutionAttachmentId,
          attachments: verifiedAttachments,
        };
      })
    );

    return {
      ...page,
      page: itemsWithMeta,
    };
  },
});

export const getActivityHistory = query({
  args: {
    requestId: v.id('helpRequests'),
  },
  handler: async (ctx, args) => {
    await requireStaffPermission(ctx, 'requests');
    return ctx.db
      .query('requestActivityHistory')
      .withIndex('by_request_created', (q) => q.eq('requestId', args.requestId))
      .order('desc')
      .take(50);
  },
});

/**
 * Public anonymous help request & safety/utility report creation.
 * No login required (Lei n.º 22/11 compliance). Returns one-time PIN ONLY to the caller.
 */
export const createPublicRequest = mutation({
  args: {
    category: socialCategoryValidator,
    beneficiaryType: v.optional(v.union(v.literal('self'), v.literal('family'), v.literal('other'))),
    safeDisplayName: v.optional(v.string()),
    isAnonymous: v.optional(v.boolean()),
    householdTotal: v.optional(v.number()),
    childrenCount: v.optional(v.number()),
    elderlyCount: v.optional(v.number()),
    urgency: v.optional(urgencyLevelValidator),
    needs: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
    province: v.string(),
    municipality: v.string(),
    neighborhood: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    contactPhone: v.optional(v.string()),
    clientFingerprint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const settings = await ctx.db
      .query('siteSettings')
      .withIndex('by_key', (q) => q.eq('key', 'primary'))
      .unique();

    if (args.category === 'seguranca' && settings?.enableSafetyAlerts === false) {
      throw new ConvexError({
        code: 'FEATURE_DISABLED',
        message: 'O envio de alertas de segurança está temporariamente pausado pela moderação.',
      });
    }

    const authCtx = await getAuthenticatedContext(ctx);
    const fingerprintSource =
      authCtx?.authUserId || cleanText(args.clientFingerprint, 80) || 'anonymous-public';
    const rateHash = (await sha256Hex(`req:${fingerprintSource}`)).slice(0, 24);

    await enforceRateLimit(ctx, {
      bucketKey: `create_request:${rateHash}`,
      limit: settings?.maxReportsPerHour ?? 20,
      windowMs: 60 * 60 * 1000,
      errorMessage:
        'Limite temporário de envios atingido para evitar spam. Tente novamente mais tarde.',
    });

    const isAnonymous = args.isAnonymous !== false;
    if (args.category === 'seguranca' && isAnonymous && settings?.allowAnonymousSafetyReports === false) {
      throw new ConvexError({
        code: 'ANONYMOUS_DISABLED',
        message: 'Denúncias anónimas estão temporariamente desactivadas.',
      });
    }

    const province = cleanText(args.province, 80) || 'Luanda';
    const municipality = cleanText(args.municipality, 80) || province;
    const neighborhood = cleanText(args.neighborhood, 100) || municipality;
    const kind = inferRequestKind(args.category);

    const rawLat = clampAngolaLat(args.lat, -8.8383);
    const rawLng = clampAngolaLng(args.lng, 13.2344);
    const safeCoords = applyPrivacyJitter(rawLat, rawLng);

    const cleanedNeeds = (args.needs || [])
      .map((n) => cleanText(n, 80))
      .filter(Boolean)
      .slice(0, 8);

    const rawPhone = cleanText(args.contactPhone, 40);
    const contactPhoneProtected =
      rawPhone && !isAnonymous
        ? maskPhoneNumber(rawPhone)
        : '100% Anónimo · Mediado pela Rede MapaJuda';

    const defaultTitle =
      args.category === 'seguranca'
        ? `Alerta de Segurança — ${neighborhood}`
        : args.category === 'agua'
        ? `Denúncia de Água — ${neighborhood}`
        : args.category === 'energia'
        ? `Denúncia de Luz — ${neighborhood}`
        : `Pedido Anónimo — ${neighborhood}`;

    const initialStatus =
      args.category === 'seguranca'
        ? settings?.autoApproveRequests
          ? 'approved'
          : 'pending_review'
        : settings?.autoApproveRequests === false
        ? 'pending_review'
        : 'approved';

    const now = Date.now();
    const requestId = await ctx.db.insert('helpRequests', {
      kind,
      category: args.category,
      beneficiaryType: args.beneficiaryType || 'family',
      safeDisplayName: cleanText(args.safeDisplayName, 120) || defaultTitle,
      isAnonymous,
      trackingPinAttempts: 0,
      householdTotal: Math.min(200, Math.max(1, Math.round(args.householdTotal ?? 1))),
      childrenCount: Math.min(100, Math.max(0, Math.round(args.childrenCount ?? 0))),
      elderlyCount: Math.min(100, Math.max(0, Math.round(args.elderlyCount ?? 0))),
      urgency: args.urgency || 'urgent',
      needs: cleanedNeeds.length > 0 ? cleanedNeeds : ['Apoio prioritário'],
      notes: cleanText(args.notes, 800),
      country: 'Angola',
      province,
      municipality,
      neighborhood,
      lat: safeCoords.lat,
      lng: safeCoords.lng,
      status: initialStatus,
      contactPhoneProtected,
      privateContactPhone: rawPhone || undefined,
      submittedByUserId: authCtx?.profile._id,
      spamReportsCount: 0,
      createdAt: now,
      updatedAt: now,
    });

    const trackingCode = generateTrackingPin();
    const trackingPinHash = await hashTrackingPin(trackingCode, requestId);
    await ctx.db.patch(requestId, { trackingPinHash });

    await ctx.db.insert('requestActivityHistory', {
      requestId,
      actorType: isAnonymous ? 'citizen_pin' : 'system',
      actorId: authCtx?.profile._id,
      actorName: isAnonymous ? 'Cidadão Anónimo' : authCtx?.profile.name || 'Cidadão',
      toStatus: initialStatus,
      action: 'REQUEST_CREATED',
      note: `Registo criado em ${municipality}, ${province}.`,
      createdAt: now,
    });

    const saved = await ctx.db.get(requestId);
    return {
      requestId,
      request: saved ? toPublicRequest(saved) : null,
      trackingCode,
    };
  },
});

export const confirmAnonymousResolution = mutation({
  args: {
    requestId: v.id('helpRequests'),
    trackingCode: v.string(),
    clientFingerprint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const rateHash = (
      await sha256Hex(`pin:${args.requestId}:${cleanText(args.clientFingerprint, 80) || 'anon'}`)
    ).slice(0, 24);

    await enforceRateLimit(ctx, {
      bucketKey: `pin_confirm:${rateHash}`,
      limit: 6,
      windowMs: 15 * 60 * 1000,
      errorMessage: 'Demasiadas tentativas de confirmação de PIN. Tente novamente em 15 minutos.',
    });

    const target = await ctx.db.get(args.requestId);
    if (!target) {
      throw new ConvexError({ code: 'NOT_FOUND', message: 'Pedido não encontrado.' });
    }
    if (!target.trackingPinHash) {
      throw new ConvexError({
        code: 'PIN_NOT_AVAILABLE',
        message: 'Este registo não possui PIN de confirmação.',
      });
    }

    const now = Date.now();
    if (target.trackingPinLockedUntil && target.trackingPinLockedUntil > now) {
      throw new ConvexError({
        code: 'PIN_LOCKED',
        message: 'PIN temporariamente bloqueado por excesso de tentativas.',
      });
    }

    const candidateHash = await hashTrackingPin(args.trackingCode, target._id);
    if (!constantTimeEqual(candidateHash, target.trackingPinHash)) {
      const nextAttempts = target.trackingPinAttempts + 1;
      await ctx.db.patch(target._id, {
        trackingPinAttempts: nextAttempts,
        trackingPinLockedUntil: nextAttempts >= 5 ? now + 15 * 60 * 1000 : undefined,
      });
      throw new ConvexError({
        code: 'INVALID_PIN',
        message: 'PIN incorreto. Verifique o código gerado na criação do registo.',
      });
    }

    const prevStatus = target.status;
    await ctx.db.patch(target._id, {
      status: 'fulfilled',
      resolvedAt: now,
      resolvedBy: target.resolvedBy || target.assignedOrgName || 'Confirmado pelo Cidadão (PIN)',
      resolutionSummary:
        target.resolutionSummary || 'Ajuda recebida e confirmada anonimamente pelo cidadão.',
      trackingPinAttempts: 0,
      trackingPinLockedUntil: undefined,
      updatedAt: now,
    });

    await ctx.db.insert('requestActivityHistory', {
      requestId: target._id,
      actorType: 'citizen_pin',
      actorName: 'Cidadão (PIN Verificado)',
      fromStatus: prevStatus,
      toStatus: 'fulfilled',
      action: 'CITIZEN_CONFIRMED_RESOLUTION',
      createdAt: now,
    });

    const updated = await ctx.db.get(target._id);
    return { request: updated ? toPublicRequest(updated) : null };
  },
});

export const reportSpam = mutation({
  args: {
    requestId: v.id('helpRequests'),
    clientFingerprint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const rateHash = (
      await sha256Hex(`spam:${args.requestId}:${cleanText(args.clientFingerprint, 80) || 'anon'}`)
    ).slice(0, 24);

    await enforceRateLimit(ctx, {
      bucketKey: `spam_report:${rateHash}`,
      limit: 1,
      windowMs: 24 * 60 * 60 * 1000,
      errorMessage: 'Já reportou este registo recentemente.',
    });

    const target = await ctx.db.get(args.requestId);
    if (!target) {
      throw new ConvexError({ code: 'NOT_FOUND', message: 'Registo não encontrado.' });
    }

    const nextCount = target.spamReportsCount + 1;
    await ctx.db.patch(target._id, {
      spamReportsCount: nextCount,
      updatedAt: Date.now(),
    });
    return { spamReportsCount: nextCount };
  },
});

export const orgBatchAssume = mutation({
  args: {
    requestIds: v.array(v.id('helpRequests')),
  },
  handler: async (ctx, args) => {
    const { authCtx, organization } = await requireApprovedOrganization(ctx);
    const uniqueIds = Array.from(new Set(args.requestIds)).slice(0, 25);
    if (uniqueIds.length === 0) {
      throw new ConvexError({
        code: 'BAD_REQUEST',
        message: 'Selecione pelo menos um pedido ou denúncia.',
      });
    }

    const now = Date.now();
    const assumedIds: string[] = [];

    for (const id of uniqueIds) {
      const target = await ctx.db.get(id);
      if (!target || target.status === 'fulfilled' || target.status === 'rejected') continue;

      const prevStatus = target.status;
      await ctx.db.patch(id, {
        status: 'in_progress',
        assignedOrgId: organization._id,
        assignedOrgName: organization.organizationName,
        updatedAt: now,
      });

      await ctx.db.insert('requestAssignments', {
        requestId: id,
        organizationId: organization._id,
        organizationName: organization.organizationName,
        assignedByUserId: authCtx.profile._id,
        status: 'active',
        assignedAt: now,
        updatedAt: now,
      });

      await ctx.db.insert('requestActivityHistory', {
        requestId: id,
        actorType: 'organization',
        actorId: organization._id,
        actorName: organization.organizationName,
        fromStatus: prevStatus,
        toStatus: 'in_progress',
        action: 'ORG_ASSUMED_CASE',
        createdAt: now,
      });

      assumedIds.push(id);
    }

    if (assumedIds.length > 0) {
      await writeAuditLog(ctx, {
        actorUserId: authCtx.profile._id,
        actorName: organization.organizationName,
        actorRole: authCtx.profile.role,
        action: 'ORG_BATCH_ASSUME',
        entity: 'help_request',
        entityId: assumedIds.join(','),
        details: `${organization.organizationName} assumiu ${assumedIds.length} caso(s).`,
      });
    }

    return { count: assumedIds.length, assumedIds };
  },
});

export const orgResolveRequest = mutation({
  args: {
    requestId: v.id('helpRequests'),
    resolutionSummary: v.string(),
    resolutionAttachmentId: v.optional(v.id('attachments')),
  },
  handler: async (ctx, args) => {
    const { authCtx, organization } = await requireApprovedOrganization(ctx);
    const summary = cleanText(args.resolutionSummary, 800);
    if (!summary) {
      throw new ConvexError({
        code: 'BAD_REQUEST',
        message: 'Descreva brevemente o apoio prestado na resolução.',
      });
    }

    const target = await ctx.db.get(args.requestId);
    if (!target) {
      throw new ConvexError({ code: 'NOT_FOUND', message: 'Registo não encontrado.' });
    }
    if (target.assignedOrgId && target.assignedOrgId !== organization._id) {
      throw new ConvexError({
        code: 'FORBIDDEN',
        message: 'Este caso encontra-se atribuído a outra organização.',
      });
    }

    if (args.resolutionAttachmentId) {
      const attachment = await ctx.db.get(args.resolutionAttachmentId);
      if (!attachment || attachment.status !== 'verified') {
        throw new ConvexError({
          code: 'INVALID_ATTACHMENT',
          message: 'O comprovativo anexo ainda não foi validado no armazenamento.',
        });
      }
    }

    const now = Date.now();
    const prevStatus = target.status;

    await ctx.db.patch(target._id, {
      status: 'fulfilled',
      assignedOrgId: target.assignedOrgId || organization._id,
      assignedOrgName: target.assignedOrgName || organization.organizationName,
      resolvedBy: organization.organizationName,
      resolvedAt: now,
      resolutionSummary: summary,
      resolutionAttachmentId: args.resolutionAttachmentId,
      updatedAt: now,
    });

    const existingAssignments = await ctx.db
      .query('requestAssignments')
      .withIndex('by_request', (q) => q.eq('requestId', target._id))
      .collect();
    const activeAssignment = existingAssignments.find(
      (a) => a.organizationId === organization._id && a.status === 'active'
    );
    if (activeAssignment) {
      await ctx.db.patch(activeAssignment._id, {
        status: 'completed',
        resolutionSummary: summary,
        resolutionAttachmentId: args.resolutionAttachmentId,
        completedAt: now,
        updatedAt: now,
      });
    }

    await ctx.db.insert('requestActivityHistory', {
      requestId: target._id,
      actorType: 'organization',
      actorId: organization._id,
      actorName: organization.organizationName,
      fromStatus: prevStatus,
      toStatus: 'fulfilled',
      action: 'ORG_RESOLVED_CASE',
      note: summary,
      createdAt: now,
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: organization.organizationName,
      actorRole: authCtx.profile.role,
      action: 'ORG_RESOLVE_REQUEST',
      entity: 'help_request',
      entityId: target._id,
      details: `${organization.organizationName} concluiu "${target.safeDisplayName}".`,
    });

    const updated = await ctx.db.get(target._id);
    return { request: updated ? toPublicRequest(updated) : null };
  },
});

export const adminCreateRequest = mutation({
  args: {
    category: socialCategoryValidator,
    safeDisplayName: v.string(),
    urgency: urgencyLevelValidator,
    province: v.string(),
    municipality: v.string(),
    neighborhood: v.optional(v.string()),
    householdTotal: v.optional(v.number()),
    childrenCount: v.optional(v.number()),
    elderlyCount: v.optional(v.number()),
    needs: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
    status: v.optional(requestStatusValidator),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'requests');
    const now = Date.now();
    const province = cleanText(args.province, 80) || 'Luanda';
    const municipality = cleanText(args.municipality, 80) || province;
    const neighborhood = cleanText(args.neighborhood, 100) || municipality;
    const status = args.status || 'approved';

    const requestId = await ctx.db.insert('helpRequests', {
      kind: inferRequestKind(args.category),
      category: args.category,
      beneficiaryType: 'family',
      safeDisplayName: cleanText(args.safeDisplayName, 140) || `Registo Oficial — ${neighborhood}`,
      isAnonymous: true,
      trackingPinAttempts: 0,
      householdTotal: Math.min(200, Math.max(1, Math.round(args.householdTotal ?? 4))),
      childrenCount: Math.min(100, Math.max(0, Math.round(args.childrenCount ?? 0))),
      elderlyCount: Math.min(100, Math.max(0, Math.round(args.elderlyCount ?? 0))),
      urgency: args.urgency,
      needs: (args.needs || ['Apoio prioritário']).map((n) => cleanText(n, 80)).filter(Boolean).slice(0, 8),
      notes: cleanText(args.notes, 800),
      country: 'Angola',
      province,
      municipality,
      neighborhood,
      lat: clampAngolaLat(args.lat, -8.8383),
      lng: clampAngolaLng(args.lng, 13.2344),
      status,
      contactPhoneProtected: 'Registado pela Gestão MapaJuda',
      submittedByUserId: authCtx.profile._id,
      spamReportsCount: 0,
      createdAt: now,
      updatedAt: now,
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_CREATE_REQUEST',
      entity: 'help_request',
      entityId: requestId,
      details: `Registo "${cleanText(args.safeDisplayName, 140)}" criado na consola.`,
    });

    const saved = await ctx.db.get(requestId);
    return { request: saved ? toPublicRequest(saved) : null };
  },
});

export const adminUpdateRequest = mutation({
  args: {
    requestId: v.id('helpRequests'),
    safeDisplayName: v.optional(v.string()),
    notes: v.optional(v.string()),
    category: v.optional(socialCategoryValidator),
    urgency: v.optional(urgencyLevelValidator),
    province: v.optional(v.string()),
    municipality: v.optional(v.string()),
    neighborhood: v.optional(v.string()),
    status: v.optional(requestStatusValidator),
    spamReportsCount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'requests');
    const target = await ctx.db.get(args.requestId);
    if (!target) {
      throw new ConvexError({ code: 'NOT_FOUND', message: 'Registo não encontrado.' });
    }

    const now = Date.now();
    const patch: Partial<Doc<'helpRequests'>> = { updatedAt: now };
    if (args.safeDisplayName?.trim()) patch.safeDisplayName = cleanText(args.safeDisplayName, 140);
    if (typeof args.notes === 'string') patch.notes = cleanText(args.notes, 800);
    if (args.category) {
      patch.category = args.category;
      patch.kind = inferRequestKind(args.category);
    }
    if (args.urgency) patch.urgency = args.urgency;
    if (args.province?.trim()) patch.province = cleanText(args.province, 80);
    if (args.municipality?.trim()) patch.municipality = cleanText(args.municipality, 80);
    if (typeof args.neighborhood === 'string') patch.neighborhood = cleanText(args.neighborhood, 100);
    if (args.status) {
      patch.status = args.status;
      if (args.status === 'fulfilled' && !target.resolvedAt) {
        patch.resolvedAt = now;
      }
    }
    if (typeof args.spamReportsCount === 'number' && args.spamReportsCount >= 0) {
      patch.spamReportsCount = Math.floor(args.spamReportsCount);
    }

    await ctx.db.patch(target._id, patch);

    await ctx.db.insert('requestActivityHistory', {
      requestId: target._id,
      actorType: 'staff',
      actorId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      fromStatus: target.status,
      toStatus: args.status || target.status,
      action: 'ADMIN_UPDATE_REQUEST',
      createdAt: now,
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_EDIT_REQUEST',
      entity: 'help_request',
      entityId: target._id,
      details: `Registo "${patch.safeDisplayName || target.safeDisplayName}" atualizado (estado=${patch.status || target.status}).`,
    });

    const updated = await ctx.db.get(target._id);
    return { request: updated ? toPublicRequest(updated) : null };
  },
});

export const adminDeleteRequest = mutation({
  args: {
    requestId: v.id('helpRequests'),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'requests');
    const target = await ctx.db.get(args.requestId);
    if (!target) {
      throw new ConvexError({ code: 'NOT_FOUND', message: 'Registo não encontrado.' });
    }

    await ctx.db.delete(target._id);
    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_DELETE_REQUEST',
      entity: 'help_request',
      entityId: args.requestId,
      details: `Registo "${target.safeDisplayName}" eliminado permanentemente.`,
    });

    return { ok: true };
  },
});
