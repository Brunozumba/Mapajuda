import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export const socialCategoryValidator = v.union(
  v.literal('alimentacao'),
  v.literal('agua'),
  v.literal('energia'),
  v.literal('saude'),
  v.literal('habitacao'),
  v.literal('educacao'),
  v.literal('emprego'),
  v.literal('vulneraveis'),
  v.literal('seguranca')
);

export const urgencyLevelValidator = v.union(
  v.literal('low'),
  v.literal('normal'),
  v.literal('high'),
  v.literal('urgent')
);

export const requestStatusValidator = v.union(
  v.literal('pending_review'),
  v.literal('approved'),
  v.literal('matched'),
  v.literal('in_progress'),
  v.literal('fulfilled'),
  v.literal('cancelled'),
  v.literal('expired'),
  v.literal('rejected')
);

export const requestKindValidator = v.union(
  v.literal('help_request'),
  v.literal('safety_report'),
  v.literal('utility_report')
);

export const accountRoleValidator = v.union(
  v.literal('cidadao'),
  v.literal('ong'),
  v.literal('empresa'),
  v.literal('governo'),
  v.literal('staff'),
  v.literal('super_admin')
);

export const entityCategoryValidator = v.union(
  v.literal('ong'),
  v.literal('associacao'),
  v.literal('cooperativa'),
  v.literal('empresa'),
  v.literal('igreja_comunidade'),
  v.literal('governo'),
  v.literal('outro'),
  v.literal('cidadao')
);

export const moderationStatusValidator = v.union(
  v.literal('active'),
  v.literal('suspended'),
  v.literal('blocked'),
  v.literal('banned')
);

export const approvalStatusValidator = v.union(
  v.literal('pending_approval'),
  v.literal('approved'),
  v.literal('rejected')
);

export const staffAccessLevelValidator = v.union(
  v.literal('super_admin'),
  v.literal('moderator'),
  v.literal('content_editor'),
  v.literal('support_agent'),
  v.literal('analyst')
);

export const staffPermissionValidator = v.union(
  v.literal('dashboard'),
  v.literal('requests'),
  v.literal('accounts'),
  v.literal('points'),
  v.literal('campaigns'),
  v.literal('broadcasts'),
  v.literal('cms_texts'),
  v.literal('analytics'),
  v.literal('audit_logs'),
  v.literal('staff_manage'),
  v.literal('settings'),
  v.literal('attachments_view')
);

export const attachmentKindValidator = v.union(
  v.literal('image'),
  v.literal('video'),
  v.literal('document')
);

export const attachmentVisibilityValidator = v.union(
  v.literal('private_evidence'),
  v.literal('restricted_case'),
  v.literal('public_campaign')
);

export const attachmentStatusValidator = v.union(
  v.literal('pending_upload'),
  v.literal('verified'),
  v.literal('rejected'),
  v.literal('deleted')
);

