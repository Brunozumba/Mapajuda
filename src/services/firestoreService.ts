import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  limit,
  serverTimestamp,
  increment,
  Timestamp,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, OperationType, handleFirestoreError } from '../firebase';
import type {
  AccountApprovalStatus,
  AccountModerationStatus,
  AccountRole,
  AccountUser,
  AdminBroadcast,
  AuditLog,
  BroadcastPlacement,
  BroadcastTargetPage,
  BroadcastType,
  Campaign,
  DistributionPoint,
  Donation,
  EntityCategoryType,
  HelpGroup,
  HelpRequest,
  OrgTeamMember,
  PageTextsConfig,
  RequestStatus,
  SiteConfig,
  SocialCategory,
  StaffAccessLevel,
  StaffMember,
  StaffPermission,
  TransparencyReportItem,
  UrgencyLevel,
  Volunteer,
  VolunteerTask,
} from '../types';
import { DEFAULT_PAGE_TEXTS } from './pageTextDefaults';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'brunoleonardo1008@gmail.com';

const VALID_CATEGORIES: SocialCategory[] = [
  'alimentacao',
  'agua',
  'energia',
  'saude',
  'habitacao',
  'educacao',
  'emprego',
  'vulneraveis',
  'seguranca',
];

function clampStr(value: unknown, maxLen: number, fallback = ''): string {
  const raw = typeof value === 'string' ? value.trim() : fallback;
  return raw.slice(0, maxLen);
}

function clampMinStr(value: unknown, minLen: number, maxLen: number, fallback: string): string {
  const clamped = clampStr(value, maxLen, fallback);
  return clamped.length >= minLen ? clamped : fallback.slice(0, maxLen);
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (cleaned.length >= 1) return cleaned;
  return `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function generateDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return sanitizeId(`${prefix}_${rand}`);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return new Date().toISOString();
}

function safeCategory(cat: unknown): SocialCategory {
  return VALID_CATEGORIES.includes(cat as SocialCategory)
    ? (cat as SocialCategory)
    : 'alimentacao';
}

export interface FirebaseRegistrationMeta {
  displayName?: string;
  organizationName?: string;
  entityType?: EntityCategoryType;
  role?: Exclude<AccountRole, 'admin'>;
  province?: string;
  municipality?: string;
  focusAreas?: SocialCategory[];
  hasPhysicalPoint?: boolean;
  phone?: string;
  registrationCode?: string;
  physicalAddress?: string;
}

export async function checkIsFirebaseAdmin(firebaseUser: FirebaseUser): Promise<boolean> {
  if (!firebaseUser.emailVerified) return false;
  if (firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', firebaseUser.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchOrgTeamFromFirestore(uid: string): Promise<OrgTeamMember[]> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/team`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', safeUid, 'team'), where('ownerId', '==', safeUid), limit(50))
    );
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        name: String(d.name || 'Colaborador'),
        email: String(d.email || ''),
        roleTitle: String(d.roleTitle || 'Equipa'),
        addedAt: toIsoString(d.addedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addOrgTeamMemberInFirestore(
  uid: string,
  payload: { name: string; email: string; roleTitle: string }
): Promise<OrgTeamMember> {
  const safeUid = sanitizeId(uid);
  const memberId = generateDocId('tm');
  const path = `users/${safeUid}/team/${memberId}`;
  const docData = {
    ownerId: safeUid,
    name: clampMinStr(payload.name, 2, 120, 'Colaborador'),
    email: clampMinStr(payload.email, 3, 160, 'equipa@mapajuda.ao'),
    roleTitle: clampMinStr(payload.roleTitle, 2, 80, 'Coordenador'),
    addedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', safeUid, 'team', memberId), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return {
    id: memberId,
    name: docData.name,
    email: docData.email,
    roleTitle: docData.roleTitle,
    addedAt: new Date().toISOString(),
  };
}

export async function removeOrgTeamMemberInFirestore(
  uid: string,
  memberId: string
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const safeMemberId = sanitizeId(memberId);
  const path = `users/${safeUid}/team/${safeMemberId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'team', safeMemberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncFirebaseUserProfile(
  firebaseUser: FirebaseUser,
  meta?: FirebaseRegistrationMeta
): Promise<{ account: AccountUser; isAdmin: boolean }> {
  const uid = sanitizeId(firebaseUser.uid);
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;
  const isAdmin = await checkIsFirebaseAdmin(firebaseUser);

  try {
    const [userSnap, privateSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDoc(doc(db, 'users', uid, 'private', 'info')),
    ]);

    if (!userSnap.exists()) {
      const safeDisplayName = clampMinStr(
        meta?.displayName || firebaseUser.displayName,
        2,
        120,
        'Parceiro MapaJuda'
      );
      const safeOrgName = clampStr(meta?.organizationName || '', 160);
      const safeEntityType: EntityCategoryType = meta?.entityType || 'cidadao';
      const safeRole: Exclude<AccountRole, 'admin'> =
        meta?.role && ['cidadao', 'ong', 'empresa', 'governo'].includes(meta.role)
          ? meta.role
          : 'cidadao';
      const safeProvince = clampMinStr(meta?.province, 2, 80, 'Luanda');
      const safeMunicipality = clampMinStr(meta?.municipality, 2, 80, 'Luanda');
      const safeFocusAreas = (meta?.focusAreas || ['alimentacao'])
        .filter((c) => VALID_CATEGORIES.includes(c))
        .slice(0, 9);

      const batch = writeBatch(db);
      const publicPayload: Record<string, unknown> = {
        uid,
        displayName: safeDisplayName,
        entityType: safeEntityType,
        role: safeRole,
        approvalStatus: 'pending_approval',
        verified: false,
        suspended: false,
        province: safeProvince,
        municipality: safeMunicipality,
        focusAreas: safeFocusAreas,
        hasPhysicalPoint: Boolean(meta?.hasPhysicalPoint),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safeOrgName) {
        publicPayload.organizationName = safeOrgName;
      }

      const privatePayload: Record<string, unknown> = {
        uid,
        email: clampMinStr(firebaseUser.email, 3, 160, 'conta@mapajuda.ao'),
        updatedAt: serverTimestamp(),
      };
      if (meta?.phone?.trim()) privatePayload.phone = clampStr(meta.phone, 40);
      if (meta?.registrationCode?.trim()) {
        privatePayload.registrationCode = clampStr(meta.registrationCode, 80);
      }
      if (meta?.physicalAddress?.trim()) {
        privatePayload.physicalAddress = clampStr(meta.physicalAddress, 240);
      }

      batch.set(doc(db, 'users', uid), publicPayload);
      batch.set(doc(db, 'users', uid, 'private', 'info'), privatePayload);
      await batch.commit();

      const account: AccountUser = {
        id: uid,
        name: safeDisplayName,
        organizationName: safeOrgName || undefined,
        entityType: safeEntityType,
        focusAreas: safeFocusAreas,
        hasPhysicalPoint: Boolean(meta?.hasPhysicalPoint),
        physicalAddress: meta?.physicalAddress?.trim() || undefined,
        registrationCode: meta?.registrationCode?.trim() || undefined,
        email: String(privatePayload.email),
        phone: meta?.phone?.trim() || '',
        role: isAdmin ? 'admin' : safeRole,
        province: safeProvince,
        municipality: safeMunicipality,
        approvalStatus: isAdmin ? 'approved' : 'pending_approval',
        verified: isAdmin,
        suspended: false,
        teamMembers: [],
        createdAt: new Date().toISOString(),
      };

      return { account, isAdmin };
    }

    const d = userSnap.data();
    const priv = privateSnap.exists() ? privateSnap.data() : {};

    if (meta && (meta.organizationName || meta.province || meta.phone)) {
      const updates: Record<string, unknown> = {
        displayName: clampMinStr(meta.displayName || d.displayName, 2, 120, 'Parceiro'),
        province: clampMinStr(meta.province || d.province, 2, 80, 'Luanda'),
        municipality: clampMinStr(meta.municipality || d.municipality, 2, 80, 'Luanda'),
        hasPhysicalPoint: Boolean(meta.hasPhysicalPoint ?? d.hasPhysicalPoint),
        updatedAt: serverTimestamp(),
      };
      if (meta.organizationName?.trim()) {
        updates.organizationName = clampStr(meta.organizationName, 160);
      }
      if (meta.focusAreas && meta.focusAreas.length > 0) {
        updates.focusAreas = meta.focusAreas.slice(0, 9);
      }
      await updateDoc(doc(db, 'users', uid), updates);

      const privUpdates: Record<string, unknown> = {
        email: clampMinStr(firebaseUser.email || priv.email, 3, 160, 'conta@mapajuda.ao'),
        updatedAt: serverTimestamp(),
      };
      if (meta.phone?.trim()) privUpdates.phone = clampStr(meta.phone, 40);
      if (meta.registrationCode?.trim()) {
        privUpdates.registrationCode = clampStr(meta.registrationCode, 80);
      }
      if (meta.physicalAddress?.trim()) {
        privUpdates.physicalAddress = clampStr(meta.physicalAddress, 240);
      }
      if (privateSnap.exists()) {
        await updateDoc(doc(db, 'users', uid, 'private', 'info'), privUpdates);
      } else {
        await setDoc(doc(db, 'users', uid, 'private', 'info'), { uid, ...privUpdates });
      }
    }

    const teamMembers = await fetchOrgTeamFromFirestore(uid).catch(() => []);

    const account: AccountUser = {
      id: uid,
      name: String(meta?.displayName || d.displayName || firebaseUser.displayName || 'Parceiro'),
      organizationName: (meta?.organizationName || d.organizationName || undefined) as
        | string
        | undefined,
      entityType: (d.entityType || 'cidadao') as EntityCategoryType,
      focusAreas: (Array.isArray(d.focusAreas) ? d.focusAreas : ['alimentacao']) as SocialCategory[],
      hasPhysicalPoint: Boolean(d.hasPhysicalPoint),
      physicalAddress: (meta?.physicalAddress || priv.physicalAddress || undefined) as
        | string
        | undefined,
      registrationCode: (meta?.registrationCode || priv.registrationCode || undefined) as
        | string
        | undefined,
      email: String(priv.email || firebaseUser.email || ''),
      phone: String(meta?.phone || priv.phone || ''),
      role: isAdmin ? 'admin' : ((d.role || 'cidadao') as AccountRole),
      province: String(meta?.province || d.province || 'Luanda'),
      municipality: String(meta?.municipality || d.municipality || 'Luanda'),
      approvalStatus: isAdmin
        ? 'approved'
        : ((d.approvalStatus || 'pending_approval') as AccountApprovalStatus),
      verified: isAdmin || Boolean(d.verified),
      suspended: Boolean(d.suspended),
      teamMembers,
      createdAt: toIsoString(d.createdAt),
    };

    return { account, isAdmin };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${userPath} / ${privatePath}`);
  }
}

