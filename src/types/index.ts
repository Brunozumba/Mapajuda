export type UserRole =
  | 'beneficiary'
  | 'donor'
  | 'volunteer'
  | 'organization_admin'
  | 'organization_member'
  | 'company_admin'
  | 'government_user'
  | 'moderator'
  | 'admin'
  | 'super_admin';

export type AccountRole = 'cidadao' | 'ong' | 'empresa' | 'governo' | 'admin';

export type EntityCategoryType =
  | 'ong'
  | 'associacao'
  | 'cooperativa'
  | 'empresa'
  | 'igreja_comunidade'
  | 'governo'
  | 'cidadao'
  | 'outro';

export type AccountApprovalStatus = 'pending_approval' | 'approved' | 'rejected';

export interface OrgTeamMember {
  id: string;
  name: string;
  email: string;
  roleTitle: string;
  addedAt: string;
}

export type AccountModerationStatus = 'active' | 'suspended' | 'blocked' | 'banned';

export type StaffPermission =
  | 'dashboard'
  | 'requests'
  | 'accounts'
  | 'campaigns'
  | 'broadcasts'
  | 'cms'
  | 'analytics'
  | 'logs'
  | 'staff'
  | 'settings';

export type StaffAccessLevel =
  | 'super_admin'
  | 'moderator'
  | 'content_editor'
  | 'support_agent'
  | 'analyst';

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  department: string;
  accessLevel: StaffAccessLevel;
  permissions: StaffPermission[];
  status: 'active' | 'suspended';
  addedBy?: string;
  lastActiveAt?: string;
  createdAt: string;
}

export type BroadcastType = 'notification' | 'popup' | 'announcement' | 'ad' | 'cta';

export type BroadcastPlacement = 'top_banner' | 'modal_popup' | 'floating_toast' | 'inline_card';

export type BroadcastTargetPage =
  | 'all'
  | 'map'
  | 'safety'
  | 'points'
  | 'campaigns'
  | 'volunteers'
  | 'impact';