export default defineSchema({
  // ---------------------------------------------------------------------------
  // 1. Utilizadores, Organizações e RBAC Interno (integrados com Better Auth)
  // ---------------------------------------------------------------------------
  usersProfile: defineTable({
    authUserId: v.string(),
    legacyId: v.optional(v.string()),
    email: v.string(),
    name: v.string(),
    phone: v.optional(v.string()),
    role: accountRoleValidator,
    entityType: entityCategoryValidator,
    province: v.string(),
    municipality: v.string(),
    moderationStatus: moderationStatusValidator,
    moderationReason: v.optional(v.string()),
    moderatedAt: v.optional(v.number()),
    moderatedBy: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_auth_user_id', ['authUserId'])
    .index('by_email', ['email'])
    .index('by_role', ['role'])
    .index('by_moderation_status', ['moderationStatus'])
    .index('by_legacy_id', ['legacyId']),

  organizations: defineTable({
    ownerUserId: v.id('usersProfile'),
    legacyId: v.optional(v.string()),
    organizationName: v.string(),
    entityType: entityCategoryValidator,
    registrationCode: v.optional(v.string()),
    focusAreas: v.array(socialCategoryValidator),
    province: v.string(),
    municipality: v.string(),
    physicalAddress: v.optional(v.string()),
    hasPhysicalPoint: v.boolean(),
    phone: v.string(),
    email: v.string(),
    approvalStatus: approvalStatusValidator,
    verified: v.boolean(),
    documentAttachmentIds: v.optional(v.array(v.id('attachments'))),
    approvedAt: v.optional(v.number()),
    approvedBy: v.optional(v.string()),
    rejectionReason: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_owner_user_id', ['ownerUserId'])
    .index('by_approval_status', ['approvalStatus'])
    .index('by_province_and_status', ['province', 'approvalStatus'])
    .index('by_legacy_id', ['legacyId']),

  organizationMembers: defineTable({
    organizationId: v.id('organizations'),
    userProfileId: v.optional(v.id('usersProfile')),
    name: v.string(),
    email: v.string(),
    roleTitle: v.string(),
    status: v.union(v.literal('active'), v.literal('removed')),
    addedBy: v.string(),
    addedAt: v.number(),
  })
    .index('by_organization', ['organizationId'])
    .index('by_email', ['email']),

  staffAccess: defineTable({
    userProfileId: v.id('usersProfile'),
    legacyId: v.optional(v.string()),
    name: v.string(),
    email: v.string(),
    department: v.string(),
    accessLevel: staffAccessLevelValidator,
    permissions: v.array(staffPermissionValidator),
    status: v.union(v.literal('active'), v.literal('suspended')),
    addedBy: v.string(),
    lastActiveAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user_profile', ['userProfileId'])
    .index('by_email', ['email'])
    .index('by_status', ['status']),

  // ---------------------------------------------------------------------------
  // 2. Taxonomia Oficial: Categorias e Localizações de Angola
  // ---------------------------------------------------------------------------
  categories: defineTable({
    slug: socialCategoryValidator,
    labelPt: v.string(),
    labelEn: v.string(),
    colorHex: v.string(),
    sdgNumbers: v.array(v.number()),
    active: v.boolean(),
    sortOrder: v.number(),
  }).index('by_slug', ['slug']),

  locations: defineTable({
    province: v.string(),
    municipality: v.string(),
    centerLat: v.number(),
    centerLng: v.number(),
    active: v.boolean(),
  })
    .index('by_province', ['province'])
    .index('by_province_municipality', ['province', 'municipality']),

  // ---------------------------------------------------------------------------
  // 3. Pedidos de Ajuda, Denúncias, Atribuições e Histórico
  // ---------------------------------------------------------------------------
  helpRequests: defineTable({
    legacyId: v.optional(v.string()),
    kind: requestKindValidator,
    category: socialCategoryValidator,
    beneficiaryType: v.union(v.literal('self'), v.literal('family'), v.literal('other')),
    safeDisplayName: v.string(),
    isAnonymous: v.boolean(),
    // Hash criptográfico do PIN anónimo — nunca devolvido em queries públicas
    trackingPinHash: v.optional(v.string()),
    trackingPinAttempts: v.number(),
    trackingPinLockedUntil: v.optional(v.number()),
    householdTotal: v.number(),
    childrenCount: v.number(),
    elderlyCount: v.number(),
    urgency: urgencyLevelValidator,
    needs: v.array(v.string()),
    notes: v.string(),
    country: v.string(),
    province: v.string(),
    municipality: v.string(),
    neighborhood: v.string(),
    lat: v.number(),
    lng: v.number(),
    status: requestStatusValidator,
    contactPhoneProtected: v.string(),
    // Contacto opcional privado: acessível apenas a staff autorizado ou ONG atribuída
    privateContactPhone: v.optional(v.string()),
    submittedByName: v.optional(v.string()),
    submittedByUserId: v.optional(v.id('usersProfile')),
    assignedOrgId: v.optional(v.id('organizations')),
    assignedOrgName: v.optional(v.string()),
    resolvedBy: v.optional(v.string()),
    resolvedAt: v.optional(v.number()),
    resolutionSummary: v.optional(v.string()),
    resolutionAttachmentId: v.optional(v.id('attachments')),
    spamReportsCount: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_status_created', ['status', 'createdAt'])
    .index('by_category_status', ['category', 'status'])
    .index('by_province_status', ['province', 'status'])
    .index('by_kind_status', ['kind', 'status'])
    .index('by_assigned_org', ['assignedOrgId'])
    .index('by_legacy_id', ['legacyId']),

  requestAssignments: defineTable({
    requestId: v.id('helpRequests'),
    organizationId: v.id('organizations'),
    organizationName: v.string(),
    assignedByUserId: v.id('usersProfile'),
    status: v.union(v.literal('active'), v.literal('completed'), v.literal('released')),
    notes: v.optional(v.string()),
    resolutionSummary: v.optional(v.string()),
    resolutionAttachmentId: v.optional(v.id('attachments')),
    assignedAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index('by_request', ['requestId'])
    .index('by_organization_status', ['organizationId', 'status']),

  requestActivityHistory: defineTable({
    requestId: v.id('helpRequests'),
    actorType: v.union(
      v.literal('citizen_pin'),
      v.literal('organization'),
      v.literal('staff'),
      v.literal('system')
    ),
    actorId: v.optional(v.string()),
    actorName: v.string(),
    fromStatus: v.optional(requestStatusValidator),
    toStatus: v.optional(requestStatusValidator),
    action: v.string(),
    note: v.optional(v.string()),
    createdAt: v.number(),
  }).index('by_request_created', ['requestId', 'createdAt']),

  // ---------------------------------------------------------------------------
  // 4. Anexos e Ficheiros Privados no Cloudflare R2 (ZERO Base64 na BD)
  // ---------------------------------------------------------------------------
  attachments: defineTable({
    r2Key: v.string(),
    bucket: v.string(),
    kind: attachmentKindValidator,
    declaredMimeType: v.string(),
    verifiedMimeType: v.optional(v.string()),
    sizeBytes: v.number(),
    maxAllowedBytes: v.number(),
    sha256: v.optional(v.string()),
    exifStripped: v.boolean(),
    visibility: attachmentVisibilityValidator,
    status: attachmentStatusValidator,
    rejectionReason: v.optional(v.string()),
    linkedEntityType: v.union(
      v.literal('help_request'),
      v.literal('resolution_proof'),
      v.literal('campaign'),
      v.literal('organization_doc')
    ),
    linkedEntityId: v.string(),
    uploadedByUserId: v.optional(v.id('usersProfile')),
    uploadExpiresAt: v.number(),
    verifiedAt: v.optional(v.number()),
    deletedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_entity', ['linkedEntityType', 'linkedEntityId'])
    .index('by_r2_key', ['r2Key'])
    .index('by_status_expires', ['status', 'uploadExpiresAt']),

  // ---------------------------------------------------------------------------
  // 5. Rede Comunitária: Pontos de Apoio, Campanhas, Grupos, Donativos, Excedentes, Voluntários
  // ---------------------------------------------------------------------------
  distributionPoints: defineTable({
    legacyId: v.optional(v.string()),
    category: socialCategoryValidator,
    organizationId: v.optional(v.id('organizations')),
    organizationName: v.string(),
    verifiedEntity: v.boolean(),
    name: v.string(),
    supportType: v.string(),
    province: v.string(),
    municipality: v.string(),
    addressApprox: v.string(),
    lat: v.number(),
    lng: v.number(),
    daysOfWeek: v.string(),
    operatingHours: v.string(),
    capacityPerDay: v.string(),
    isOpenToday: v.boolean(),
    isOpenNow: v.boolean(),
    contactPhone: v.string(),
    instructions: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_province', ['province'])
    .index('by_category', ['category'])
    .index('by_organization', ['organizationId'])
    .index('by_legacy_id', ['legacyId']),

  campaigns: defineTable({
    legacyId: v.optional(v.string()),
    category: socialCategoryValidator,
    organizationId: v.optional(v.id('organizations')),
    createdByUserId: v.optional(v.id('usersProfile')),
    organizationName: v.string(),
    title: v.string(),
    description: v.string(),
    coverAttachmentId: v.optional(v.id('attachments')),
    imageUrl: v.optional(v.string()),
    financialGoal: v.number(),
    financialRaised: v.number(),
    foodGoalUnits: v.number(),
    foodRaisedUnits: v.number(),
    foodUnitLabel: v.string(),
    currency: v.string(),
    startDate: v.string(),
    endDate: v.string(),
    province: v.string(),
    municipality: v.string(),
    collectionPoint: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    expectedBeneficiaries: v.number(),
    status: v.union(v.literal('active'), v.literal('paused'), v.literal('completed')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_status_created', ['status', 'createdAt'])
    .index('by_province', ['province'])
    .index('by_organization', ['organizationId'])
    .index('by_legacy_id', ['legacyId']),

  helpGroups: defineTable({
    legacyId: v.optional(v.string()),
    category: socialCategoryValidator,
    createdByUserId: v.optional(v.id('usersProfile')),
    name: v.string(),
    description: v.string(),
    organizerName: v.string(),
    organizerRole: v.string(),
    province: v.string(),
    municipality: v.string(),
    meetingPoint: v.string(),
    itemsCollecting: v.array(v.string()),
    whatsappLink: v.optional(v.string()),
    membersCount: v.number(),
    status: v.union(v.literal('active'), v.literal('paused')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_status_created', ['status', 'createdAt'])
    .index('by_province', ['province'])
    .index('by_legacy_id', ['legacyId']),

  donations: defineTable({
    legacyId: v.optional(v.string()),
    donorName: v.string(),
    donorEmailPrivate: v.optional(v.string()),
    isAnonymous: v.boolean(),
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
    currency: v.string(),
    foodDescription: v.optional(v.string()),
    paymentMethod: v.union(
      v.literal('multicaixa_express'),
      v.literal('multicaixa_ref'),
      v.literal('bank_transfer'),
      v.literal('mpesa'),
      v.literal('card'),
      v.literal('in_kind')
    ),
    transactionReference: v.string(),
    status: v.union(v.literal('pledged'), v.literal('verified_paid'), v.literal('cancelled')),
    verifiedBy: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_campaign', ['campaignId'])
    .index('by_status_created', ['status', 'createdAt'])
    .index('by_legacy_id', ['legacyId']),

  surpluses: defineTable({
    legacyId: v.optional(v.string()),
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
    description: v.string(),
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
    country: v.string(),
    province: v.string(),
    municipality: v.string(),
    address: v.string(),
    lat: v.number(),
    lng: v.number(),
    status: v.union(
      v.literal('available'),
      v.literal('reserved'),
      v.literal('picked_up'),
      v.literal('delivered'),
      v.literal('expired')
    ),
    reservedByOrgId: v.optional(v.id('organizations')),
    reservedByOrgName: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_status_created', ['status', 'createdAt'])
    .index('by_province', ['province'])
    .index('by_legacy_id', ['legacyId']),

  volunteers: defineTable({
    legacyId: v.optional(v.string()),
    userProfileId: v.optional(v.id('usersProfile')),
    name: v.string(),
    emailPrivate: v.optional(v.string()),
    phonePrivate: v.optional(v.string()),
    province: v.string(),
    municipality: v.string(),
    lat: v.number(),
    lng: v.number(),
    radiusKm: v.number(),
    interests: v.array(v.string()),
    availableDays: v.array(v.string()),
    hoursPerWeek: v.number(),
    hasVehicle: v.boolean(),
    tasksCompleted: v.number(),
    activeStatus: v.boolean(),
    createdAt: v.number(),
  })
    .index('by_province', ['province'])
    .index('by_active', ['activeStatus'])
    .index('by_legacy_id', ['legacyId']),

  volunteerTasks: defineTable({
    legacyId: v.optional(v.string()),
    category: socialCategoryValidator,
    organizationName: v.string(),
    title: v.string(),
    description: v.string(),
    province: v.string(),
    municipality: v.string(),
    dateLabel: v.string(),
    volunteersNeeded: v.number(),
    volunteersAssigned: v.number(),
    status: v.union(v.literal('open'), v.literal('filled'), v.literal('completed')),
    createdAt: v.number(),
  })
    .index('by_status', ['status'])
    .index('by_legacy_id', ['legacyId']),

  // ---------------------------------------------------------------------------
  // 6. Notificações, Configurações CMS, Métricas, Auditoria, Rate Limit e Migração
  // ---------------------------------------------------------------------------
  broadcasts: defineTable({
    legacyId: v.optional(v.string()),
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
    active: v.boolean(),
    createdBy: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_active_page', ['active', 'targetPage'])
    .index('by_created', ['createdAt']),

  siteSettings: defineTable({
    key: v.literal('primary'),
    platformTagline: v.string(),
    supportPhone: v.string(),
    supportEmail: v.string(),
    announcementBanner: v.string(),
    autoApproveRequests: v.boolean(),
    allowAnonymousSafetyReports: v.boolean(),
    enableSafetyAlerts: v.boolean(),
    maxReportsPerHour: v.number(),
    legalLastUpdated: v.string(),
    privacyPolicyText: v.string(),
    termsOfUseText: v.string(),
    pageTexts: v.record(v.string(), v.string()),
    platformSupport: v.object({
      enabled: v.boolean(),
      headline: v.string(),
      explanation: v.string(),
      bankName: v.string(),
      accountHolder: v.string(),
      ibanAngola: v.string(),
      multicaixaPhone: v.string(),
      internationalNote: v.string(),
      transparencyReports: v.array(
        v.object({
          id: v.string(),
          period: v.string(),
          title: v.string(),
          summary: v.string(),
          totalRaisedAOA: v.number(),
          totalSpentAOA: v.number(),
          publishedAt: v.string(),
        })
      ),
    }),
    updatedAt: v.number(),
    updatedBy: v.optional(v.string()),
  }).index('by_key', ['key']),

  analyticsDaily: defineTable({
    date: v.string(),
    page: v.string(),
    visits: v.number(),
    uniqueVisitors: v.number(),
    updatedAt: v.number(),
  })
    .index('by_date_page', ['date', 'page'])
    .index('by_date', ['date']),

  analyticsEvents: defineTable({
    date: v.string(),
    page: v.string(),
    event: v.string(),
    visitorHash: v.string(),
    createdAt: v.number(),
  })
    .index('by_created', ['createdAt'])
    .index('by_date_visitor', ['date', 'visitorHash']),

  auditLogs: defineTable({
    legacyId: v.optional(v.string()),
    actorUserId: v.optional(v.string()),
    actorName: v.string(),
    actorRole: v.string(),
    action: v.string(),
    entity: v.string(),
    entityId: v.string(),
    details: v.string(),
    outcome: v.optional(v.union(v.literal('success'), v.literal('denied'), v.literal('error'))),
    ipHash: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_created', ['createdAt'])
    .index('by_entity', ['entity', 'entityId'])
    .index('by_actor', ['actorUserId'])
    .index('by_action', ['action']),

  rateLimits: defineTable({
    bucketKey: v.string(),
    windowStart: v.number(),
    count: v.number(),
    expiresAt: v.number(),
  })
    .index('by_bucket_key', ['bucketKey'])
    .index('by_expires_at', ['expiresAt']),

  migrationLedger: defineTable({
    batchId: v.string(),
    sourceSystem: v.union(
      v.literal('legacy_json'),
      v.literal('neon_postgres'),
      v.literal('legacy_external')
    ),
    entityType: v.string(),
    legacyId: v.string(),
    convexId: v.string(),
    status: v.union(v.literal('migrated'), v.literal('skipped'), v.literal('failed')),
    details: v.optional(v.string()),
    migratedAt: v.number(),
  })
    .index('by_source_entity_legacy', ['sourceSystem', 'entityType', 'legacyId'])
    .index('by_batch', ['batchId']),
});