export interface FirestorePublicSnapshot {
  helpRequests: HelpRequest[];
  campaigns: Campaign[];
  helpGroups: HelpGroup[];
  distributionPoints: DistributionPoint[];
  volunteers: Volunteer[];
  volunteerTasks: VolunteerTask[];
  broadcasts: AdminBroadcast[];
  siteSettingsPatch?: Partial<SiteConfig>;
  transparencyReports: TransparencyReportItem[];
}

export async function fetchPublicFirestoreSnapshot(): Promise<FirestorePublicSnapshot> {
  const [reqSnap, campSnap, grpSnap, ptSnap, volSnap, taskSnap, settingsSnap, reportsSnap, bcSnap] =
    await Promise.all([
      (async () => {
        try {
          return await getDocs(
            query(collection(db, 'help_requests'), where('visibility', '==', 'public'), limit(50))
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, 'help_requests');
        }
      })(),
      (async () => {
        try {
          return await getDocs(
            query(collection(db, 'campaigns'), where('visibility', '==', 'public'), limit(50))
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, 'campaigns');
        }
      })(),
      (async () => {
        try {
          return await getDocs(
            query(collection(db, 'help_groups'), where('visibility', '==', 'public'), limit(50))
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, 'help_groups');
        }
      })(),
      (async () => {
        try {
          return await getDocs(
            query(
              collection(db, 'distribution_points'),
              where('visibility', '==', 'public'),
              limit(50)
            )
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, 'distribution_points');
        }
      })(),
      (async () => {
        try {
          return await getDocs(
            query(collection(db, 'volunteers'), where('visibility', '==', 'public'), limit(50))
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, 'volunteers');
        }
      })(),
      (async () => {
        try {
          return await getDocs(
            query(collection(db, 'volunteer_tasks'), where('visibility', '==', 'public'), limit(50))
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, 'volunteer_tasks');
        }
      })(),
      (async () => {
        try {
          return await getDoc(doc(db, 'site_settings', 'main'));
        } catch {
          return null;
        }
      })(),
      (async () => {
        try {
          return await getDocs(
            query(
              collection(db, 'site_settings', 'main', 'transparency_reports'),
              where('visibility', '==', 'public'),
              limit(30)
            )
          );
        } catch {
          return null;
        }
      })(),
      (async () => {
        try {
          return await getDocs(
            query(collection(db, 'admin_broadcasts'), where('visibility', '==', 'public'), limit(40))
          );
        } catch {
          return null;
        }
      })(),
    ]);

  const helpRequests: HelpRequest[] = reqSnap.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      id: docSnap.id,
      requesterId: String(d.ownerId || ''),
      category: safeCategory(d.category),
      beneficiaryType: (d.beneficiaryType || 'family') as HelpRequest['beneficiaryType'],
      safeDisplayName: String(d.safeDisplayName || 'Pedido Comunitário'),
      isAnonymous: Boolean(d.isAnonymous),
      trackingCode: d.trackingCode ? String(d.trackingCode) : undefined,
      householdTotal: Number(d.householdTotal || 1),
      childrenCount: Number(d.childrenCount || 0),
      elderlyCount: Number(d.elderlyCount || 0),
      urgency: (d.urgency || 'normal') as HelpRequest['urgency'],
      needs: Array.isArray(d.needs) ? d.needs.map(String) : [],
      notes: d.notes ? String(d.notes) : undefined,
      country: String(d.country || 'Angola'),
      province: String(d.province || 'Luanda'),
      municipality: String(d.municipality || 'Luanda'),
      neighborhood: String(d.neighborhood || ''),
      lat: Number(d.lat ?? -8.8383),
      lng: Number(d.lng ?? 13.2344),
      status: (d.status || 'approved') as RequestStatus,
      contactPhoneProtected: 'Protegido (Lei n.º 22/11)',
      matchedOrgId: d.matchedOrgId ? String(d.matchedOrgId) : undefined,
      matchedOrgName: d.matchedOrgName ? String(d.matchedOrgName) : undefined,
      resolutionSummary: d.resolutionSummary ? String(d.resolutionSummary) : undefined,
      spamReportsCount: Number(d.spamReportsCount || 0),
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };
  });

  const campaigns: Campaign[] = campSnap.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      id: docSnap.id,
      category: safeCategory(d.category),
      organizationId: String(d.ownerId || ''),
      organizationName: String(d.organizationName || 'Parceiro MapaJuda'),
      title: String(d.title || 'Campanha Solidária'),
      description: String(d.description || ''),
      imageUrl: String(
        d.imageUrl ||
          'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=900&q=80'
      ),
      financialGoal: Number(d.financialGoal || 0),
      financialRaised: Number(d.financialRaised || 0),
      foodGoalUnits: Number(d.foodGoalUnits || 0),
      foodRaisedUnits: Number(d.foodRaisedUnits || 0),
      foodUnitLabel: String(d.foodUnitLabel || 'cestas básicas'),
      currency: String(d.currency || 'AOA'),
      startDate: String(d.startDate || new Date().toISOString().slice(0, 10)),
      endDate: String(d.endDate || ''),
      province: String(d.province || 'Luanda'),
      municipality: String(d.municipality || 'Luanda'),
      collectionPoint: d.collectionPoint ? String(d.collectionPoint) : undefined,
      expectedBeneficiaries: Number(d.expectedBeneficiaries || 50),
      status: (d.status || 'active') as Campaign['status'],
    };
  });

  const helpGroups: HelpGroup[] = grpSnap.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      id: docSnap.id,
      category: safeCategory(d.category),
      name: String(d.name || 'Grupo de Recolha'),
      description: String(d.description || ''),
      organizerName: String(d.organizerName || 'Comunidade'),
      organizerRole: (d.organizerRole || 'cidadao') as AccountRole,
      province: String(d.province || 'Luanda'),
      municipality: String(d.municipality || 'Luanda'),
      meetingPoint: String(d.meetingPoint || ''),
      itemsCollecting: Array.isArray(d.itemsCollecting) ? d.itemsCollecting.map(String) : [],
      membersCount: Number(d.membersCount || 1),
      status: (d.status || 'active') as HelpGroup['status'],
      createdAt: toIsoString(d.createdAt),
    };
  });

  const distributionPoints: DistributionPoint[] = ptSnap.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      id: docSnap.id,
      category: safeCategory(d.category),
      organizationId: String(d.ownerId || ''),
      organizationName: String(d.organizationName || 'Parceiro MapaJuda'),
      verifiedEntity: Boolean(d.verifiedEntity),
      name: String(d.name || 'Ponto de Apoio'),
      addressApprox: String(d.addressApprox || ''),
      province: String(d.province || 'Luanda'),
      municipality: String(d.municipality || 'Luanda'),
      lat: Number(d.lat ?? -8.8383),
      lng: Number(d.lng ?? 13.2344),
      daysOfWeek: String(d.daysOfWeek || 'Seg - Sáb'),
      operatingHours: String(d.operatingHours || '08:00 - 17:00'),
      supportType: String(d.supportType || 'Apoio Social'),
      capacityPerDay: String(d.capacityPerDay || '50 pessoas/dia'),
      isOpenToday: Boolean(d.isOpenToday),
      isOpenNow: Boolean(d.isOpenNow),
      contactPhone: 'Disponível no ponto',
      instructions: String(d.instructions || ''),
    };
  });

  const volunteers: Volunteer[] = volSnap.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      id: docSnap.id,
      name: String(d.name || 'Voluntário'),
      phone: 'Protegido (Lei n.º 22/11)',
      email: 'Protegido (Lei n.º 22/11)',
      province: String(d.province || 'Luanda'),
      municipality: String(d.municipality || 'Luanda'),
      lat: Number(d.lat ?? -8.8383),
      lng: Number(d.lng ?? 13.2344),
      radiusKm: Number(d.radiusKm || 10),
      interests: Array.isArray(d.interests) ? d.interests.map(String) : [],
      availableDays: Array.isArray(d.availableDays) ? d.availableDays.map(String) : [],
      hoursPerWeek: Number(d.hoursPerWeek || 4),
      hasVehicle: Boolean(d.hasVehicle),
      tasksCompleted: Number(d.tasksCompleted || 0),
      activeStatus: Boolean(d.activeStatus),
    };
  });

  const volunteerTasks: VolunteerTask[] = taskSnap.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      id: docSnap.id,
      category: safeCategory(d.category),
      organizationId: String(d.ownerId || ''),
      organizationName: String(d.organizationName || 'Parceiro MapaJuda'),
      title: String(d.title || 'Missão Comunitária'),
      description: String(d.description || ''),
      type: (d.type || 'distribution') as VolunteerTask['type'],
      province: String(d.province || 'Luanda'),
      municipality: String(d.municipality || 'Luanda'),
      date: String(d.date || new Date().toISOString().slice(0, 10)),
      estimatedHours: Number(d.estimatedHours || 3),
      volunteersNeeded: Number(d.volunteersNeeded || 5),
      volunteersAssigned: Number(d.volunteersAssigned || 0),
      status: (d.status || 'open') as VolunteerTask['status'],
    };
  });

  const transparencyReports: TransparencyReportItem[] = reportsSnap
    ? reportsSnap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          monthLabel: String(d.monthLabel || ''),
          summary: String(d.summary || ''),
          serverCostsAoa: Number(d.serverCostsAoa || 0),
          donationsReceivedAoa: Number(d.donationsReceivedAoa || 0),
          publishedAt: toIsoString(d.publishedAt),
        };
      })
    : [];

  const broadcasts: AdminBroadcast[] = bcSnap
    ? bcSnap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          type: (d.type || 'announcement') as BroadcastType,
          placement: (d.placement || 'top_banner') as BroadcastPlacement,
          targetPage: (d.targetPage || 'all') as BroadcastTargetPage,
          title: String(d.title || ''),
          message: String(d.message || ''),
          ctaLabel: d.ctaLabel ? String(d.ctaLabel) : undefined,
          ctaUrl: d.ctaUrl ? String(d.ctaUrl) : undefined,
          imageUrl: d.imageUrl ? String(d.imageUrl) : undefined,
          priority: (d.priority || 'normal') as AdminBroadcast['priority'],
          active: Boolean(d.active),
          createdBy: d.createdBy ? String(d.createdBy) : undefined,
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        };
      })
    : [];

  let siteSettingsPatch: Partial<SiteConfig> | undefined;
  if (settingsSnap && settingsSnap.exists()) {
    const s = settingsSnap.data();
    let parsedPageTexts: PageTextsConfig | undefined;
    if (typeof s.pageTextsJson === 'string' && s.pageTextsJson.trim()) {
      try {
        const parsed = JSON.parse(s.pageTextsJson) as Partial<PageTextsConfig>;
        parsedPageTexts = { ...DEFAULT_PAGE_TEXTS, ...parsed };
      } catch {
        parsedPageTexts = undefined;
      }
    }
    siteSettingsPatch = {
      platformTagline: s.platformTagline ? String(s.platformTagline) : undefined,
      supportPhone: s.supportPhone ? String(s.supportPhone) : undefined,
      supportEmail: s.supportEmail ? String(s.supportEmail) : undefined,
      announcementBanner: s.announcementBanner ? String(s.announcementBanner) : undefined,
      autoApproveRequests:
        typeof s.autoApproveRequests === 'boolean' ? s.autoApproveRequests : undefined,
      allowAnonymousSafetyReports:
        typeof s.allowAnonymousSafetyReports === 'boolean'
          ? s.allowAnonymousSafetyReports
          : undefined,
      enableSafetyAlerts:
        typeof s.enableSafetyAlerts === 'boolean' ? s.enableSafetyAlerts : undefined,
      maxReportsPerHour:
        typeof s.maxReportsPerHour === 'number' ? s.maxReportsPerHour : undefined,
      legalLastUpdated: s.legalLastUpdated ? String(s.legalLastUpdated) : undefined,
      privacyPolicyText: s.privacyPolicyText ? String(s.privacyPolicyText) : undefined,
      termsOfUseText: s.termsOfUseText ? String(s.termsOfUseText) : undefined,
      ...(parsedPageTexts ? { pageTexts: parsedPageTexts } : {}),
      ...(s.monthlyServerGoalAoa !== undefined ||
      s.monthlyServerRaisedAoa !== undefined ||
      s.ibanAngola ||
      s.multicaixaPhone
        ? {
            platformSupport: {
              enabled: true,
              headline: 'Apoie a Manutenção do MapaJuda Angola',
              explanation:
                'Ajude a manter os servidores, mapas e a rede de apoio 100% gratuitos para todos os angolanos.',
              bankName: 'BAI / BFA Angola',
              accountHolder: 'MapaJuda Angola',
              ibanAngola: String(s.ibanAngola || ''),
              multicaixaPhone: String(s.multicaixaPhone || ''),
              multicaixaReference: '',
              internationalDonationUrl: '',
              internationalLabel: 'Apoio Internacional',
              showServerGoalBar: true,
              monthlyServerGoalAoa: Number(s.monthlyServerGoalAoa || 250000),
              monthlyServerRaisedAoa: Number(s.monthlyServerRaisedAoa || 0),
              transparencyReports,
            },
          }
        : {}),
    };
  }

  return {
    helpRequests,
    campaigns,
    helpGroups,
    distributionPoints,
    volunteers,
    volunteerTasks,
    broadcasts,
    siteSettingsPatch,
    transparencyReports,
  };
}

