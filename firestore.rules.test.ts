/**
 * Phase 0 Security Test Specification for MapaJuda Angola Firestore Rules.
 * Verifies that all "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 *
 * Run against the Firebase Emulator Suite when testing locally with @firebase/rules-unit-testing.
 */

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedByPillar: string;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'Self-Assigned Admin Role & Verification Escalation',
    operation: 'create',
    path: '/users/attacker_uid',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: {
      uid: 'attacker_uid',
      displayName: 'Fake Admin',
      entityType: 'ong',
      role: 'admin',
      approvalStatus: 'approved',
      verified: true,
      suspended: false,
      province: 'Luanda',
      municipality: 'Viana',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 2 & 4 (Validation Blueprint + RBAC Self-Assignment Block)',
  },
  {
    id: 2,
    name: 'Shadow / Ghost Field Injection on HelpRequest',
    operation: 'create',
    path: '/help_requests/req_shadow_1',
    auth: { uid: 'user_1', email: 'user1@example.com', email_verified: true },
    payload: {
      ownerId: 'user_1',
      visibility: 'public',
      category: 'agua',
      beneficiaryType: 'family',
      safeDisplayName: 'Família em Viana',
      isAnonymous: true,
      householdTotal: 4,
      childrenCount: 2,
      elderlyCount: 0,
      urgency: 'high',
      needs: ['Água potável'],
      country: 'Angola',
      province: 'Luanda',
      municipality: 'Viana',
      neighborhood: 'Km 12',
      lat: -8.9,
      lng: 13.37,
      status: 'approved',
      ghostPrivilegeFlag: true,
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 2 (Strict hasOnly Key Guard)',
  },
  {
    id: 3,
    name: 'Owner UID Spoofing on Campaign Create',
    operation: 'create',
    path: '/campaigns/camp_spoof_1',
    auth: { uid: 'user_1', email: 'user1@example.com', email_verified: true },
    payload: {
      ownerId: 'victim_org_uid',
      visibility: 'public',
      category: 'alimentacao',
      organizationName: 'ONG Legítima',
      title: 'Campanha Falsa',
      description: 'Tentativa de criar campanha em nome de outra entidade.',
      financialGoal: 100000,
      financialRaised: 0,
      foodGoalUnits: 50,
      foodRaisedUnits: 0,
      foodUnitLabel: 'cestas',
      currency: 'AOA',
      province: 'Luanda',
      municipality: 'Cazenga',
      expectedBeneficiaries: 50,
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 2 (Identity Integrity)',
  },
  {
    id: 4,
    name: 'Cross-User PII Read Attempt',
    operation: 'get',
    path: '/users/victim_uid/private/info',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 6 (Split Collection PII Isolation)',
  },
  {
    id: 5,
    name: 'Unverified Admin Email Spoof Attack',
    operation: 'create',
    path: '/admins/attacker_uid',
    auth: { uid: 'attacker_uid', email: 'brunoleonardo1008@gmail.com', email_verified: false },
    payload: {
      uid: 'attacker_uid',
      grantedBy: 'attacker_uid',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Phase 5 (Email Spoofing Gate: email_verified == true)',
  },
  {
    id: 6,
    name: 'Terminal State Bypass on Fulfilled HelpRequest',
    operation: 'update',
    path: '/help_requests/req_fulfilled_1',
    auth: { uid: 'user_1', email: 'user1@example.com', email_verified: true },
    payload: {
      status: 'approved',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Phase 4.6 (Terminal State Locking)',
  },
  {
    id: 7,
    name: 'Immutable Field Tampering (ownerId & createdAt)',
    operation: 'update',
    path: '/campaigns/camp_1',
    auth: { uid: 'user_1', email: 'user1@example.com', email_verified: true },
    payload: {
      ownerId: 'new_owner',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Phase 4.12 (Immortal Field Rule)',
  },
  {
    id: 8,
    name: 'Resource Poisoning via Oversized/Invalid Document ID',
    operation: 'create',
    path: `/help_requests/${'a'.repeat(150)}`,
    auth: { uid: 'user_1', email: 'user1@example.com', email_verified: true },
    payload: {
      ownerId: 'user_1',
      visibility: 'public',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 3 (Path Variable Hardening: isValidId)',
  },
  {
    id: 9,
    name: 'Denial-of-Wallet Oversized String Payload',
    operation: 'create',
    path: '/help_requests/req_huge_1',
    auth: { uid: 'user_1', email: 'user1@example.com', email_verified: true },
    payload: {
      ownerId: 'user_1',
      notes: 'X'.repeat(5000),
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 2 & 3 (Mandatory .size() Bounds)',
  },
  {
    id: 10,
    name: 'Unbounded Array Overflow on HelpGroup itemsCollecting',
    operation: 'create',
    path: '/help_groups/grp_overflow_1',
    auth: { uid: 'user_1', email: 'user1@example.com', email_verified: true },
    payload: {
      ownerId: 'user_1',
      itemsCollecting: Array.from({ length: 15 }, (_, i) => `item_${i}`),
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 5 (Total Array Guarding: size() <= 10)',
  },
  {
    id: 11,
    name: 'Non-Atomic Orphan HelpGroup Member Write',
    operation: 'create',
    path: '/help_groups/grp_active_1/members/user_2',
    auth: { uid: 'user_2', email: 'user2@example.com', email_verified: true },
    payload: {
      uid: 'user_2',
      groupId: 'grp_active_1',
      displayName: 'Voluntário Teste',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 1 & 7 (Master Gate + getAfter Atomicity Guarantee)',
  },
  {
    id: 12,
    name: 'Cross-Donor Donation Collection Scraping',
    operation: 'list',
    path: '/donations',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 8 (Secure List Queries: resource.data.donorId == request.auth.uid)',
  },
];
