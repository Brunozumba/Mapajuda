import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import type { GenericId } from 'convex/values';
import { describe, expect, it } from 'vitest';
import schema from '../../convex/schema';

const modules: Record<string, () => Promise<unknown>> = {
  ...import.meta.glob([
    '../../convex/*.ts',
    '!../../convex/schema.ts',
    '!../../convex/convex.config.ts',
    '!../../convex/auth.config.ts',
  ]),
  // Tells convex-test the root prefix ("../../convex/") without requiring a live CONVEX_DEPLOYMENT
  '../../convex/_generated/api.js': async () => ({}),
};

// Typed function references (works without requiring a live CONVEX_DEPLOYMENT / _generated folder)
const fn = {
  seedReferenceData: makeFunctionReference<'mutation'>('seed:seedReferenceData'),
  createPublicRequest: makeFunctionReference<'mutation'>('requests:createPublicRequest'),
  listPublicRequests: makeFunctionReference<'query'>('requests:listPublic'),
  trackPublicRequest: makeFunctionReference<'query'>('requests:trackPublicRequest'),
  listAdminRequests: makeFunctionReference<'query'>('requests:listAdmin'),
  confirmAnonymousResolution: makeFunctionReference<'mutation'>('requests:confirmAnonymousResolution'),
  orgBatchAssume: makeFunctionReference<'mutation'>('requests:orgBatchAssume'),
  orgResolveRequest: makeFunctionReference<'mutation'>('requests:orgResolveRequest'),
  adminAssignRequestToOrg: makeFunctionReference<'mutation'>('requests:adminAssignRequestToOrg'),
  adminUpdateRequest: makeFunctionReference<'mutation'>('requests:adminUpdateRequest'),
  adminDeleteRequest: makeFunctionReference<'mutation'>('requests:adminDeleteRequest'),
  completeOnboardingProfile: makeFunctionReference<'mutation'>('organizations:completeOnboardingProfile'),
  listPublicVerifiedOrgs: makeFunctionReference<'query'>('organizations:listPublicVerified'),
  getOrganizationDashboard: makeFunctionReference<'query'>('organizations:getOrganizationDashboard'),
  listOrganizationActivityHistory: makeFunctionReference<'query'>(
    'organizations:listOrganizationActivityHistory'
  ),
  addTeamMember: makeFunctionReference<'mutation'>('organizations:addTeamMember'),
  adminReviewOrganization: makeFunctionReference<'mutation'>('organizations:adminReviewOrganization'),
  adminListOrganizations: makeFunctionReference<'query'>('organizations:adminListOrganizations'),
  createCampaign: makeFunctionReference<'mutation'>('community:createCampaign'),
  getAdminDashboardCounts: makeFunctionReference<'query'>('admin:getAdminDashboardCounts'),
  moderateAccountAdmin: makeFunctionReference<'mutation'>('admin:moderateAccountAdmin'),
  upsertStaffAccessAdmin: makeFunctionReference<'mutation'>('admin:upsertStaffAccessAdmin'),
  listStaffAdmin: makeFunctionReference<'query'>('admin:listStaffAdmin'),
  updateSiteSettingsAdmin: makeFunctionReference<'mutation'>('admin:updateSiteSettingsAdmin'),
  createBroadcastAdmin: makeFunctionReference<'mutation'>('admin:createBroadcastAdmin'),
  recordVisit: makeFunctionReference<'mutation'>('analytics:recordVisit'),
  getPublicImpactMetrics: makeFunctionReference<'query'>('analytics:getPublicImpactMetrics'),
  getMetricsByProvinceAndCategory: makeFunctionReference<'query'>(
    'analytics:getMetricsByProvinceAndCategory'
  ),
  getSdgIndicators: makeFunctionReference<'query'>('analytics:getSdgIndicators'),
  getAdminVisitAnalytics: makeFunctionReference<'query'>('analytics:getAdminVisitAnalytics'),
  listAuditLogs: makeFunctionReference<'query'>('auditLogs:listAuditLogs'),
  getAuditSummary: makeFunctionReference<'query'>('auditLogs:getAuditSummary'),
};

function createTestBackend() {
  return convexTest(schema, modules);
}

