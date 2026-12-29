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
  requireApprovedOrg,
  requireStaffPermission,
  writeAuditLog,
} from './lib/rbac';
import { enforceActionRateLimit } from './lib/rateLimit';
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
} from './lib/validation';

/**
 * Strips all private/sensitive fields before sending any request to public clients.
 * Ensures trackingPinHash, privateContactPhone, and submittedByName are NEVER leaked.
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
    municipality: v.optional(v.string()),
    urgency: v.optional(urgencyLevelValidator),
    status: v.optional(requestStatusValidator),
    kind: v.optional(requestKindValidator),
    includePending: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    if (args.status === 'rejected' || args.status === 'cancelled') {
      return { page: [], isDone: true, continueCursor: '' };
    }

    const indexed = args.category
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
      : args.status
      ? ctx.db
          .query('helpRequests')
          .withIndex('by_status_created', (q) => q.eq('status', args.status!))
      : ctx.db.query('helpRequests').withIndex('by_status_created');

    let ordered = indexed
      .order('desc')
      .filter((q) =>
        q.and(q.neq(q.field('status'), 'rejected'), q.neq(q.field('status'), 'cancelled'))
      );

    if (!args.includePending && args.status !== 'pending_review') {
      ordered = ordered.filter((q) => q.neq(q.field('status'), 'pending_review'));
    }
    if (args.province) {
      ordered = ordered.filter((q) => q.eq(q.field('province'), args.province!));
    }
    if (args.municipality) {
      ordered = ordered.filter((q) => q.eq(q.field('municipality'), args.municipality!));
    }
    if (args.category) {
      ordered = ordered.filter((q) => q.eq(q.field('category'), args.category!));
    }
    if (args.urgency) {
      ordered = ordered.filter((q) => q.eq(q.field('urgency'), args.urgency!));
    }
    if (args.status) {
      ordered = ordered.filter((q) => q.eq(q.field('status'), args.status!));
    }
    if (args.kind) {
      ordered = ordered.filter((q) => q.eq(q.field('kind'), args.kind!));
    }

    const page = await ordered.paginate(args.paginationOpts);
    return {
      ...page,
      page: page.page.map(toPublicRequest),
    };
  },
});

/**
 * Public case tracking query: returns sanitized status & public milestone history.
 * Never exposes trackingPinHash, private phone numbers, or other citizens' private data.
 */
export const trackPublicRequest = query({
  args: {
    requestId: v.id('helpRequests'),
  },
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.requestId);
    if (!doc || doc.status === 'rejected' || doc.status === 'cancelled') {
      return null;
    }

    const history = await ctx.db
      .query('requestActivityHistory')
      .withIndex('by_request_created', (q) => q.eq('requestId', doc._id))
      .order('desc')
      .take(25);

    return {
      request: toPublicRequest(doc),
      timeline: history.map((h) => ({
        id: h._id,
        actorType: h.actorType,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        action: h.action,
        createdAt: new Date(h.createdAt).toISOString(),
      })),
    };
  },
});