export async function createHelpRequestInFirestore(
  payload: Partial<HelpRequest>,
  ownerUid: string | null
): Promise<HelpRequest> {
  const id = generateDocId('req_fb');
  const trackingCode =
    payload.trackingCode || `MJ-${Math.floor(1000 + Math.random() * 9000)}`;
  const path = `help_requests/${id}`;
  const isAnonSubmission = !ownerUid;
  const needs = (Array.isArray(payload.needs) ? payload.needs : ['Apoio Comunitário'])
    .map((n) => clampStr(n, 80))
    .filter(Boolean)
    .slice(0, 10);

  const docData: Record<string, unknown> = {
    ownerId: isAnonSubmission ? 'anonymous' : sanitizeId(ownerUid),
    visibility: 'public',
    category: safeCategory(payload.category),
    beneficiaryType:
      payload.beneficiaryType && ['self', 'family', 'other'].includes(payload.beneficiaryType)
        ? payload.beneficiaryType
        : 'family',
    safeDisplayName: clampMinStr(payload.safeDisplayName, 2, 140, 'Pedido Comunitário'),
    isAnonymous: isAnonSubmission ? true : payload.isAnonymous !== false,
    trackingCode: clampStr(trackingCode, 20),
    householdTotal: clampNum(payload.householdTotal, 1, 500, 1),
    childrenCount: clampNum(payload.childrenCount, 0, 250, 0),
    elderlyCount: clampNum(payload.elderlyCount, 0, 250, 0),
    urgency:
      payload.urgency && ['low', 'normal', 'high', 'urgent'].includes(payload.urgency)
        ? payload.urgency
        : 'normal',
    needs: needs.length > 0 ? needs : ['Apoio Comunitário'],
    country: clampMinStr(payload.country, 2, 40, 'Angola'),
    province: clampMinStr(payload.province, 2, 80, 'Luanda'),
    municipality: clampMinStr(payload.municipality, 2, 80, 'Luanda'),
    neighborhood: clampStr(payload.neighborhood || '', 120),
    lat: clampNum(payload.lat, -20, 0, -8.8383),
    lng: clampNum(payload.lng, 10, 26, 13.2344),
    status: 'approved',
    spamReportsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (payload.notes?.trim()) {
    docData.notes = clampStr(payload.notes, 1200);
  }

  try {
    await setDoc(doc(db, 'help_requests', id), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const now = new Date().toISOString();
  return {
    id,
    requesterId: String(docData.ownerId),
    category: docData.category as SocialCategory,
    beneficiaryType: docData.beneficiaryType as HelpRequest['beneficiaryType'],
    safeDisplayName: String(docData.safeDisplayName),
    isAnonymous: Boolean(docData.isAnonymous),
    trackingCode: String(docData.trackingCode),
    householdTotal: Number(docData.householdTotal),
    childrenCount: Number(docData.childrenCount),
    elderlyCount: Number(docData.elderlyCount),
    urgency: docData.urgency as HelpRequest['urgency'],
    needs: docData.needs as string[],
    notes: docData.notes ? String(docData.notes) : undefined,
    country: String(docData.country),
    province: String(docData.province),
    municipality: String(docData.municipality),
    neighborhood: String(docData.neighborhood),
    lat: Number(docData.lat),
    lng: Number(docData.lng),
    status: 'approved',
    contactPhoneProtected: 'Protegido (Lei n.º 22/11)',
    spamReportsCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export async function orgBatchAssumeRequestsInFirestore(
  ids: string[],
  actorUid: string,
  orgName: string
): Promise<number> {
  const safeUid = sanitizeId(actorUid);
  const safeOrgName = clampMinStr(orgName, 2, 160, 'Organização Parceira');
  const batch = writeBatch(db);
  for (const id of ids) {
    const safeId = sanitizeId(id);
    batch.update(doc(db, 'help_requests', safeId), {
      status: 'in_progress',
      matchedOrgId: safeUid,
      matchedOrgName: safeOrgName,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return ids.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `help_requests/[batch:${ids.length}]`);
  }
}

export async function flagSpamHelpRequestInFirestore(requestId: string): Promise<void> {
  const safeId = sanitizeId(requestId);
  const path = `help_requests/${safeId}`;
  try {
    await updateDoc(doc(db, 'help_requests', safeId), {
      spamReportsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createCampaignInFirestore(
  payload: {
    category: SocialCategory;
    title: string;
    description: string;
    organizationName: string;
    financialGoal: number;
    foodGoalUnits: number;
    foodUnitLabel: string;
    startDate?: string;
    endDate?: string;
    collectionPoint?: string;
    province: string;
    municipality: string;
    expectedBeneficiaries: number;
  },
  ownerUid: string
): Promise<Campaign> {
  const id = generateDocId('camp_fb');
  const path = `campaigns/${id}`;
  const docData: Record<string, unknown> = {
    ownerId: sanitizeId(ownerUid),
    visibility: 'public',
    category: safeCategory(payload.category),
    organizationName: clampMinStr(payload.organizationName, 2, 160, 'Parceiro MapaJuda'),
    title: clampMinStr(payload.title, 3, 160, 'Campanha Solidária'),
    description: clampMinStr(
      payload.description,
      5,
      1500,
      'Campanha de apoio comunitário em Angola.'
    ),
    financialGoal: clampNum(payload.financialGoal, 0, 10000000000, 0),
    financialRaised: 0,
    foodGoalUnits: clampNum(payload.foodGoalUnits, 0, 10000000, 0),
    foodRaisedUnits: 0,
    foodUnitLabel: clampStr(payload.foodUnitLabel || 'cestas', 60, 'cestas'),
    currency: 'AOA',
    province: clampMinStr(payload.province, 2, 80, 'Luanda'),
    municipality: clampMinStr(payload.municipality, 2, 80, 'Luanda'),
    expectedBeneficiaries: clampNum(payload.expectedBeneficiaries, 1, 1000000, 50),
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (payload.startDate) docData.startDate = clampStr(payload.startDate, 40);
  if (payload.endDate) docData.endDate = clampStr(payload.endDate, 40);
  if (payload.collectionPoint?.trim()) {
    docData.collectionPoint = clampStr(payload.collectionPoint, 200);
  }

  try {
    await setDoc(doc(db, 'campaigns', id), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id,
    category: docData.category as SocialCategory,
    organizationId: ownerUid,
    organizationName: String(docData.organizationName),
    title: String(docData.title),
    description: String(docData.description),
    imageUrl:
      'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=900&q=80',
    financialGoal: Number(docData.financialGoal),
    financialRaised: 0,
    foodGoalUnits: Number(docData.foodGoalUnits),
    foodRaisedUnits: 0,
    foodUnitLabel: String(docData.foodUnitLabel),
    currency: 'AOA',
    startDate: payload.startDate || new Date().toISOString().slice(0, 10),
    endDate: payload.endDate || '',
    province: String(docData.province),
    municipality: String(docData.municipality),
    collectionPoint: payload.collectionPoint,
    expectedBeneficiaries: Number(docData.expectedBeneficiaries),
    status: 'active',
  };
}

export async function createHelpGroupInFirestore(
  payload: {
    category: SocialCategory;
    name: string;
    description: string;
    organizerName: string;
    organizerRole: AccountRole;
    province: string;
    municipality: string;
    meetingPoint: string;
    itemsCollecting: string[];
  },
  ownerUid: string
): Promise<HelpGroup> {
  const id = generateDocId('grp_fb');
  const path = `help_groups/${id}`;
  const items = payload.itemsCollecting
    .map((item) => clampStr(item, 80))
    .filter(Boolean)
    .slice(0, 10);

  const docData = {
    ownerId: sanitizeId(ownerUid),
    visibility: 'public',
    category: safeCategory(payload.category),
    name: clampMinStr(payload.name, 3, 140, 'Grupo de Ajuda'),
    description: clampMinStr(
      payload.description,
      5,
      1200,
      'Grupo comunitário de apoio e recolha.'
    ),
    organizerName: clampMinStr(payload.organizerName, 2, 140, 'Organizador'),
    organizerRole: payload.organizerRole,
    province: clampMinStr(payload.province, 2, 80, 'Luanda'),
    municipality: clampMinStr(payload.municipality, 2, 80, 'Luanda'),
    meetingPoint: clampMinStr(payload.meetingPoint, 2, 200, 'Centro comunitário'),
    itemsCollecting: items.length > 0 ? items : ['Alimentos não perecíveis'],
    membersCount: 1,
    status: 'active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'help_groups', id), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id,
    category: docData.category,
    name: docData.name,
    description: docData.description,
    organizerName: docData.organizerName,
    organizerRole: docData.organizerRole,
    province: docData.province,
    municipality: docData.municipality,
    meetingPoint: docData.meetingPoint,
    itemsCollecting: docData.itemsCollecting,
    membersCount: 1,
    status: 'active',
    createdAt: new Date().toISOString(),
  };
}

export async function joinHelpGroupAtomicallyInFirestore(
  groupId: string,
  memberUid: string,
  displayName: string
): Promise<void> {
  const safeGroupId = sanitizeId(groupId);
  const safeUid = sanitizeId(memberUid);
  const path = `help_groups/${safeGroupId}/members/${safeUid}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'help_groups', safeGroupId, 'members', safeUid), {
      uid: safeUid,
      groupId: safeGroupId,
      displayName: clampMinStr(displayName, 2, 120, 'Voluntário'),
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'help_groups', safeGroupId), {
      membersCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createDistributionPointInFirestore(
  payload: Partial<DistributionPoint>,
  ownerUid: string
): Promise<DistributionPoint> {
  const id = generateDocId('pt_fb');
  const path = `distribution_points/${id}`;
  const docData = {
    ownerId: sanitizeId(ownerUid),
    visibility: 'public',
    category: safeCategory(payload.category),
    organizationName: clampMinStr(payload.organizationName, 2, 160, 'Parceiro MapaJuda'),
    verifiedEntity: false,
    name: clampMinStr(payload.name, 2, 160, 'Ponto de Apoio'),
    addressApprox: clampStr(payload.addressApprox || '', 200),
    province: clampMinStr(payload.province, 2, 80, 'Luanda'),
    municipality: clampMinStr(payload.municipality, 2, 80, 'Luanda'),
    lat: clampNum(payload.lat, -20, 0, -8.8383),
    lng: clampNum(payload.lng, 10, 26, 13.2344),
    daysOfWeek: clampStr(payload.daysOfWeek || 'Seg - Sáb', 80),
    operatingHours: clampStr(payload.operatingHours || '08:00 - 17:00', 80),
    supportType: clampStr(payload.supportType || 'Apoio Social', 160),
    capacityPerDay: clampStr(payload.capacityPerDay || '50 pessoas/dia', 80),
    isOpenToday: payload.isOpenToday !== false,
    isOpenNow: payload.isOpenNow !== false,
    instructions: clampStr(payload.instructions || '', 600),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'distribution_points', id), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id,
    category: docData.category,
    organizationId: ownerUid,
    organizationName: docData.organizationName,
    verifiedEntity: false,
    name: docData.name,
    addressApprox: docData.addressApprox,
    province: docData.province,
    municipality: docData.municipality,
    lat: docData.lat,
    lng: docData.lng,
    daysOfWeek: docData.daysOfWeek,
    operatingHours: docData.operatingHours,
    supportType: docData.supportType,
    capacityPerDay: docData.capacityPerDay,
    isOpenToday: docData.isOpenToday,
    isOpenNow: docData.isOpenNow,
    contactPhone: 'Disponível no ponto',
    instructions: docData.instructions,
  };
}

export async function createDonationInFirestore(
  payload: Partial<Donation>,
  donorUid: string
): Promise<void> {
  const id = generateDocId('don_fb');
  const path = `donations/${id}`;
  const docData: Record<string, unknown> = {
    donorId: sanitizeId(donorUid),
    donorName: clampMinStr(payload.donorName, 2, 140, 'Doador Solidário'),
    type:
      payload.type && ['financial', 'food', 'hygiene', 'logistics'].includes(payload.type)
        ? payload.type
        : 'financial',
    currency: clampMinStr(payload.currency, 2, 10, 'AOA'),
    status: 'paid',
    createdAt: serverTimestamp(),
  };
  if (typeof payload.amount === 'number' && payload.amount >= 0) {
    docData.amount = clampNum(payload.amount, 0, 10000000000, 0);
  }
  if (payload.foodDescription?.trim()) {
    docData.foodDescription = clampStr(payload.foodDescription, 400);
  }
  if (
    payload.paymentMethod &&
    ['multicaixa_express', 'multicaixa_ref', 'bank_transfer', 'mpesa', 'card', 'in_kind'].includes(
      payload.paymentMethod
    )
  ) {
    docData.paymentMethod = payload.paymentMethod;
  }
  if (payload.campaignTitle?.trim()) {
    docData.campaignTitle = clampStr(payload.campaignTitle, 160);
  }
  if (payload.campaignId?.trim() && payload.campaignId.startsWith('camp_fb_')) {
    docData.campaignId = sanitizeId(payload.campaignId);
  }

  try {
    await setDoc(doc(db, 'donations', id), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createVolunteerInFirestore(
  payload: Partial<Volunteer>,
  ownerUid: string
): Promise<Volunteer> {
  const id = generateDocId('vol_fb');
  const safeUid = sanitizeId(ownerUid);
  const path = `volunteers/${id}`;
  const interests = (Array.isArray(payload.interests) ? payload.interests : ['Apoio Comunitário'])
    .map((s) => clampStr(s, 80))
    .filter(Boolean)
    .slice(0, 10);
  const availableDays = (
    Array.isArray(payload.availableDays) ? payload.availableDays : ['Sábado']
  )
    .map((s) => clampStr(s, 40))
    .filter(Boolean)
    .slice(0, 7);

  const publicDoc = {
    ownerId: safeUid,
    visibility: 'public',
    name: clampMinStr(payload.name, 2, 120, 'Voluntário MapaJuda'),
    province: clampMinStr(payload.province, 2, 80, 'Luanda'),
    municipality: clampMinStr(payload.municipality, 2, 80, 'Luanda'),
    lat: clampNum(payload.lat, -20, 0, -8.8383),
    lng: clampNum(payload.lng, 10, 26, 13.2344),
    radiusKm: clampNum(payload.radiusKm, 1, 500, 10),
    interests: interests.length > 0 ? interests : ['Apoio Comunitário'],
    availableDays: availableDays.length > 0 ? availableDays : ['Sábado'],
    hoursPerWeek: clampNum(payload.hoursPerWeek, 1, 100, 4),
    hasVehicle: Boolean(payload.hasVehicle),
    tasksCompleted: 0,
    activeStatus: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const privateDoc: Record<string, unknown> = {
    ownerId: safeUid,
    email: clampMinStr(payload.email, 3, 160, 'voluntario@mapajuda.ao'),
    updatedAt: serverTimestamp(),
  };
  if (payload.phone?.trim()) privateDoc.phone = clampStr(payload.phone, 40);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'volunteers', id), publicDoc);
    batch.set(doc(db, 'volunteers', id, 'private', 'contact'), privateDoc);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id,
    name: publicDoc.name,
    phone: 'Protegido (Lei n.º 22/11)',
    email: 'Protegido (Lei n.º 22/11)',
    province: publicDoc.province,
    municipality: publicDoc.municipality,
    lat: publicDoc.lat,
    lng: publicDoc.lng,
    radiusKm: publicDoc.radiusKm,
    interests: publicDoc.interests,
    availableDays: publicDoc.availableDays,
    hoursPerWeek: publicDoc.hoursPerWeek,
    hasVehicle: publicDoc.hasVehicle,
    tasksCompleted: 0,
    activeStatus: true,
  };
}

export async function applyVolunteerTaskAtomicallyInFirestore(
  taskId: string,
  applicantUid: string,
  displayName: string
): Promise<void> {
  const safeTaskId = sanitizeId(taskId);
  const safeUid = sanitizeId(applicantUid);
  const path = `volunteer_tasks/${safeTaskId}/applicants/${safeUid}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'volunteer_tasks', safeTaskId, 'applicants', safeUid), {
      uid: safeUid,
      taskId: safeTaskId,
      displayName: clampMinStr(displayName, 2, 120, 'Voluntário'),
      appliedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'volunteer_tasks', safeTaskId), {
      volunteersAssigned: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateHelpRequestStatusInFirestore(
  requestId: string,
  status: 'in_progress' | 'fulfilled',
  actorUid: string,
  extra: { matchedOrgName?: string; resolutionSummary?: string }
): Promise<void> {
  const safeId = sanitizeId(requestId);
  const path = `help_requests/${safeId}`;
  try {
    if (status === 'in_progress') {
      await updateDoc(doc(db, 'help_requests', safeId), {
        status: 'in_progress',
        matchedOrgId: sanitizeId(actorUid),
        matchedOrgName: clampMinStr(extra.matchedOrgName, 2, 160, 'Voluntário MapaJuda'),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'help_requests', safeId), {
        status: 'fulfilled',
        resolutionSummary: clampStr(
          extra.resolutionSummary || 'Caso confirmado como resolvido.',
          1000
        ),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateHelpRequestInFirestore(
  requestId: string,
  patch: {
    safeDisplayName?: string;
    notes?: string;
    category?: SocialCategory;
    urgency?: UrgencyLevel;
    province?: string;
    municipality?: string;
    neighborhood?: string;
    status?: RequestStatus;
    spamReportsCount?: number;
  }
): Promise<void> {
  const safeId = sanitizeId(requestId);
  const path = `help_requests/${safeId}`;
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.safeDisplayName?.trim()) {
    cleanPatch.safeDisplayName = clampMinStr(patch.safeDisplayName, 2, 140, 'Pedido Comunitário');
  }
  if (typeof patch.notes === 'string') {
    cleanPatch.notes = clampStr(patch.notes, 1200);
  }
  if (patch.category) {
    cleanPatch.category = safeCategory(patch.category);
  }
  if (patch.urgency) {
    cleanPatch.urgency = patch.urgency;
  }
  if (patch.province?.trim()) {
    cleanPatch.province = clampMinStr(patch.province, 2, 80, 'Luanda');
  }
  if (patch.municipality?.trim()) {
    cleanPatch.municipality = clampMinStr(patch.municipality, 2, 80, 'Luanda');
  }
  if (typeof patch.neighborhood === 'string') {
    cleanPatch.neighborhood = clampStr(patch.neighborhood, 120);
  }
  if (patch.status) {
    cleanPatch.status = patch.status;
  }
  if (typeof patch.spamReportsCount === 'number') {
    cleanPatch.spamReportsCount = clampNum(patch.spamReportsCount, 0, 10000, 0);
  }
  try {
    await updateDoc(doc(db, 'help_requests', safeId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateCampaignStatusInFirestore(
  campaignId: string,
  statusOrPatch:
    | Campaign['status']
    | Partial<Pick<Campaign, 'status' | 'title' | 'description' | 'province' | 'municipality' | 'financialGoal' | 'foodGoalUnits'>>
): Promise<void> {
  const safeId = sanitizeId(campaignId);
  const path = `campaigns/${safeId}`;
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof statusOrPatch === 'string') {
    patch.status = statusOrPatch;
  } else {
    if (statusOrPatch.status) patch.status = statusOrPatch.status;
    if (statusOrPatch.title?.trim()) patch.title = clampMinStr(statusOrPatch.title, 3, 160, 'Campanha');
    if (typeof statusOrPatch.description === 'string') {
      patch.description = clampMinStr(statusOrPatch.description, 5, 1500, 'Campanha solidária');
    }
    if (statusOrPatch.province?.trim()) patch.province = clampMinStr(statusOrPatch.province, 2, 80, 'Luanda');
    if (statusOrPatch.municipality?.trim()) {
      patch.municipality = clampMinStr(statusOrPatch.municipality, 2, 80, 'Luanda');
    }
    if (typeof statusOrPatch.financialGoal === 'number') {
      patch.financialGoal = clampNum(statusOrPatch.financialGoal, 0, 10000000000, 0);
    }
    if (typeof statusOrPatch.foodGoalUnits === 'number') {
      patch.foodGoalUnits = clampNum(statusOrPatch.foodGoalUnits, 0, 10000000, 0);
    }
  }
  try {
    await updateDoc(doc(db, 'campaigns', safeId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateHelpGroupInFirestore(
  groupId: string,
  patch: Partial<Pick<HelpGroup, 'name' | 'description' | 'meetingPoint' | 'status' | 'province' | 'municipality'>>
): Promise<void> {
  const safeId = sanitizeId(groupId);
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name?.trim()) clean.name = clampMinStr(patch.name, 3, 140, 'Grupo');
  if (typeof patch.description === 'string') {
    clean.description = clampMinStr(patch.description, 5, 1200, 'Grupo comunitário');
  }
  if (patch.meetingPoint?.trim()) clean.meetingPoint = clampMinStr(patch.meetingPoint, 2, 200, 'Ponto');
  if (patch.status) clean.status = patch.status;
  if (patch.province?.trim()) clean.province = clampMinStr(patch.province, 2, 80, 'Luanda');
  if (patch.municipality?.trim()) clean.municipality = clampMinStr(patch.municipality, 2, 80, 'Luanda');
  try {
    await updateDoc(doc(db, 'help_groups', safeId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `help_groups/${safeId}`);
  }
}

export async function adminUpdateDistributionPointInFirestore(
  pointId: string,
  patch: Partial<Pick<DistributionPoint, 'name' | 'organizationName' | 'supportType' | 'operatingHours' | 'daysOfWeek' | 'isOpenNow' | 'isOpenToday' | 'verifiedEntity' | 'province' | 'municipality'>>
): Promise<void> {
  const safeId = sanitizeId(pointId);
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name?.trim()) clean.name = clampMinStr(patch.name, 2, 160, 'Ponto de Apoio');
  if (patch.organizationName?.trim()) {
    clean.organizationName = clampMinStr(patch.organizationName, 2, 160, 'Organização');
  }
  if (patch.supportType?.trim()) clean.supportType = clampStr(patch.supportType, 160);
  if (patch.operatingHours?.trim()) clean.operatingHours = clampStr(patch.operatingHours, 80);
  if (patch.daysOfWeek?.trim()) clean.daysOfWeek = clampStr(patch.daysOfWeek, 80);
  if (typeof patch.isOpenNow === 'boolean') clean.isOpenNow = patch.isOpenNow;
  if (typeof patch.isOpenToday === 'boolean') clean.isOpenToday = patch.isOpenToday;
  if (typeof patch.verifiedEntity === 'boolean') clean.verifiedEntity = patch.verifiedEntity;
  if (patch.province?.trim()) clean.province = clampMinStr(patch.province, 2, 80, 'Luanda');
  if (patch.municipality?.trim()) clean.municipality = clampMinStr(patch.municipality, 2, 80, 'Luanda');
  try {
    await updateDoc(doc(db, 'distribution_points', safeId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `distribution_points/${safeId}`);
  }
}

export async function adminSaveSiteSettingsInFirestore(config: SiteConfig): Promise<void> {
  const path = 'site_settings/main';
  const payload: Record<string, unknown> = {
    visibility: 'public',
    platformTagline: clampStr(config.platformTagline || 'Rede Solidária de Angola', 200),
    autoApproveRequests: Boolean(config.autoApproveRequests),
    allowAnonymousSafetyReports: Boolean(config.allowAnonymousSafetyReports),
    enableSafetyAlerts: Boolean(config.enableSafetyAlerts),
    maxReportsPerHour: clampNum(config.maxReportsPerHour, 1, 1000, 20),
    updatedAt: serverTimestamp(),
  };
  if (config.supportPhone?.trim()) payload.supportPhone = clampStr(config.supportPhone, 40);
  if (config.supportEmail?.trim()) payload.supportEmail = clampStr(config.supportEmail, 160);
  if (config.announcementBanner?.trim()) {
    payload.announcementBanner = clampStr(config.announcementBanner, 300);
  }
  if (config.legalLastUpdated?.trim()) {
    payload.legalLastUpdated = clampStr(config.legalLastUpdated, 60);
  }
  if (config.privacyPolicyText?.trim()) {
    payload.privacyPolicyText = clampStr(config.privacyPolicyText, 20000);
  }
  if (config.termsOfUseText?.trim()) {
    payload.termsOfUseText = clampStr(config.termsOfUseText, 20000);
  }
  if (config.pageTexts) {
    payload.pageTextsJson = clampStr(JSON.stringify(config.pageTexts), 16000);
  }
  if (config.platformSupport) {
    payload.monthlyServerGoalAoa = clampNum(
      config.platformSupport.monthlyServerGoalAoa,
      0,
      10000000000,
      250000
    );
    payload.monthlyServerRaisedAoa = clampNum(
      config.platformSupport.monthlyServerRaisedAoa,
      0,
      10000000000,
      0
    );
    if (config.platformSupport.ibanAngola?.trim()) {
      payload.ibanAngola = clampStr(config.platformSupport.ibanAngola, 80);
    }
    if (config.platformSupport.multicaixaPhone?.trim()) {
      payload.multicaixaPhone = clampStr(config.platformSupport.multicaixaPhone, 40);
    }
  }
  try {
    await setDoc(doc(db, 'site_settings', 'main'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminAddTransparencyReportInFirestore(payload: {
  monthLabel: string;
  summary: string;
  serverCostsAoa: number;
  donationsReceivedAoa: number;
}): Promise<TransparencyReportItem> {
  const id = generateDocId('tr_fb');
  const path = `site_settings/main/transparency_reports/${id}`;
  const docData = {
    visibility: 'public',
    monthLabel: clampMinStr(payload.monthLabel, 2, 60, 'Relatório Mensal'),
    summary: clampMinStr(payload.summary, 5, 1000, 'Resumo mensal de custos e apoio.'),
    serverCostsAoa: clampNum(payload.serverCostsAoa, 0, 10000000000, 0),
    donationsReceivedAoa: clampNum(payload.donationsReceivedAoa, 0, 10000000000, 0),
    publishedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'site_settings', 'main', 'transparency_reports', id), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return {
    id,
    monthLabel: docData.monthLabel,
    summary: docData.summary,
    serverCostsAoa: docData.serverCostsAoa,
    donationsReceivedAoa: docData.donationsReceivedAoa,
    publishedAt: new Date().toISOString(),
  };
}

export async function adminFetchDonationsFromFirestore(): Promise<Donation[]> {
  try {
    const snap = await getDocs(query(collection(db, 'donations'), limit(100)));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        donorId: String(d.donorId || ''),
        donorName: String(d.donorName || 'Doador'),
        campaignId: d.campaignId ? String(d.campaignId) : undefined,
        campaignTitle: d.campaignTitle ? String(d.campaignTitle) : undefined,
        type: (d.type || 'financial') as Donation['type'],
        amount: typeof d.amount === 'number' ? d.amount : undefined,
        currency: String(d.currency || 'AOA'),
        foodDescription: d.foodDescription ? String(d.foodDescription) : undefined,
        paymentMethod: d.paymentMethod as Donation['paymentMethod'],
        status: (d.status || 'paid') as Donation['status'],
        createdAt: toIsoString(d.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'donations');
  }
}

export async function adminFetchFirestoreUsers(): Promise<AccountUser[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        name: String(d.displayName || 'Entidade'),
        organizationName: d.organizationName ? String(d.organizationName) : undefined,
        entityType: (d.entityType || 'cidadao') as EntityCategoryType,
        focusAreas: Array.isArray(d.focusAreas) ? (d.focusAreas as SocialCategory[]) : [],
        hasPhysicalPoint: Boolean(d.hasPhysicalPoint),
        email: '(Isolado em /private/info)',
        phone: '(Isolado em /private/info)',
        role: (d.role || 'cidadao') as AccountRole,
        province: String(d.province || 'Luanda'),
        municipality: String(d.municipality || 'Luanda'),
        approvalStatus: (d.approvalStatus || 'pending_approval') as AccountApprovalStatus,
        verified: Boolean(d.verified),
        suspended: Boolean(d.suspended),
        blocked: Boolean(d.blocked),
        banned: Boolean(d.banned),
        moderationStatus: (d.moderationStatus ||
          (d.banned ? 'banned' : d.blocked ? 'blocked' : d.suspended ? 'suspended' : 'active')) as AccountModerationStatus,
        moderationReason: d.moderationReason ? String(d.moderationReason) : undefined,
        createdAt: toIsoString(d.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function adminCreateFirestoreUser(payload: {
  name: string;
  organizationName?: string;
  role: Exclude<AccountRole, 'admin'>;
  entityType: EntityCategoryType;
  province: string;
  municipality: string;
  verified?: boolean;
}): Promise<AccountUser> {
  const uid = generateDocId('usr_adm');
  const docData: Record<string, unknown> = {
    uid,
    displayName: clampMinStr(payload.name, 2, 120, 'Parceiro'),
    entityType: payload.entityType || 'ong',
    role: payload.role || 'ong',
    approvalStatus: payload.verified !== false ? 'approved' : 'pending_approval',
    verified: payload.verified !== false,
    suspended: false,
    blocked: false,
    banned: false,
    moderationStatus: 'active',
    province: clampMinStr(payload.province, 2, 80, 'Luanda'),
    municipality: clampMinStr(payload.municipality, 2, 80, 'Luanda'),
    hasPhysicalPoint: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (payload.organizationName?.trim()) {
    docData.organizationName = clampStr(payload.organizationName, 160);
  }
  try {
    await setDoc(doc(db, 'users', uid), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
  }
  return {
    id: uid,
    name: String(docData.displayName),
    organizationName: payload.organizationName?.trim() || undefined,
    entityType: payload.entityType || 'ong',
    email: '(Gerido via Consola)',
    phone: '',
    role: payload.role || 'ong',
    province: String(docData.province),
    municipality: String(docData.municipality),
    approvalStatus: docData.approvalStatus as AccountApprovalStatus,
    verified: Boolean(docData.verified),
    suspended: false,
    blocked: false,
    banned: false,
    moderationStatus: 'active',
    createdAt: new Date().toISOString(),
  };
}

export async function adminUpdateFirestoreUser(
  userId: string,
  patch: {
    name?: string;
    organizationName?: string;
    province?: string;
    municipality?: string;
    verified?: boolean;
    suspended?: boolean;
    blocked?: boolean;
    banned?: boolean;
    moderationStatus?: AccountModerationStatus;
    moderationReason?: string;
    role?: Exclude<AccountRole, 'admin'>;
    approvalStatus?: AccountApprovalStatus;
  }
): Promise<void> {
  const safeId = sanitizeId(userId);
  const path = `users/${safeId}`;
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.name?.trim()) cleanPatch.displayName = clampMinStr(patch.name, 2, 120, 'Parceiro');
  if (typeof patch.organizationName === 'string' && patch.organizationName.trim()) {
    cleanPatch.organizationName = clampStr(patch.organizationName, 160);
  }
  if (patch.province?.trim()) cleanPatch.province = clampMinStr(patch.province, 2, 80, 'Luanda');
  if (patch.municipality?.trim()) {
    cleanPatch.municipality = clampMinStr(patch.municipality, 2, 80, 'Luanda');
  }
  if (typeof patch.verified === 'boolean') cleanPatch.verified = patch.verified;
  if (typeof patch.suspended === 'boolean') cleanPatch.suspended = patch.suspended;
  if (typeof patch.blocked === 'boolean') cleanPatch.blocked = patch.blocked;
  if (typeof patch.banned === 'boolean') cleanPatch.banned = patch.banned;
  if (patch.moderationStatus) {
    cleanPatch.moderationStatus = patch.moderationStatus;
    cleanPatch.suspended = patch.moderationStatus === 'suspended';
    cleanPatch.blocked = patch.moderationStatus === 'blocked';
    cleanPatch.banned = patch.moderationStatus === 'banned';
  }
  if (typeof patch.moderationReason === 'string') {
    cleanPatch.moderationReason = clampStr(patch.moderationReason, 300);
  }
  if (patch.role) cleanPatch.role = patch.role;
  if (patch.approvalStatus) cleanPatch.approvalStatus = patch.approvalStatus;
  try {
    await updateDoc(doc(db, 'users', safeId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminFetchBroadcastsFromFirestore(): Promise<AdminBroadcast[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admin_broadcasts'), limit(80)));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        type: (d.type || 'announcement') as BroadcastType,
        placement: (d.placement || 'top_banner') as BroadcastPlacement,
        targetPage: (d.targetPage || 'all') as BroadcastTargetPage,
        title: String(d.title || ''),
        message: String(d.message || ''),
        ctaLabel: d.ctaLabel ? String(d.ctaLabel) : undefined,
        ctaUrl: d.ctaUrl ? String(d.ctaUrl) : undefined,
        imageUrl: d.imageUrl ? String(d.imageUrl) : undefined,
        priority: (d.priority || 'normal') as AdminBroadcast['priority'],
        active: Boolean(d.active),
        createdBy: d.createdBy ? String(d.createdBy) : undefined,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_broadcasts');
  }
}

export async function adminCreateBroadcastInFirestore(
  payload: Omit<AdminBroadcast, 'id' | 'createdAt' | 'updatedAt'>
): Promise<AdminBroadcast> {
  const id = generateDocId('bc_fb');
  const docData: Record<string, unknown> = {
    visibility: 'public',
    type: payload.type,
    placement: payload.placement,
    targetPage: payload.targetPage,
    title: clampMinStr(payload.title, 2, 160, 'Aviso MapaJuda'),
    message: clampMinStr(payload.message, 2, 1200, 'Comunicação oficial.'),
    priority: payload.priority || 'normal',
    active: Boolean(payload.active),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (payload.ctaLabel?.trim()) docData.ctaLabel = clampStr(payload.ctaLabel, 80);
  if (payload.ctaUrl?.trim()) docData.ctaUrl = clampStr(payload.ctaUrl, 400);
  if (payload.imageUrl?.trim()) docData.imageUrl = clampStr(payload.imageUrl, 500);
  if (payload.createdBy?.trim()) docData.createdBy = clampStr(payload.createdBy, 120);
  try {
    await setDoc(doc(db, 'admin_broadcasts', id), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admin_broadcasts/${id}`);
  }
  const now = new Date().toISOString();
  return {
    id,
    ...payload,
    title: String(docData.title),
    message: String(docData.message),
    createdAt: now,
    updatedAt: now,
  };
}

export async function adminUpdateBroadcastInFirestore(
  id: string,
  patch: Partial<Omit<AdminBroadcast, 'id' | 'createdAt'>>
): Promise<void> {
  const safeId = sanitizeId(id);
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.title?.trim()) clean.title = clampMinStr(patch.title, 2, 160, 'Aviso');
  if (patch.message?.trim()) clean.message = clampMinStr(patch.message, 2, 1200, 'Mensagem');
  if (typeof patch.active === 'boolean') clean.active = patch.active;
  if (patch.type) clean.type = patch.type;
  if (patch.placement) clean.placement = patch.placement;
  if (patch.targetPage) clean.targetPage = patch.targetPage;
  if (patch.priority) clean.priority = patch.priority;
  if (typeof patch.ctaLabel === 'string' && patch.ctaLabel.trim()) {
    clean.ctaLabel = clampStr(patch.ctaLabel, 80);
  }
  if (typeof patch.ctaUrl === 'string' && patch.ctaUrl.trim()) {
    clean.ctaUrl = clampStr(patch.ctaUrl, 400);
  }
  try {
    await updateDoc(doc(db, 'admin_broadcasts', safeId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `admin_broadcasts/${safeId}`);
  }
}

export async function adminFetchStaffFromFirestore(): Promise<StaffMember[]> {
  try {
    const snap = await getDocs(query(collection(db, 'staff_members'), limit(100)));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        name: String(d.name || 'Funcionário'),
        email: String(d.email || ''),
        department: String(d.department || 'Operações'),
        accessLevel: (d.accessLevel || 'moderator') as StaffAccessLevel,
        permissions: Array.isArray(d.permissions) ? (d.permissions as StaffPermission[]) : [],
        status: (d.status || 'active') as StaffMember['status'],
        addedBy: d.addedBy ? String(d.addedBy) : undefined,
        createdAt: toIsoString(d.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'staff_members');
  }
}

export async function adminCreateStaffInFirestore(payload: {
  name: string;
  email: string;
  department: string;
  accessLevel: StaffAccessLevel;
  permissions: StaffPermission[];
  addedBy?: string;
}): Promise<StaffMember> {
  const id = generateDocId('staff_fb');
  const perms = payload.permissions.slice(0, 12);
  const docData: Record<string, unknown> = {
    name: clampMinStr(payload.name, 2, 120, 'Funcionário'),
    email: clampMinStr(payload.email, 3, 160, 'equipa@mapajuda.ao'),
    department: clampMinStr(payload.department, 2, 100, 'Operações'),
    accessLevel: payload.accessLevel,
    permissions: perms.length > 0 ? perms : ['dashboard'],
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (payload.addedBy?.trim()) docData.addedBy = clampStr(payload.addedBy, 120);
  try {
    await setDoc(doc(db, 'staff_members', id), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `staff_members/${id}`);
  }
  return {
    id,
    name: String(docData.name),
    email: String(docData.email),
    department: String(docData.department),
    accessLevel: payload.accessLevel,
    permissions: docData.permissions as StaffPermission[],
    status: 'active',
    addedBy: payload.addedBy,
    createdAt: new Date().toISOString(),
  };
}

export async function adminUpdateStaffInFirestore(
  id: string,
  patch: Partial<{
    name: string;
    email: string;
    department: string;
    accessLevel: StaffAccessLevel;
    permissions: StaffPermission[];
    status: 'active' | 'suspended';
  }>
): Promise<void> {
  const safeId = sanitizeId(id);
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name?.trim()) clean.name = clampMinStr(patch.name, 2, 120, 'Funcionário');
  if (patch.email?.trim()) clean.email = clampMinStr(patch.email, 3, 160, 'equipa@mapajuda.ao');
  if (patch.department?.trim()) clean.department = clampMinStr(patch.department, 2, 100, 'Operações');
  if (patch.accessLevel) clean.accessLevel = patch.accessLevel;
  if (Array.isArray(patch.permissions)) clean.permissions = patch.permissions.slice(0, 12);
  if (patch.status) clean.status = patch.status;
  try {
    await updateDoc(doc(db, 'staff_members', safeId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `staff_members/${safeId}`);
  }
}

export async function adminLogEventInFirestore(entry: {
  userId: string;
  userName: string;
  userRole?: string;
  action: string;
  entity: string;
  entityId: string;
  details: string;
}): Promise<AuditLog> {
  const id = generateDocId('log_fb');
  const docData: Record<string, unknown> = {
    userId: clampMinStr(entry.userId, 1, 128, 'admin'),
    userName: clampMinStr(entry.userName, 1, 120, 'Gestor'),
    userRole: clampStr(entry.userRole || 'admin', 40),
    action: clampMinStr(entry.action, 2, 80, 'ADMIN_ACTION'),
    entity: clampMinStr(entry.entity, 2, 60, 'system'),
    entityId: clampMinStr(entry.entityId, 1, 128, 'global'),
    details: clampMinStr(entry.details, 2, 600, 'Ação registada na consola.'),
    ip: 'firebase-auth',
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'audit_logs', id), docData);
  } catch {
    // Non-blocking audit log write
  }
  return {
    id,
    userId: String(docData.userId),
    userName: String(docData.userName),
    userRole: String(docData.userRole),
    action: String(docData.action),
    entity: String(docData.entity),
    entityId: String(docData.entityId),
    details: String(docData.details),
    ip: 'firebase-auth',
    timestamp: new Date().toISOString(),
  };
}

export async function adminFetchAuditLogsFromFirestore(): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(query(collection(db, 'audit_logs'), limit(120)));
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId || ''),
          userName: String(d.userName || 'Gestor'),
          userRole: d.userRole ? String(d.userRole) : 'admin',
          action: String(d.action || 'EVENT'),
          entity: String(d.entity || 'system'),
          entityId: String(d.entityId || ''),
          details: String(d.details || ''),
          ip: String(d.ip || 'firebase-auth'),
          timestamp: toIsoString(d.createdAt),
        };
      })
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  } catch {
    return [];
  }
}

export async function adminDeleteFirestoreDoc(
  collectionName:
    | 'help_requests'
    | 'campaigns'
    | 'help_groups'
    | 'distribution_points'
    | 'users'
    | 'volunteers'
    | 'volunteer_tasks'
    | 'admin_broadcasts'
    | 'staff_members',
  docId: string
): Promise<void> {
  const safeId = sanitizeId(docId);
  const path = `${collectionName}/${safeId}`;
  try {
    await deleteDoc(doc(db, collectionName, safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