async function seedSuperAdmin(
  t: ReturnType<typeof createTestBackend>,
  subject = 'auth-super-admin',
  email = 'superadmin@mapajuda.ao'
) {
  const now = Date.now();
  const profileId = await t.run(async (ctx) => {
    const id = await ctx.db.insert('usersProfile', {
      authUserId: subject,
      email,
      name: 'Super Administrador MapaJuda',
      phone: '+244 923 000 001',
      role: 'super_admin',
      entityType: 'outro',
      province: 'Luanda',
      municipality: 'Luanda',
      moderationStatus: 'active',
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('staffAccess', {
      userProfileId: id,
      name: 'Super Administrador MapaJuda',
      email,
      department: 'Direção Geral',
      accessLevel: 'super_admin',
      permissions: [
        'dashboard',
        'requests',
        'accounts',
        'points',
        'campaigns',
        'broadcasts',
        'cms_texts',
        'analytics',
        'audit_logs',
        'staff_manage',
        'settings',
        'attachments_view',
      ],
      status: 'active',
      addedBy: 'system',
      createdAt: now,
      updatedAt: now,
    });
    return id;
  });

  return {
    profileId,
    asSuperAdmin: t.withIdentity({ subject, email, name: 'Super Administrador MapaJuda' }),
  };
}

describe('MapaJuda Fase 3 — Backend Convex (Testes Reais)', () => {
  it('1. Submissão anónima de pedido de ajuda (sem conta, coordenadas com jitter, PIN hash-only)', async () => {
    const t = createTestBackend();

    const rawLat = -8.8383;
    const rawLng = 13.2344;
    const created = await t.mutation(fn.createPublicRequest, {
      category: 'alimentacao',
      isAnonymous: true,
      householdTotal: 5,
      childrenCount: 2,
      urgency: 'urgent',
      needs: ['Cesta básica', 'Leite infantil'],
      notes: 'Família em necessidade urgente no Cazenga.',
      province: 'Luanda',
      municipality: 'Cazenga',
      neighborhood: 'Tala Hady',
      lat: rawLat,
      lng: rawLng,
      contactPhone: '+244 923 555 888',
      clientFingerprint: 'citizen-test-1',
    });

    expect(created.requestId).toBeTruthy();
    expect(created.trackingCode).toMatch(/^MJ-[A-Z0-9]{6}$/);
    expect(created.request?.kind).toBe('help_request');
    expect(created.request?.isAnonymous).toBe(true);
    expect(created.request?.contactPhoneProtected).toContain('Anónimo');
    expect((created.request as Record<string, unknown>)?.trackingPinHash).toBeUndefined();
    expect((created.request as Record<string, unknown>)?.privateContactPhone).toBeUndefined();

    // Verify stored DB doc keeps hash (never plaintext PIN) and jittered coordinates
    const dbDoc = await t.run(async (ctx) =>
      ctx.db.get(created.requestId as GenericId<'helpRequests'>)
    );
    expect(dbDoc?.trackingPinHash).toBeTruthy();
    expect(dbDoc?.trackingPinHash).not.toBe(created.trackingCode);
    expect(dbDoc?.trackingPinHash?.length).toBe(64);
    expect(dbDoc?.lat !== rawLat || dbDoc?.lng !== rawLng).toBe(true);

    // Public list & tracking never leak hash or private contact
    const pub = await t.query(fn.listPublicRequests, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(pub.page).toHaveLength(1);
    expect((pub.page[0] as Record<string, unknown>).trackingPinHash).toBeUndefined();
    expect((pub.page[0] as Record<string, unknown>).privateContactPhone).toBeUndefined();

    const tracked = await t.query(fn.trackPublicRequest, { requestId: created.requestId });
    expect(tracked?.request.id).toBe(created.requestId);
    expect(tracked?.timeline.length).toBeGreaterThanOrEqual(1);
    expect((tracked?.request as Record<string, unknown>).trackingPinHash).toBeUndefined();
  });

  it('2. Submissão de pedidos sociais (anónimo e identificado sem obrigar a conta)', async () => {
    const t = createTestBackend();

    const waterAid = await t.mutation(fn.createPublicRequest, {
      category: 'agua',
      isAnonymous: true,
      urgency: 'urgent',
      needs: ['Abastecimento por cisterna / bidões'],
      notes: 'Famílias sem acesso a água potável há 4 dias.',
      province: 'Benguela',
      municipality: 'Lobito',
      neighborhood: 'Compão',
      contactPhone: '+244 912 333 444',
      clientFingerprint: 'citizen-water-1',
    });

    const energyAid = await t.mutation(fn.createPublicRequest, {
      category: 'energia',
      isAnonymous: false,
      submittedByName: 'Ana Paulo',
      urgency: 'high',
      needs: ['Lanternas ou painéis solares'],
      notes: 'Família com crianças em idade escolar precisa de iluminação solar.',
      province: 'Luanda',
      municipality: 'Viana',
      contactPhone: '+244 923 444 555',
      clientFingerprint: 'citizen-energy-2',
    });

    expect(waterAid.request?.kind).toBe('help_request');
    expect(waterAid.request?.status).toBe('approved');
    expect(energyAid.request?.kind).toBe('help_request');
    expect(energyAid.request?.status).toBe('approved');
    expect((waterAid.request as Record<string, unknown>)?.privateContactPhone).toBeUndefined();
    expect((energyAid.request as Record<string, unknown>)?.privateContactPhone).toBeUndefined();

    // Public list filters cleanly by social category
    const waterList = await t.query(fn.listPublicRequests, {
      paginationOpts: { numItems: 10, cursor: null },
      category: 'agua',
    });
    expect(waterList.page).toHaveLength(1);
    expect(waterList.page[0].category).toBe('agua');

    const energyList = await t.query(fn.listPublicRequests, {
      paginationOpts: { numItems: 10, cursor: null },
      category: 'energia',
    });
    expect(energyList.page).toHaveLength(1);
    expect(energyList.page[0].category).toBe('energia');
  });

  it('3. Rejeição de dados inválidos (campos vazios, fora de intervalo, esquema inválido)', async () => {
    const t = createTestBackend();

    // Empty province/municipality
    await expect(
      t.mutation(fn.createPublicRequest, {
        category: 'alimentacao',
        province: ' ',
        municipality: 'Luanda',
        notes: 'Descrição válida.',
      })
    ).rejects.toThrow();

    // Missing both needs and notes
    await expect(
      t.mutation(fn.createPublicRequest, {
        category: 'saude',
        province: 'Luanda',
        municipality: 'Cazenga',
        needs: [],
        notes: '   ',
      })
    ).rejects.toThrow();

    // Out-of-bounds householdTotal
    await expect(
      t.mutation(fn.createPublicRequest, {
        category: 'alimentacao',
        province: 'Luanda',
        municipality: 'Cazenga',
        householdTotal: 0,
        notes: 'Precisamos de apoio alimentar.',
      })
    ).rejects.toThrow();

    // Invalid schema enum value
    await expect(
      t.mutation(fn.createPublicRequest, {
        category: 'categoria_inexistente' as never,
        province: 'Luanda',
        municipality: 'Cazenga',
        notes: 'Teste inválido.',
      })
    ).rejects.toThrow();

    // Institutional onboarding without organizationName
    const asNewOrg = t.withIdentity({
      subject: 'auth-invalid-org',
      email: 'org@invalid.ao',
      name: 'Responsável',
    });
    await expect(
      asNewOrg.mutation(fn.completeOnboardingProfile, {
        name: 'Responsável',
        phone: '+244 923 111 222',
        role: 'ong',
        entityType: 'ong',
        organizationName: '',
        province: 'Luanda',
        municipality: 'Viana',
      })
    ).rejects.toThrow();
  });

  it('4. Confirmação por PIN (sem vazar dados privados nem permitir acesso a outros cidadãos)', async () => {
    const t = createTestBackend();

    const reqA = await t.mutation(fn.createPublicRequest, {
      category: 'alimentacao',
      isAnonymous: false,
      submittedByName: 'Cidadão A Privado',
      contactPhone: '+244 923 111 000',
      province: 'Luanda',
      municipality: 'Cazenga',
      notes: 'Pedido A com telefone privado.',
      clientFingerprint: 'fp-a',
    });

    const reqB = await t.mutation(fn.createPublicRequest, {
      category: 'saude',
      isAnonymous: false,
      submittedByName: 'Cidadão B Privado',
      contactPhone: '+244 923 999 000',
      province: 'Benguela',
      municipality: 'Benguela',
      notes: 'Pedido B de outro cidadão.',
      clientFingerprint: 'fp-b',
    });

    // PIN from Request A MUST fail against Request B and return no data
    const wrongCrossAttempt = await t.mutation(fn.confirmAnonymousResolution, {
      requestId: reqB.requestId,
      trackingCode: reqA.trackingCode,
      clientFingerprint: 'fp-attacker',
    });
    expect(wrongCrossAttempt.ok).toBe(false);
    expect(wrongCrossAttempt.code).toBe('INVALID_PIN');
    expect(wrongCrossAttempt.request).toBeNull();

    // Valid PIN confirms Request A
    const confirmed = await t.mutation(fn.confirmAnonymousResolution, {
      requestId: reqA.requestId,
      trackingCode: reqA.trackingCode,
      clientFingerprint: 'fp-a',
    });

    expect(confirmed.ok).toBe(true);
    expect(confirmed.request?.status).toBe('fulfilled');
    expect((confirmed.request as Record<string, unknown>)?.privateContactPhone).toBeUndefined();
    expect((confirmed.request as Record<string, unknown>)?.submittedByName).toBeUndefined();
    expect((confirmed.request as Record<string, unknown>)?.trackingPinHash).toBeUndefined();

    const tracked = await t.query(fn.trackPublicRequest, { requestId: reqA.requestId });
    expect(
      tracked?.timeline.some((e: { action: string }) => e.action === 'CITIZEN_CONFIRMED_RESOLUTION')
    ).toBe(true);
  });

  it('5. Bloqueio por excesso de tentativas de PIN (proteção anti força bruta)', async () => {
    const t = createTestBackend();

    const created = await t.mutation(fn.createPublicRequest, {
      category: 'alimentacao',
      province: 'Luanda',
      municipality: 'Viana',
      notes: 'Pedido para teste de força bruta no PIN.',
      clientFingerprint: 'fp-pin-lock',
    });

    for (let i = 1; i <= 4; i++) {
      const attempt = await t.mutation(fn.confirmAnonymousResolution, {
        requestId: created.requestId,
        trackingCode: `MJ-00000${i}`,
        clientFingerprint: `attacker-fp-${i}`,
      });
      expect(attempt.ok).toBe(false);
      expect(attempt.code).toBe('INVALID_PIN');
      expect(attempt.attemptsRemaining).toBe(5 - i);
    }

    const fifthAttempt = await t.mutation(fn.confirmAnonymousResolution, {
      requestId: created.requestId,
      trackingCode: 'MJ-000005',
      clientFingerprint: 'attacker-fp-5',
    });
    expect(fifthAttempt.ok).toBe(false);
    expect(fifthAttempt.code).toBe('PIN_LOCKED');
    expect(fifthAttempt.attemptsRemaining).toBe(0);

    // Verify lock flag is persisted in DB
    const lockedDoc = await t.run(async (ctx) =>
      ctx.db.get(created.requestId as GenericId<'helpRequests'>)
    );
    expect(lockedDoc?.trackingPinAttempts).toBe(5);
    expect(lockedDoc?.trackingPinLockedUntil).toBeGreaterThan(Date.now());

    // Even the REAL valid PIN must be rejected while locked
    const blockedRealPin = await t.mutation(fn.confirmAnonymousResolution, {
      requestId: created.requestId,
      trackingCode: created.trackingCode,
      clientFingerprint: 'legit-fp',
    });
    expect(blockedRealPin.ok).toBe(false);
    expect(blockedRealPin.code).toBe('PIN_LOCKED');
    expect(blockedRealPin.request).toBeNull();
  });

  it('6. Aprovação de ONG (gera selo verificado e cria ponto físico oficial)', async () => {
    const t = createTestBackend();
    const { asSuperAdmin } = await seedSuperAdmin(t);

    const asOrg = t.withIdentity({
      subject: 'auth-ong-1',
      email: 'contacto@solidaria.ao',
      name: 'Maria Domingos',
    });

    const onboard = await asOrg.mutation(fn.completeOnboardingProfile, {
      name: 'Maria Domingos',
      phone: '+244 923 400 500',
      role: 'ong',
      entityType: 'ong',
      organizationName: 'Associação Solidária de Viana',
      registrationCode: 'NIF-540123456',
      focusAreas: ['alimentacao', 'agua'],
      province: 'Luanda',
      municipality: 'Viana',
      physicalAddress: 'Rua Principal do Zango 2',
      hasPhysicalPoint: true,
    });

    expect(onboard.organizationId).toBeTruthy();

    // Before approval, not listed publicly
    const beforeList = await t.query(fn.listPublicVerifiedOrgs, {});
    expect(beforeList).toHaveLength(0);

    // Admin approves organization
    await asSuperAdmin.mutation(fn.adminReviewOrganization, {
      organizationId: onboard.organizationId!,
      approvalStatus: 'approved',
      centerLat: -8.903,
      centerLng: 13.374,
    });

    const afterList = await t.query(fn.listPublicVerifiedOrgs, {});
    expect(afterList).toHaveLength(1);
    expect(afterList[0].name).toBe('Associação Solidária de Viana');
    expect(afterList[0].verified).toBe(true);

    // Automatic physical distribution point created
    const points = await t.run(async (ctx) =>
      ctx.db
        .query('distributionPoints')
        .withIndex('by_organization', (q) => q.eq('organizationId', onboard.organizationId!))
        .collect()
    );
    expect(points).toHaveLength(1);
    expect(points[0].verifiedEntity).toBe(true);
  });

  it('7. Bloqueio de ONG pendente, rejeitada ou com conta suspensa', async () => {
    const t = createTestBackend();
    const { asSuperAdmin } = await seedSuperAdmin(t);

    const req = await t.mutation(fn.createPublicRequest, {
      category: 'alimentacao',
      province: 'Luanda',
      municipality: 'Viana',
      notes: 'Caso de apoio alimentar.',
    });

    const asPendingOrg = t.withIdentity({
      subject: 'auth-ong-pending',
      email: 'pendente@ong.ao',
      name: 'João Pendente',
    });

    const onboard = await asPendingOrg.mutation(fn.completeOnboardingProfile, {
      name: 'João Pendente',
      phone: '+244 923 700 100',
      role: 'ong',
      entityType: 'ong',
      organizationName: 'ONG Pendente Angola',
      province: 'Luanda',
      municipality: 'Viana',
    });

    // Pending org MUST be blocked from assuming cases, managing team, creating campaigns, viewing org dashboard
    await expect(
      asPendingOrg.mutation(fn.orgBatchAssume, { requestIds: [req.requestId] })
    ).rejects.toThrow();
    await expect(
      asPendingOrg.mutation(fn.addTeamMember, {
        name: 'Colaborador',
        email: 'colab@ong.ao',
      })
    ).rejects.toThrow();
    await expect(
      asPendingOrg.mutation(fn.createCampaign, {
        category: 'alimentacao',
        title: 'Campanha não autorizada',
        description: 'Teste de bloqueio.',
        province: 'Luanda',
        municipality: 'Viana',
        financialGoal: 100000,
        foodGoalUnits: 50,
      })
    ).rejects.toThrow();
    await expect(asPendingOrg.query(fn.getOrganizationDashboard, {})).rejects.toThrow();

    // Reject organization -> still blocked
    await asSuperAdmin.mutation(fn.adminReviewOrganization, {
      organizationId: onboard.organizationId!,
      approvalStatus: 'rejected',
      rejectionReason: 'Documentação incompleta.',
    });
    await expect(
      asPendingOrg.mutation(fn.orgBatchAssume, { requestIds: [req.requestId] })
    ).rejects.toThrow();

    // Approve organization, then SUSPEND its user account -> blocked by requireActiveAccount
    await asSuperAdmin.mutation(fn.adminReviewOrganization, {
      organizationId: onboard.organizationId!,
      approvalStatus: 'approved',
    });
    await asSuperAdmin.mutation(fn.moderateAccountAdmin, {
      userProfileId: onboard.profileId,
      moderationStatus: 'suspended',
      moderationReason: 'Auditoria preventiva.',
    });
    await expect(asPendingOrg.query(fn.getOrganizationDashboard, {})).rejects.toThrow();
    await expect(
      asPendingOrg.mutation(fn.orgBatchAssume, { requestIds: [req.requestId] })
    ).rejects.toThrow();
  });

  it('8. Atribuição de pedido (por ONG aprovada e por staff autorizado)', async () => {
    const t = createTestBackend();
    const { asSuperAdmin } = await seedSuperAdmin(t);

    const asOrg = t.withIdentity({
      subject: 'auth-ong-assign',
      email: 'equipa@ajuda.ao',
      name: 'Coordenação Ajuda',
    });
    const onboard = await asOrg.mutation(fn.completeOnboardingProfile, {
      name: 'Coordenação Ajuda',
      phone: '+244 923 800 900',
      role: 'ong',
      entityType: 'ong',
      organizationName: 'ONG Ajuda Activa',
      province: 'Luanda',
      municipality: 'Cazenga',
    });

    const req1 = await t.mutation(fn.createPublicRequest, {
      category: 'alimentacao',
      province: 'Luanda',
      municipality: 'Cazenga',
      notes: 'Pedido 1 para atribuição.',
      clientFingerprint: 'fp-assign-1',
    });
    const req2 = await t.mutation(fn.createPublicRequest, {
      category: 'agua',
      province: 'Luanda',
      municipality: 'Cazenga',
      notes: 'Pedido 2 para atribuição administrativa.',
      clientFingerprint: 'fp-assign-2',
    });

    // Assigning to unapproved org via admin must fail
    await expect(
      asSuperAdmin.mutation(fn.adminAssignRequestToOrg, {
        requestId: req2.requestId,
        organizationId: onboard.organizationId!,
      })
    ).rejects.toThrow();

    // Approve org
    await asSuperAdmin.mutation(fn.adminReviewOrganization, {
      organizationId: onboard.organizationId!,
      approvalStatus: 'approved',
    });

    // Org assumes req1
    const assumeRes = await asOrg.mutation(fn.orgBatchAssume, { requestIds: [req1.requestId] });
    expect(assumeRes.count).toBe(1);

    // Admin assigns req2 to approved org
    const assignRes = await asSuperAdmin.mutation(fn.adminAssignRequestToOrg, {
      requestId: req2.requestId,
      organizationId: onboard.organizationId!,
      notes: 'Prioridade máxima no Cazenga.',
    });
    expect(assignRes.ok).toBe(true);

    const dashboard = await asOrg.query(fn.getOrganizationDashboard, {});
    expect(dashboard.assignedCases).toHaveLength(2);
    expect(
      dashboard.assignedCases.every((c: { status: string }) => c.status === 'in_progress')
    ).toBe(true);

    const orgHistory = await asOrg.query(fn.listOrganizationActivityHistory, {});
    expect(orgHistory.length).toBeGreaterThanOrEqual(2);
  });

  it('9. Resolução de pedido (com relatório, comprovativo e isolamento entre ONGs)', async () => {
    const t = createTestBackend();
    const { asSuperAdmin } = await seedSuperAdmin(t);

    const asOrgA = t.withIdentity({ subject: 'auth-org-a', email: 'a@org.ao', name: 'Org A' });
    const asOrgB = t.withIdentity({ subject: 'auth-org-b', email: 'b@org.ao', name: 'Org B' });

    const orgA = await asOrgA.mutation(fn.completeOnboardingProfile, {
      name: 'Responsável A',
      phone: '+244 923 100 001',
      role: 'ong',
      entityType: 'ong',
      organizationName: 'ONG Alfa',
      province: 'Luanda',
      municipality: 'Cazenga',
    });
    const orgB = await asOrgB.mutation(fn.completeOnboardingProfile, {
      name: 'Responsável B',
      phone: '+244 923 100 002',
      role: 'ong',
      entityType: 'ong',
      organizationName: 'ONG Beta',
      province: 'Luanda',
      municipality: 'Cazenga',
    });

    await asSuperAdmin.mutation(fn.adminReviewOrganization, {
      organizationId: orgA.organizationId!,
      approvalStatus: 'approved',
    });
    await asSuperAdmin.mutation(fn.adminReviewOrganization, {
      organizationId: orgB.organizationId!,
      approvalStatus: 'approved',
    });

    const req = await t.mutation(fn.createPublicRequest, {
      category: 'alimentacao',
      province: 'Luanda',
      municipality: 'Cazenga',
      notes: 'Entrega de cestas básicas.',
      clientFingerprint: 'fp-resolve-1',
    });

    await asOrgA.mutation(fn.orgBatchAssume, { requestIds: [req.requestId] });

    // Org B cannot resolve a case assigned to Org A
    await expect(
      asOrgB.mutation(fn.orgResolveRequest, {
        requestId: req.requestId,
        resolutionSummary: 'Tentativa indevida de outra ONG.',
      })
    ).rejects.toThrow();

    // Verified R2 attachment metadata
    const attachmentId = await t.run(async (ctx) =>
      ctx.db.insert('attachments', {
        r2Key: 'proofs/2026/req-1.jpg',
        bucket: 'mapajuda-private',
        kind: 'image',
        declaredMimeType: 'image/jpeg',
        verifiedMimeType: 'image/jpeg',
        sizeBytes: 120_000,
        maxAllowedBytes: 5_000_000,
        exifStripped: true,
        visibility: 'restricted_case',
        status: 'verified',
        linkedEntityType: 'resolution_proof',
        linkedEntityId: req.requestId,
        uploadExpiresAt: Date.now() + 60_000,
        verifiedAt: Date.now(),
        createdAt: Date.now(),
      })
    );

    const resolved = await asOrgA.mutation(fn.orgResolveRequest, {
      requestId: req.requestId,
      resolutionSummary: 'Entregues 2 cestas básicas completas e água potável à família.',
      resolutionAttachmentId: attachmentId,
    });

    expect(resolved.request?.status).toBe('fulfilled');
    expect(resolved.request?.resolvedBy).toBe('ONG Alfa');
    expect(resolved.request?.resolutionSummary).toContain('2 cestas básicas');

    const assignments = await t.run(async (ctx) =>
      ctx.db
        .query('requestAssignments')
        .withIndex('by_request', (q) => q.eq('requestId', req.requestId))
        .collect()
    );
    expect(assignments[0].status).toBe('completed');
    expect(assignments[0].resolutionAttachmentId).toBe(attachmentId);
  });

  it('10. Permissões granulares de funcionários (analista vs moderador vs super admin)', async () => {
    const t = createTestBackend();
    await t.mutation(fn.seedReferenceData, {});
    const { asSuperAdmin, profileId: superAdminProfileId } = await seedSuperAdmin(t);

    const asAnalyst = t.withIdentity({
      subject: 'auth-analyst',
      email: 'analista@mapajuda.ao',
      name: 'Carlos Analista',
    });
    const asModerator = t.withIdentity({
      subject: 'auth-moderator',
      email: 'moderador@mapajuda.ao',
      name: 'Ana Moderadora',
    });
    const asCitizen = t.withIdentity({
      subject: 'auth-citizen-target',
      email: 'cidadao@angola.ao',
      name: 'Pedro Cidadão',
    });

    await asAnalyst.mutation(fn.completeOnboardingProfile, {
      name: 'Carlos Analista',
      phone: '+244 923 200 001',
      role: 'cidadao',
      entityType: 'cidadao',
      province: 'Luanda',
      municipality: 'Luanda',
    });
    await asModerator.mutation(fn.completeOnboardingProfile, {
      name: 'Ana Moderadora',
      phone: '+244 923 200 002',
      role: 'cidadao',
      entityType: 'cidadao',
      province: 'Luanda',
      municipality: 'Luanda',
    });
    const citizen = await asCitizen.mutation(fn.completeOnboardingProfile, {
      name: 'Pedro Cidadão',
      phone: '+244 923 200 003',
      role: 'cidadao',
      entityType: 'cidadao',
      province: 'Luanda',
      municipality: 'Viana',
    });

    // Super Admin grants granular permissions
    await asSuperAdmin.mutation(fn.upsertStaffAccessAdmin, {
      email: 'analista@mapajuda.ao',
      name: 'Carlos Analista',
      department: 'Dados e Impacto',
      accessLevel: 'analyst',
      permissions: ['dashboard', 'analytics'],
      status: 'active',
    });
    await asSuperAdmin.mutation(fn.upsertStaffAccessAdmin, {
      email: 'moderador@mapajuda.ao',
      name: 'Ana Moderadora',
      department: 'Moderação',
      accessLevel: 'moderator',
      permissions: ['dashboard', 'requests', 'accounts'],
      status: 'active',
    });

    const req = await t.mutation(fn.createPublicRequest, {
      category: 'saude',
      province: 'Luanda',
      municipality: 'Cazenga',
      notes: 'Caso de saúde comunitária.',
    });

    // Analyst CAN access dashboard & analytics
    const counts = await asAnalyst.query(fn.getAdminDashboardCounts, {});
    expect(counts.totalRequests).toBe(1);
    const analytics = await asAnalyst.query(fn.getAdminVisitAnalytics, {});
    expect(analytics.totalVisits).toBe(0);

    // Analyst CANNOT modify requests, accounts, staff, or settings
    await expect(
      asAnalyst.mutation(fn.adminUpdateRequest, {
        requestId: req.requestId,
        status: 'fulfilled',
      })
    ).rejects.toThrow();
    await expect(
      asAnalyst.mutation(fn.adminDeleteRequest, { requestId: req.requestId })
    ).rejects.toThrow();
    await expect(
      asAnalyst.mutation(fn.moderateAccountAdmin, {
        userProfileId: citizen.profileId,
        moderationStatus: 'suspended',
      })
    ).rejects.toThrow();
    await expect(asAnalyst.query(fn.listStaffAdmin, {})).rejects.toThrow();
    await expect(
      asAnalyst.mutation(fn.updateSiteSettingsAdmin, { autoApproveRequests: false })
    ).rejects.toThrow();

    // Moderator CAN update requests and suspend regular citizen, CANNOT suspend super_admin or change settings/staff
    const modUpdate = await asModerator.mutation(fn.adminUpdateRequest, {
      requestId: req.requestId,
      status: 'approved',
    });
    expect(modUpdate.request?.status).toBe('approved');

    await asModerator.mutation(fn.moderateAccountAdmin, {
      userProfileId: citizen.profileId,
      moderationStatus: 'suspended',
      moderationReason: 'Teste de moderação.',
    });
    await expect(
      asModerator.mutation(fn.moderateAccountAdmin, {
        userProfileId: superAdminProfileId,
        moderationStatus: 'banned',
      })
    ).rejects.toThrow();
    await expect(
      asModerator.mutation(fn.updateSiteSettingsAdmin, { maxReportsPerHour: 50 })
    ).rejects.toThrow();
    await expect(asModerator.query(fn.listStaffAdmin, {})).rejects.toThrow();
  });

  it('11. Bloqueio de operações administrativas não autorizadas (anónimo, cidadão, ONG)', async () => {
    const t = createTestBackend();
    const { asSuperAdmin } = await seedSuperAdmin(t);

    const req = await t.mutation(fn.createPublicRequest, {
      category: 'alimentacao',
      province: 'Luanda',
      municipality: 'Cazenga',
      notes: 'Registo protegido contra acesso indevido.',
    });

    const asCitizen = t.withIdentity({
      subject: 'auth-normal-citizen',
      email: 'normal@cidadao.ao',
      name: 'Cidadão Comum',
    });
    await asCitizen.mutation(fn.completeOnboardingProfile, {
      name: 'Cidadão Comum',
      phone: '+244 923 300 001',
      role: 'cidadao',
      entityType: 'cidadao',
      province: 'Luanda',
      municipality: 'Luanda',
    });

    const asOrg = t.withIdentity({
      subject: 'auth-approved-org-noadmin',
      email: 'org@parceira.ao',
      name: 'ONG Parceira',
    });
    const orgOnboard = await asOrg.mutation(fn.completeOnboardingProfile, {
      name: 'ONG Parceira',
      phone: '+244 923 300 002',
      role: 'ong',
      entityType: 'ong',
      organizationName: 'ONG Parceira',
      province: 'Luanda',
      municipality: 'Luanda',
    });
    await asSuperAdmin.mutation(fn.adminReviewOrganization, {
      organizationId: orgOnboard.organizationId!,
      approvalStatus: 'approved',
    });

    // Unauthenticated rejected
    await expect(t.query(fn.getAdminDashboardCounts, {})).rejects.toThrow();
    await expect(
      t.query(fn.listAdminRequests, { paginationOpts: { numItems: 10, cursor: null } })
    ).rejects.toThrow();
    await expect(
      t.mutation(fn.adminDeleteRequest, { requestId: req.requestId })
    ).rejects.toThrow();
    await expect(
      t.query(fn.listAuditLogs, { paginationOpts: { numItems: 10, cursor: null } })
    ).rejects.toThrow();

    // Authenticated citizen rejected
    await expect(asCitizen.query(fn.getAdminDashboardCounts, {})).rejects.toThrow();
    await expect(
      asCitizen.mutation(fn.adminDeleteRequest, { requestId: req.requestId })
    ).rejects.toThrow();
    await expect(
      asCitizen.mutation(fn.createBroadcastAdmin, {
        type: 'announcement',
        placement: 'top_banner',
        targetPage: 'all',
        title: 'Hack',
        message: 'Não autorizado',
        priority: 'high',
      })
    ).rejects.toThrow();

    // Approved ONG still CANNOT call admin operations
    await expect(asOrg.query(fn.getAdminDashboardCounts, {})).rejects.toThrow();
    await expect(
      asOrg.query(fn.adminListOrganizations, { paginationOpts: { numItems: 10, cursor: null } })
    ).rejects.toThrow();
    await expect(
      asOrg.query(fn.listAuditLogs, { paginationOpts: { numItems: 10, cursor: null } })
    ).rejects.toThrow();
  });

  it('12. Registo em auditLogs (autor, acção, entidade, timestamp, resultado)', async () => {
    const t = createTestBackend();
    const { asSuperAdmin } = await seedSuperAdmin(t);

    const req = await t.mutation(fn.createPublicRequest, {
      category: 'habitacao',
      province: 'Huambo',
      municipality: 'Huambo',
      notes: 'Pedido para auditoria.',
    });

    await asSuperAdmin.mutation(fn.adminUpdateRequest, {
      requestId: req.requestId,
      status: 'in_progress',
    });
    await asSuperAdmin.mutation(fn.createBroadcastAdmin, {
      type: 'notification',
      placement: 'top_banner',
      targetPage: 'all',
      title: 'Campanha Nacional',
      message: 'Aviso oficial publicado.',
      priority: 'normal',
    });
    await asSuperAdmin.mutation(fn.adminDeleteRequest, { requestId: req.requestId });

    const logs = await asSuperAdmin.query(fn.listAuditLogs, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    const actions = logs.page.map((l: { action: string }) => l.action);
    expect(actions).toContain('ADMIN_EDIT_REQUEST');
    expect(actions).toContain('ADMIN_CREATE_BROADCAST');
    expect(actions).toContain('ADMIN_DELETE_REQUEST');

    for (const entry of logs.page) {
      expect(entry.actorName).toBeTruthy();
      expect(entry.actorRole).toBeTruthy();
      expect(entry.entity).toBeTruthy();
      expect(entry.entityId).toBeTruthy();
      expect(entry.outcome).toBe('success');
      expect(typeof entry.createdAt).toBe('number');
    }

    const summary = await asSuperAdmin.query(fn.getAuditSummary, {});
    expect(summary.totalSampled).toBeGreaterThanOrEqual(3);
    expect(summary.byOutcome.success).toBeGreaterThanOrEqual(3);
  });

  it('13. Paginação (cursor sem duplicação e cobertura total)', async () => {
    const t = createTestBackend();

    for (let i = 1; i <= 12; i++) {
      await t.mutation(fn.createPublicRequest, {
        category: 'alimentacao',
        safeDisplayName: `Pedido Paginado #${i}`,
        province: 'Luanda',
        municipality: 'Cazenga',
        notes: `Necessidade alimentar #${i}`,
        clientFingerprint: `fp-page-${i}`,
      });
    }

    const page1 = await t.query(fn.listPublicRequests, {
      paginationOpts: { numItems: 5, cursor: null },
    });
    expect(page1.page).toHaveLength(5);
    expect(page1.isDone).toBe(false);
    expect(page1.continueCursor).toBeTruthy();

    const page2 = await t.query(fn.listPublicRequests, {
      paginationOpts: { numItems: 5, cursor: page1.continueCursor },
    });
    expect(page2.page).toHaveLength(5);
    expect(page2.isDone).toBe(false);

    const page3 = await t.query(fn.listPublicRequests, {
      paginationOpts: { numItems: 5, cursor: page2.continueCursor },
    });
    expect(page3.page).toHaveLength(2);
    expect(page3.isDone).toBe(true);

    const allIds = [...page1.page, ...page2.page, ...page3.page].map((r: { id: string }) => r.id);
    expect(new Set(allIds).size).toBe(12);
  });

  it('14. Filtros (província, município, categoria, urgência e estado)', async () => {
    const t = createTestBackend();
    const { asSuperAdmin } = await seedSuperAdmin(t);

    const r1 = await t.mutation(fn.createPublicRequest, {
      category: 'alimentacao',
      urgency: 'urgent',
      province: 'Luanda',
      municipality: 'Cazenga',
      notes: 'Caso urgente de alimentação no Cazenga.',
      clientFingerprint: 'fp-f1',
    });
    await t.mutation(fn.createPublicRequest, {
      category: 'alimentacao',
      urgency: 'normal',
      province: 'Luanda',
      municipality: 'Viana',
      notes: 'Caso normal de alimentação em Viana.',
      clientFingerprint: 'fp-f2',
    });
    await t.mutation(fn.createPublicRequest, {
      category: 'agua',
      urgency: 'high',
      province: 'Benguela',
      municipality: 'Lobito',
      notes: 'Falta de água no Lobito.',
      clientFingerprint: 'fp-f3',
    });
    const r4 = await t.mutation(fn.createPublicRequest, {
      category: 'saude',
      urgency: 'urgent',
      province: 'Huambo',
      municipality: 'Huambo',
      notes: 'Medicamentos no Huambo.',
      clientFingerprint: 'fp-f4',
    });

    await asSuperAdmin.mutation(fn.adminUpdateRequest, {
      requestId: r4.requestId,
      status: 'fulfilled',
    });

    const byProvince = await t.query(fn.listPublicRequests, {
      paginationOpts: { numItems: 20, cursor: null },
      province: 'Luanda',
    });
    expect(byProvince.page).toHaveLength(2);

    const byMunicipality = await t.query(fn.listPublicRequests, {
      paginationOpts: { numItems: 20, cursor: null },
      province: 'Luanda',
      municipality: 'Cazenga',
    });
    expect(byMunicipality.page).toHaveLength(1);
    expect(byMunicipality.page[0].id).toBe(r1.requestId);

    const byCategory = await t.query(fn.listPublicRequests, {
      paginationOpts: { numItems: 20, cursor: null },
      category: 'agua',
    });
    expect(byCategory.page).toHaveLength(1);
    expect(byCategory.page[0].municipality).toBe('Lobito');

    const byUrgency = await t.query(fn.listPublicRequests, {
      paginationOpts: { numItems: 20, cursor: null },
      urgency: 'urgent',
    });
    expect(byUrgency.page).toHaveLength(2);

    const byStatus = await t.query(fn.listPublicRequests, {
      paginationOpts: { numItems: 20, cursor: null },
      status: 'fulfilled',
    });
    expect(byStatus.page).toHaveLength(1);
    expect(byStatus.page[0].id).toBe(r4.requestId);

    // Also verify public province/category & SDG aggregations expose zero PII
    const agg = await t.query(fn.getMetricsByProvinceAndCategory, {});
    expect(agg.byProvince['Luanda'].totalRequests).toBe(2);
    expect(agg.byProvince['Benguela'].totalRequests).toBe(1);
    expect(agg.byCategory['saude'].resolved).toBe(1);

    const sdgs = await t.query(fn.getSdgIndicators, {});
    expect(sdgs.length).toBe(9);
  });

  it('15. Integridade em operações concorrentes (visitas e submissões simultâneas sem perda de dados)', async () => {
    const t = createTestBackend();
    const { asSuperAdmin } = await seedSuperAdmin(t);

    // 10 concurrent visits from distinct visitors on the same page/day
    await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        t.mutation(fn.recordVisit, {
          page: 'map',
          event: 'page_view',
          visitorId: `concurrent-visitor-${idx + 1}`,
        })
      )
    );

    // 6 concurrent public requests
    const concurrentReqs = await Promise.all(
      Array.from({ length: 6 }, (_, idx) =>
        t.mutation(fn.createPublicRequest, {
          category: idx % 2 === 0 ? 'alimentacao' : 'agua',
          province: 'Luanda',
          municipality: 'Cazenga',
          notes: `Submissão concorrente #${idx + 1}`,
          clientFingerprint: `concurrent-req-${idx + 1}`,
        })
      )
    );

    const visitStats = await asSuperAdmin.query(fn.getAdminVisitAnalytics, {});
    expect(visitStats.totalVisits).toBe(10);
    expect(visitStats.uniqueVisitors).toBe(10);
    expect(visitStats.byPage['map']).toBe(10);

    const ids = new Set(concurrentReqs.map((r) => r.requestId));
    const pins = new Set(concurrentReqs.map((r) => r.trackingCode));
    expect(ids.size).toBe(6);
    expect(pins.size).toBe(6);

    const impact = await t.query(fn.getPublicImpactMetrics, {});
    expect(impact.activeCasesCount).toBe(6);
  });
});