export const listAdmin = query({
  args: {
    paginationOpts: paginationOptsValidator,
    status: v.optional(requestStatusValidator),
    category: v.optional(socialCategoryValidator),
    province: v.optional(v.string()),
    municipality: v.optional(v.string()),
    urgency: v.optional(urgencyLevelValidator),
    kind: v.optional(requestKindValidator),
  },
  handler: async (ctx, args) => {
    await requireStaffPermission(ctx, 'requests');

    const indexed = args.status
      ? ctx.db
          .query('helpRequests')
          .withIndex('by_status_created', (q) => q.eq('status', args.status!))
      : ctx.db.query('helpRequests').withIndex('by_status_created');

    let ordered = indexed.order('desc');
    if (args.category) {
      ordered = ordered.filter((q) => q.eq(q.field('category'), args.category!));
    }
    if (args.province) {
      ordered = ordered.filter((q) => q.eq(q.field('province'), args.province!));
    }
    if (args.municipality) {
      ordered = ordered.filter((q) => q.eq(q.field('municipality'), args.municipality!));
    }
    if (args.urgency) {
      ordered = ordered.filter((q) => q.eq(q.field('urgency'), args.urgency!));
    }
    if (args.kind) {
      ordered = ordered.filter((q) => q.eq(q.field('kind'), args.kind!));
    }

    const page = await ordered.paginate(args.paginationOpts);

    const itemsWithMeta = await Promise.all(
      page.page.map(async (doc) => {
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
          submittedByName: doc.submittedByName,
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
 * Public help request & safety/utility report creation.
 * Supports 100% anonymous submissions AND identified submissions WITHOUT requiring an account.
 * Returns the one-time tracking PIN ONLY in this creation response; stores ONLY its salted SHA-256 hash.
 */
export const createPublicRequest = mutation({
  args: {
    category: socialCategoryValidator,
    beneficiaryType: v.optional(v.union(v.literal('self'), v.literal('family'), v.literal('other'))),
    safeDisplayName: v.optional(v.string()),
    submittedByName: v.optional(v.string()),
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
    const province = cleanText(args.province, 80);
    const municipality = cleanText(args.municipality, 80);
    if (province.length < 2 || municipality.length < 2) {
      throw new ConvexError({
        code: 'INVALID_INPUT',
        message: 'Província e município válidos são obrigatórios.',
      });
    }

    if (
      typeof args.householdTotal === 'number' &&
      (!Number.isFinite(args.householdTotal) || args.householdTotal < 1 || args.householdTotal > 200)
    ) {
      throw new ConvexError({
        code: 'INVALID_INPUT',
        message: 'O número de pessoas no agregado deve estar entre 1 e 200.',
      });
    }
    if (
      typeof args.childrenCount === 'number' &&
      (!Number.isFinite(args.childrenCount) || args.childrenCount < 0 || args.childrenCount > 100)
    ) {
      throw new ConvexError({
        code: 'INVALID_INPUT',
        message: 'Número de crianças inválido.',
      });
    }
    if (
      typeof args.elderlyCount === 'number' &&
      (!Number.isFinite(args.elderlyCount) || args.elderlyCount < 0 || args.elderlyCount > 100)
    ) {
      throw new ConvexError({
        code: 'INVALID_INPUT',
        message: 'Número de idosos inválido.',
      });
    }
    if (
      (typeof args.lat === 'number' && !Number.isFinite(args.lat)) ||
      (typeof args.lng === 'number' && !Number.isFinite(args.lng))
    ) {
      throw new ConvexError({
        code: 'INVALID_INPUT',
        message: 'Coordenadas geográficas inválidas.',
      });
    }

    const cleanedNeeds = (args.needs || [])
      .map((n) => cleanText(n, 80))
      .filter(Boolean)
      .slice(0, 8);
    const cleanedNotes = cleanText(args.notes, 800);
    if (cleanedNeeds.length === 0 && cleanedNotes.length < 5) {
      throw new ConvexError({
        code: 'INVALID_INPUT',
        message: 'Indique pelo menos uma necessidade ou descreva brevemente a ocorrência.',
      });
    }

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
    const kind = inferRequestKind(args.category);
    const fingerprintSource =
      authCtx?.authUserId || cleanText(args.clientFingerprint, 80) || 'anonymous-public';

    await enforceActionRateLimit(
      ctx,
      kind === 'help_request' ? 'create_request' : 'safety_report',
      fingerprintSource,
      `${province}:${municipality}`,
      {
        limit: settings?.maxReportsPerHour ?? (kind === 'help_request' ? 20 : 15),
      }
    );

    const isAnonymous = args.isAnonymous !== false;
    if (
      args.category === 'seguranca' &&
      isAnonymous &&
      settings?.allowAnonymousSafetyReports === false
    ) {
      throw new ConvexError({
        code: 'ANONYMOUS_DISABLED',
        message: 'Denúncias anónimas estão temporariamente desactivadas.',
      });
    }

    const neighborhood = cleanText(args.neighborhood, 100) || municipality;
    const rawLat = clampAngolaLat(args.lat, -8.8383);
    const rawLng = clampAngolaLng(args.lng, 13.2344);
    const safeCoords = applyPrivacyJitter(rawLat, rawLng);

    const rawPhone = cleanText(args.contactPhone, 40);
    const submittedByName = isAnonymous
      ? undefined
      : cleanText(args.submittedByName, 100) || authCtx?.profile.name || undefined;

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
        : isAnonymous
        ? `Pedido Anónimo — ${neighborhood}`
        : `Pedido Comunitário — ${neighborhood}`;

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
      householdTotal: Math.round(args.householdTotal ?? 1),
      childrenCount: Math.round(args.childrenCount ?? 0),
      elderlyCount: Math.round(args.elderlyCount ?? 0),
      urgency: args.urgency || 'urgent',
      needs: cleanedNeeds.length > 0 ? cleanedNeeds : ['Apoio prioritário'],
      notes: cleanedNotes,
      country: 'Angola',
      province,
      municipality,
      neighborhood,
      lat: safeCoords.lat,
      lng: safeCoords.lng,
      status: initialStatus,
      contactPhoneProtected,
      privateContactPhone: rawPhone || undefined,
      submittedByName,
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
      actorName: isAnonymous ? 'Cidadão Anónimo' : submittedByName || 'Cidadão Identificado',
      toStatus: initialStatus,
      action: 'REQUEST_CREATED',
      note: `Registo (${kind}) criado em ${municipality}, ${province}.`,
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
    const cleanedPin = cleanText(args.trackingCode, 32);
    if (!cleanedPin) {
      throw new ConvexError({
        code: 'INVALID_INPUT',
        message: 'Informe o código PIN recebido aquando da submissão.',
      });
    }

    await enforceActionRateLimit(
      ctx,
      'pin_confirm',
      cleanText(args.clientFingerprint, 80) || 'anon',
      args.requestId
    );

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
      return {
        ok: false as const,
        code: 'PIN_LOCKED' as const,
        attemptsRemaining: 0,
        lockedUntil: target.trackingPinLockedUntil,
        message: 'PIN temporariamente bloqueado por excesso de tentativas.',
        request: null,
      };
    }

    const candidateHash = await hashTrackingPin(cleanedPin, target._id);
    if (!constantTimeEqual(candidateHash, target.trackingPinHash)) {
      const nextAttempts = target.trackingPinAttempts + 1;
      const lockedUntil = nextAttempts >= 5 ? now + 15 * 60 * 1000 : undefined;
      await ctx.db.patch(target._id, {
        trackingPinAttempts: nextAttempts,
        trackingPinLockedUntil: lockedUntil,
        updatedAt: now,
      });

      // Return structured failure (do NOT throw) so Convex commits the incremented
      // attempt counter, lockout timestamp, and persistent rate-limit bucket atomically.
      return {
        ok: false as const,
        code: (lockedUntil ? 'PIN_LOCKED' : 'INVALID_PIN') as 'PIN_LOCKED' | 'INVALID_PIN',
        attemptsRemaining: Math.max(0, 5 - nextAttempts),
        lockedUntil,
        message: lockedUntil
          ? 'PIN temporariamente bloqueado após 5 tentativas falhadas.'
          : 'PIN incorreto. Verifique o código gerado na criação do registo.',
        request: null,
      };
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

    // Returns ONLY the sanitized public projection — never private data of any citizen
    const updated = await ctx.db.get(target._id);
    return {
      ok: true as const,
      code: 'CONFIRMED' as const,
      attemptsRemaining: 5,
      lockedUntil: undefined,
      message: 'Resolução confirmada com sucesso.',
      request: updated ? toPublicRequest(updated) : null,
    };
  },
});

export const reportSpam = mutation({
  args: {
    requestId: v.id('helpRequests'),
    clientFingerprint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await enforceActionRateLimit(
      ctx,
      'spam_report',
      cleanText(args.clientFingerprint, 80) || 'anon',
      args.requestId
    );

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
    const { authCtx, organization } = await requireApprovedOrg(ctx);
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
        outcome: 'success',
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
    const { authCtx, organization } = await requireApprovedOrg(ctx);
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
      outcome: 'success',
    });

    const updated = await ctx.db.get(target._id);
    return { request: updated ? toPublicRequest(updated) : null };
  },
});

/**
 * Allows authorized staff to assign a help request directly to an approved organization.
 */
export const adminAssignRequestToOrg = mutation({
  args: {
    requestId: v.id('helpRequests'),
    organizationId: v.id('organizations'),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const authCtx = await requireStaffPermission(ctx, 'requests');
    await enforceActionRateLimit(ctx, 'admin_op', authCtx.profile._id);

    const [target, organization] = await Promise.all([
      ctx.db.get(args.requestId),
      ctx.db.get(args.organizationId),
    ]);

    if (!target) {
      throw new ConvexError({ code: 'NOT_FOUND', message: 'Registo não encontrado.' });
    }
    if (!organization) {
      throw new ConvexError({ code: 'NOT_FOUND', message: 'Organização não encontrada.' });
    }
    if (organization.approvalStatus !== 'approved' || !organization.verified) {
      throw new ConvexError({
        code: 'ORG_PENDING_APPROVAL',
        message: 'Apenas organizações aprovadas e verificadas podem receber atribuições.',
      });
    }

    const now = Date.now();
    const prevStatus = target.status;

    await ctx.db.patch(target._id, {
      status: 'in_progress',
      assignedOrgId: organization._id,
      assignedOrgName: organization.organizationName,
      updatedAt: now,
    });

    const assignmentId = await ctx.db.insert('requestAssignments', {
      requestId: target._id,
      organizationId: organization._id,
      organizationName: organization.organizationName,
      assignedByUserId: authCtx.profile._id,
      status: 'active',
      notes: cleanText(args.notes, 300) || undefined,
      assignedAt: now,
      updatedAt: now,
    });

    await ctx.db.insert('requestActivityHistory', {
      requestId: target._id,
      actorType: 'staff',
      actorId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      fromStatus: prevStatus,
      toStatus: 'in_progress',
      action: 'ADMIN_ASSIGNED_ORG',
      note: `Atribuído a ${organization.organizationName}.`,
      createdAt: now,
    });

    await writeAuditLog(ctx, {
      actorUserId: authCtx.profile._id,
      actorName: authCtx.profile.name,
      actorRole: authCtx.staff?.accessLevel || authCtx.profile.role,
      action: 'ADMIN_ASSIGN_REQUEST',
      entity: 'help_request',
      entityId: target._id,
      details: `Pedido "${target.safeDisplayName}" atribuído a ${organization.organizationName}.`,
      outcome: 'success',
    });

    return { ok: true, assignmentId };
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
    await enforceActionRateLimit(ctx, 'admin_op', authCtx.profile._id);

    const now = Date.now();
    const province = cleanText(args.province, 80);
    const municipality = cleanText(args.municipality, 80);
    if (province.length < 2 || municipality.length < 2) {
      throw new ConvexError({
        code: 'INVALID_INPUT',
        message: 'Província e município válidos são obrigatórios.',
      });
    }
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
      outcome: 'success',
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
    await enforceActionRateLimit(ctx, 'admin_op', authCtx.profile._id);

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
      outcome: 'success',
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
    await enforceActionRateLimit(ctx, 'admin_op', authCtx.profile._id);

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
      outcome: 'success',
    });

    return { ok: true };
  },
});