export interface AdminBroadcast {
  id: string;
  type: BroadcastType;
  placement: BroadcastPlacement;
  targetPage: BroadcastTargetPage;
  title: string;
  message: string;
  ctaLabel?: string;
  ctaUrl?: string;
  imageUrl?: string;
  priority: 'low' | 'normal' | 'high';
  active: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PageTextsConfig {
  homeHeroBadge: string;
  homeHeroTitle: string;
  homeHeroSubtitle: string;
  homePrimaryCta: string;
  homeSecondaryCta: string;
  mapSectionTitle: string;
  mapSectionSubtitle: string;
  safetySectionTitle: string;
  safetySectionSubtitle: string;
  pointsSectionTitle: string;
  pointsSectionSubtitle: string;
  campaignsSectionTitle: string;
  campaignsSectionSubtitle: string;
  volunteersSectionTitle: string;
  volunteersSectionSubtitle: string;
  impactSectionTitle: string;
  impactSectionSubtitle: string;
  footerTagline: string;
  footerDisclaimer: string;
}

export interface VisitAnalyticsEvent {
  id: string;
  page: string;
  event: string;
  visitorHash?: string;
  timestamp: string;
}

export interface VisitAnalyticsSummary {
  totalVisits: number;
  uniqueVisitors: number;
  todayVisits: number;
  byPage: Record<string, number>;
  dailyHistory: Array<{ date: string; visits: number }>;
  recentEvents: VisitAnalyticsEvent[];
}

export interface AccountUser {
  id: string;
  name: string;
  organizationName?: string;
  entityType?: EntityCategoryType;
  focusAreas?: SocialCategory[];
  physicalAddress?: string;
  hasPhysicalPoint?: boolean;
  email: string;
  phone: string;
  role: AccountRole;
  province: string;
  municipality: string;
  registrationCode?: string;
  approvalStatus?: AccountApprovalStatus;
  verified: boolean;
  suspended?: boolean;
  blocked?: boolean;
  banned?: boolean;
  moderationStatus?: AccountModerationStatus;
  moderationReason?: string;
  staffAccessLevel?: StaffAccessLevel;
  staffPermissions?: StaffPermission[];
  teamMembers?: OrgTeamMember[];
  createdAt: string;
}

export interface HelpGroup {
  id: string;
  category: SocialCategory;
  name: string;
  description: string;
  organizerName: string;
  organizerRole: AccountRole;
  province: string;
  municipality: string;
  meetingPoint: string;
  itemsCollecting: string[];
  whatsappLink?: string;
  membersCount: number;
  status: 'active' | 'paused';
  createdAt: string;
}

export interface TransparencyReportItem {
  id: string;
  monthLabel: string;
  summary: string;
  serverCostsAoa: number;
  donationsReceivedAoa: number;
  publishedAt: string;
}

export interface PlatformSupportConfig {
  enabled: boolean;
  headline: string;
  explanation: string;
  bankName: string;
  accountHolder: string;
  ibanAngola: string;
  multicaixaPhone: string;
  multicaixaReference: string;
  internationalDonationUrl: string;
  internationalLabel: string;
  showServerGoalBar: boolean;
  monthlyServerGoalAoa: number;
  monthlyServerRaisedAoa: number;
  transparencyReports: TransparencyReportItem[];
}

export interface SiteConfig {
  platformTagline: string;
  supportPhone: string;
  supportEmail: string;
  announcementBanner?: string;
  autoApproveRequests: boolean;
  allowAnonymousSafetyReports: boolean;
  enableSafetyAlerts: boolean;
  maxReportsPerHour: number;
  platformSupport: PlatformSupportConfig;
  legalLastUpdated?: string;
  privacyPolicyText?: string;
  termsOfUseText?: string;
  pageTexts?: PageTextsConfig;
}

export type Language = 'pt' | 'en' | 'fr' | 'sw';

export type SocialCategory =
  | 'alimentacao'
  | 'agua'
  | 'energia'
  | 'saude'
  | 'habitacao'
  | 'educacao'
  | 'emprego'
  | 'vulneraveis'
  | 'seguranca';

export interface ImpactMetrics {
  peopleHelped: number;
  mealsDistributed: number;
  foodBasketsDelivered: number;
  foodRescuedKg: number;
  financialDonationsTotal: number;
  activeVolunteers: number;
  registeredOrganizations: number;
  averageResponseHours: number;
  matchSuccessRate: number;
  activeCasesCount?: number;
  resolvedCasesCount?: number;
  supportPointsCount?: number;
}

export type RequestStatus =
  | 'pending_review'
  | 'approved'
  | 'matched'
  | 'in_progress'
  | 'fulfilled'
  | 'cancelled'
  | 'expired'
  | 'rejected';

export type UrgencyLevel = 'low' | 'normal' | 'high' | 'urgent';

export type EntityType =
  | 'request'
  | 'organization'
  | 'company_surplus'
  | 'distribution_point'
  | 'campaign'
  | 'volunteer';

export interface Country {
  id: string;
  code: string;
  name: string;
  phoneCode: string;
  currencyCode: string;
  currencySymbol: string;
  isActive: boolean;
}

export interface Region {
  id: string;
  countryId: string;
  name: string;
  code: string;
  centerLat: number;
  centerLng: number;
}

export interface Municipality {
  id: string;
  regionId: string;
  name: string;
}

export interface UserProfile {
  id: string;
  fullName: string;
  displayName: string;
  email: string;
  phone: string;
  role: UserRole;
  organizationId?: string;
  companyId?: string;
  country: string;
  province: string;
  municipality: string;
  avatarUrl?: string;
  createdAt: string;
  verified: boolean;
}

export interface MediaAttachment {
  id: string;
  type: 'image' | 'video';
  mimeType: string;
  dataUrl: string;
  fileName?: string;
}

export interface HelpRequest {
  id: string;
  requesterId?: string;
  category: SocialCategory;
  beneficiaryType: 'self' | 'family' | 'other';
  safeDisplayName: string;
  isAnonymous?: boolean;
  trackingCode?: string;
  householdTotal: number;
  childrenCount: number;
  elderlyCount: number;
  urgency: UrgencyLevel;
  needs: string[];
  notes?: string;
  mediaAttachments?: MediaAttachment[];
  country: string;
  province: string;
  municipality: string;
  neighborhood: string;
  lat: number;
  lng: number;
  status: RequestStatus;
  contactPhoneProtected: string;
  whatsappPublic?: string;
  matchedOrgId?: string;
  matchedOrgName?: string;
  resolutionSummary?: string;
  resolutionPhotoUrl?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  spamReportsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Organization {
  id: string;
  name: string;
  type: 'ngo' | 'church' | 'foundation' | 'community_group' | 'public_institution';
  logo?: string;
  description: string;
  website?: string;
  phone: string;
  whatsapp: string;
  email: string;
  country: string;
  province: string;
  municipality: string;
  address: string;
  lat: number;
  lng: number;
  registrationNumber: string;
  foundedYear: number;
  interventionAreas: string[];
  verificationStatus: 'unverified' | 'pending_verification' | 'verified' | 'suspended' | 'rejected';
  peopleHelpedCount: number;
  mealsDistributedCount: number;
  activeCampaignsCount: number;
  verifiedDocuments?: {
    id: string;
    name: string;
    type: string;
    verifiedAt?: string;
  }[];
}

export interface FoodSurplus {
  id: string;
  category: SocialCategory;
  companyName: string;
  companyType: 'supermarket' | 'restaurant' | 'hotel' | 'bakery' | 'distributor' | 'producer' | 'logistics';
  title: string;
  description: string;
  quantity: number;
  unit: 'kg' | 'refeicoes' | 'caixas' | 'unidades' | 'litros';
  expiryDate: string;
  storageRequirement: 'ambiente' | 'refrigerado' | 'congelado';
  pickupWindow: string;
  country: string;
  province: string;
  municipality: string;
  address: string;
  lat: number;
  lng: number;
  status: 'available' | 'reserved' | 'picked_up' | 'delivered' | 'expired' | 'cancelled';
  reservedByOrgId?: string;
  reservedByOrgName?: string;
  createdAt: string;
}

export interface DistributionPoint {
  id: string;
  category: SocialCategory;
  organizationId: string;
  organizationName: string;
  verifiedEntity?: boolean;
  name: string;
  addressApprox: string;
  province: string;
  municipality: string;
  lat: number;
  lng: number;
  daysOfWeek: string;
  operatingHours: string;
  supportType: string;
  capacityPerDay: string;
  isOpenToday: boolean;
  isOpenNow: boolean;
  contactPhone: string;
  instructions: string;
}

export interface Campaign {
  id: string;
  category: SocialCategory;
  organizationId: string;
  organizationName: string;
  title: string;
  description: string;
  imageUrl: string;
  financialGoal: number;
  financialRaised: number;
  foodGoalUnits: number;
  foodRaisedUnits: number;
  foodUnitLabel: string;
  currency: string;
  startDate: string;
  endDate: string;
  province: string;
  municipality: string;
  collectionPoint?: string;
  lat?: number;
  lng?: number;
  expectedBeneficiaries: number;
  status: 'active' | 'completed' | 'paused';
}

export interface Donation {
  id: string;
  donorId?: string;
  donorName: string;
  donorEmail?: string;
  campaignId?: string;
  campaignTitle?: string;
  organizationId?: string;
  type: 'financial' | 'food' | 'hygiene' | 'logistics';
  amount?: number;
  currency: string;
  foodDescription?: string;
  paymentMethod?: 'multicaixa_express' | 'multicaixa_ref' | 'bank_transfer' | 'mpesa' | 'card' | 'in_kind';
  transactionReference?: string;
  status: 'pending' | 'processing' | 'paid' | 'delivered' | 'failed' | 'cancelled';
  createdAt: string;
}

export interface Volunteer {
  id: string;
  name: string;
  phone: string;
  email: string;
  province: string;
  municipality: string;
  lat: number;
  lng: number;
  radiusKm: number;
  interests: string[];
  availableDays: string[];
  hoursPerWeek: number;
  hasVehicle: boolean;
  tasksCompleted: number;
  activeStatus: boolean;
}

export interface VolunteerTask {
  id: string;
  category: SocialCategory;
  organizationId: string;
  organizationName: string;
  title: string;
  description: string;
  type: 'pickup' | 'delivery' | 'distribution' | 'logistics' | 'social_outreach';
  province: string;
  municipality: string;
  date: string;
  estimatedHours: number;
  volunteersNeeded: number;
  volunteersAssigned: number;
  status: 'open' | 'assigned' | 'in_progress' | 'completed' | 'cancelled';
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  createdAt: string;
  isRead: boolean;
}

export interface Conversation {
  id: string;
  participantA: { id: string; name: string; role: UserRole };
  participantB: { id: string; name: string; role: UserRole };
  lastMessage: string;
  lastMessageTime: string;
  unreadCount: number;
  relatedRequestId?: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'request' | 'match' | 'donation' | 'campaign' | 'surplus' | 'task' | 'verification';
  createdAt: string;
  isRead: boolean;
  linkAction?: string;
}

export interface ModerationReport {
  id: string;
  targetType: 'request' | 'organization' | 'surplus' | 'user';
  targetId: string;
  targetTitle: string;
  reason: 'fraud' | 'false_info' | 'abuse' | 'spam' | 'inappropriate' | 'other';
  description: string;
  reporterName: string;
  status: 'pending' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  userRole?: string;
  action: string;
  entity: string;
  entityId: string;
  timestamp: string;
  details: string;
  ip: string;
}

export interface SystemSettings {
  platformName: string;
  tagline: string;
  primaryCountry: string;
  defaultCurrency: string;
  supportedCurrencies: string[];
  availableLanguages: string[];
  allowPublicAnonymousRequests: boolean;
  autoMatchRadiusKm: number;
  maintenanceMode: boolean;
  contactEmail: string;
  contactPhone: string;
}
