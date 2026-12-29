import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  X,
  LogIn,
  Building2,
  Heart,
  FileText,
  Scale,
} from 'lucide-react';
import { Navbar } from './components/Navbar';
import { InteractiveMap, type FeedScope } from './components/InteractiveMap';
import { HomeHero, HomeGuideSections, type ReportChannel } from './components/HomeLandingSections';
import { HelpRequestWizard } from './components/HelpRequestWizard';
import { SafetyReportModal } from './components/SafetyReportModal';
import { WantToHelpModal } from './components/WantToHelpModal';
import { DonationModal } from './components/DonationModal';
import { SupportPointModal } from './components/SupportPointModal';
import { DistributionPointsView } from './components/DistributionPointsView';
import { PublicSafetyView } from './components/PublicSafetyView';
import { CampaignsView } from './components/CampaignsView';
import { VolunteerArea } from './components/VolunteerArea';
import { ImpactView } from './components/ImpactView';
import { AuthModal } from './components/AuthModal';
import { CreateCampaignGroupModal } from './components/CreateCampaignGroupModal';
import { AdminPanelView } from './components/AdminPanelView';
import { OrganizationPanelView } from './components/OrganizationPanelView';
import { PlatformSupportModal } from './components/PlatformSupportModal';
import { LegalDocumentModal, type LegalDocType } from './components/LegalDocumentModal';
import {
  AdminTopBanner,
  AdminInlineBroadcasts,
  AdminPopupAndToast,
  useBroadcastDismissals,
} from './components/AdminBroadcastOverlay';
import { mapaJudaApi, getFallbackBootstrap } from './services/api';
import { DEFAULT_PAGE_TEXTS } from './services/pageTextDefaults';
import { UN_SDGS_ANGOLA } from './services/sdgs';
import { useFirebase } from './context/FirebaseProvider';
import {
  applyVolunteerTaskAtomicallyInFirestore,
  createDistributionPointInFirestore,
  createDonationInFirestore,
  createHelpRequestInFirestore,
  createVolunteerInFirestore,
  fetchPublicFirestoreSnapshot,
  flagSpamHelpRequestInFirestore,
  joinHelpGroupAtomicallyInFirestore,
  updateHelpRequestStatusInFirestore,
} from './services/firestoreService';
import type {
  HelpRequest,
  Organization,
  DistributionPoint,
  FoodSurplus,
  Campaign,
  Donation,
  Volunteer,
  VolunteerTask,
  ImpactMetrics,
  SocialCategory,
  AccountUser,
  HelpGroup,
  SiteConfig,
  AdminBroadcast,
  PageTextsConfig,
} from './types';

function getAnonymousSessionVisitorId(): string {
  if (typeof window === 'undefined') return 'vis_ssr';
  const key = 'mapajuda_anon_visit_id';
  try {
    let existing = window.sessionStorage.getItem(key);
    if (!existing) {
      const rand = Math.random().toString(36).slice(2, 10);
      existing = `vis_${Date.now().toString(36)}_${rand}`;
      window.sessionStorage.setItem(key, existing);
    }
    return existing;
  } catch {
    return `vis_${Date.now().toString(36)}`;
  }
}

function readInitialRoute(): { tab: string; legalDoc: LegalDocType | null } {
  if (typeof window === 'undefined') return { tab: 'map', legalDoc: null };
  const path = window.location.pathname.toLowerCase();
  if (path === '/admin') return { tab: 'admin', legalDoc: null };
  if (path === '/painel-organizacao') return { tab: 'org-panel', legalDoc: null };
  if (path === '/privacidade') return { tab: 'map', legalDoc: 'privacy' };
  if (path === '/termos-de-uso') return { tab: 'map', legalDoc: 'terms' };
  return { tab: 'map', legalDoc: null };
}

export default function App() {
  const initialData = getFallbackBootstrap();
  const initialRoute = readInitialRoute();

  const [activeTab, setActiveTab] = useState<string>(initialRoute.tab);
  const [activeLegalDoc, setActiveLegalDoc] = useState<LegalDocType | null>(initialRoute.legalDoc);
  const [mapboxToken, setMapboxToken] = useState<string>(
    (import.meta.env.VITE_MAPBOX_ACCESS_TOKEN || '').trim()
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  // In-memory Auth Session + Firebase Auth sync
  const { authReady, firebaseUser, firebaseAccount, signOutFirebase } = useFirebase();
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AccountUser | null>(null);

  useEffect(() => {
    if (firebaseAccount && (!authToken || authToken === 'firebase')) {
      setCurrentUser(firebaseAccount);
      setAuthToken('firebase');
    } else if (!firebaseAccount && authToken === 'firebase') {
      setCurrentUser(null);
      setAuthToken(null);
    }
  }, [firebaseAccount, authToken]);

  // Domain Data State
  const [helpRequests, setHelpRequests] = useState<HelpRequest[]>(initialData.helpRequests);
  const [organizations, setOrganizations] = useState<Organization[]>(initialData.organizations);
  const [distributionPoints, setDistributionPoints] = useState<DistributionPoint[]>(
    initialData.distributionPoints
  );
  const [surpluses, setSurpluses] = useState<FoodSurplus[]>(initialData.surpluses);
  const [campaigns, setCampaigns] = useState<Campaign[]>(initialData.campaigns);
  const [helpGroups, setHelpGroups] = useState<HelpGroup[]>(initialData.helpGroups);
  const [volunteers, setVolunteers] = useState<Volunteer[]>(initialData.volunteers);
  const [tasks, setTasks] = useState<VolunteerTask[]>(initialData.volunteerTasks);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(initialData.siteConfig);
  const [broadcasts, setBroadcasts] = useState<AdminBroadcast[]>(initialData.broadcasts || []);
  const [metrics, setMetrics] = useState<ImpactMetrics>(initialData.metrics);
  const { dismissedIds, dismiss: dismissBroadcast } = useBroadcastDismissals();

  // Modals & Cross-section Focus
  const [isHelpWizardOpen, setIsHelpWizardOpen] = useState(false);
  const [isWantToHelpOpen, setIsWantToHelpOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportModalChannel, setReportModalChannel] = useState<ReportChannel>('seguranca');
  const [safetyViewChannel, setSafetyViewChannel] = useState<ReportChannel>('seguranca');
  const [isDonationModalOpen, setIsDonationModalOpen] = useState(false);
  const [isPlatformSupportOpen, setIsPlatformSupportOpen] = useState(false);
  const [isSupportPointModalOpen, setIsSupportPointModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [creatorModalTab, setCreatorModalTab] = useState<'campaign' | 'group' | null>(null);
  const [pendingCreatorTab, setPendingCreatorTab] = useState<'campaign' | 'group' | null>(null);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | undefined>(undefined);
  const [focusedPoint, setFocusedPoint] = useState<DistributionPoint | null>(null);
  const [helpingRequest, setHelpingRequest] = useState<HelpRequest | null>(null);
  const [externalCategoryFilter, setExternalCategoryFilter] = useState<SocialCategory | 'all' | null>(
    null
  );
  const [externalScopeFilter, setExternalScopeFilter] = useState<FeedScope | null>(null);

  // Toast Feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const syncUrlPath = useCallback((nextPath: string) => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  }, []);

  const navigateTab = useCallback(
    (tab: string) => {
      setActiveTab(tab);
      setActiveLegalDoc(null);
      if (tab === 'admin') {
        syncUrlPath('/admin');
      } else if (tab === 'org-panel') {
        syncUrlPath('/painel-organizacao');
      } else {
        syncUrlPath('/');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [syncUrlPath]
  );

  const openLegalDoc = useCallback(
    (doc: LegalDocType) => {
      setActiveLegalDoc(doc);
      syncUrlPath(doc === 'privacy' ? '/privacidade' : '/termos-de-uso');
    },
    [syncUrlPath]
  );

  const closeLegalDoc = useCallback(() => {
    setActiveLegalDoc(null);
    if (activeTab === 'admin') syncUrlPath('/admin');
    else if (activeTab === 'org-panel') syncUrlPath('/painel-organizacao');
    else syncUrlPath('/');
  }, [activeTab, syncUrlPath]);

  useEffect(() => {
    const onPopState = () => {
      const next = readInitialRoute();
      setActiveTab(next.tab);
      setActiveLegalDoc(next.legalDoc);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const syncFromBackend = useCallback(async () => {
    setIsSyncing(true);
    try {
      const [config, data, fsSnap] = await Promise.all([
        mapaJudaApi.getConfig(),
        mapaJudaApi.getBootstrap(),
        authReady ? fetchPublicFirestoreSnapshot().catch(() => null) : Promise.resolve(null),
      ]);
      if (config.mapboxToken) {
        setMapboxToken(config.mapboxToken);
      }
      const mergeById = <T extends { id: string }>(primary: T[], secondary: T[]): T[] => {
        const seen = new Set<string>();
        const out: T[] = [];
        for (const item of [...primary, ...secondary]) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            out.push(item);
          }
        }
        return out;
      };
      setHelpRequests(
        fsSnap ? mergeById(fsSnap.helpRequests, data.helpRequests) : data.helpRequests
      );
      setOrganizations(data.organizations);
      setDistributionPoints(
        fsSnap
          ? mergeById(fsSnap.distributionPoints, data.distributionPoints)
          : data.distributionPoints
      );
      setSurpluses(data.surpluses);
      setCampaigns(fsSnap ? mergeById(fsSnap.campaigns, data.campaigns) : data.campaigns);
      setHelpGroups(
        fsSnap
          ? mergeById(fsSnap.helpGroups, data.helpGroups || [])
          : data.helpGroups || []
      );
      setVolunteers(
        fsSnap ? mergeById(fsSnap.volunteers, data.volunteers) : data.volunteers
      );
      setTasks(
        fsSnap ? mergeById(fsSnap.volunteerTasks, data.volunteerTasks) : data.volunteerTasks
      );
      if (data.siteConfig) {
        const mergedPageTexts: PageTextsConfig = {
          ...DEFAULT_PAGE_TEXTS,
          ...(data.siteConfig.pageTexts || {}),
          ...(fsSnap?.siteSettingsPatch?.pageTexts || {}),
        };
        const mergedConfig: SiteConfig = {
          ...data.siteConfig,
          ...(fsSnap?.siteSettingsPatch || {}),
          pageTexts: mergedPageTexts,
          platformSupport: {
            ...data.siteConfig.platformSupport,
            ...(fsSnap?.siteSettingsPatch?.platformSupport || {}),
            transparencyReports:
              fsSnap && fsSnap.transparencyReports.length > 0
                ? mergeById(
                    fsSnap.transparencyReports,
                    data.siteConfig.platformSupport.transparencyReports
                  )
                : data.siteConfig.platformSupport.transparencyReports,
          },
        };
        setSiteConfig(mergedConfig);
      }
      setBroadcasts(
        fsSnap
          ? mergeById(fsSnap.broadcasts || [], data.broadcasts || [])
          : data.broadcasts || []
      );
      setMetrics(data.metrics);
    } finally {
      setIsSyncing(false);
    }
  }, [authReady]);

  useEffect(() => {
    if (!authReady) return;
    syncFromBackend();
    const timer = window.setInterval(syncFromBackend, 45000);
    return () => window.clearInterval(timer);
  }, [authReady, syncFromBackend]);

  // Anonymous visit & navigation analytics (Privacy-by-Design: no PII, random session ID only)
  useEffect(() => {
    if (activeTab === 'admin') return;
    const visitorId = getAnonymousSessionVisitorId();
    mapaJudaApi.trackVisit(activeTab, 'page_view', visitorId).catch(() => {
      // Non-blocking telemetry
    });
  }, [activeTab]);

  const resolvedPageTexts = useMemo<PageTextsConfig>(
    () => ({
      ...DEFAULT_PAGE_TEXTS,
      ...(siteConfig.pageTexts || {}),
    }),
    [siteConfig.pageTexts]
  );

  const handleBroadcastNavigation = useCallback(
    (target: string) => {
      const normalized = target.trim().toLowerCase();
      if (normalized === '#help' || normalized === '/pedir-ajuda') {
        setIsHelpWizardOpen(true);
      } else if (normalized === '#donate' || normalized === '/doar') {
        setSelectedCampaignId(undefined);
        setIsDonationModalOpen(true);
      } else if (normalized === '#support' || normalized === '/apoiar') {
        setIsPlatformSupportOpen(true);
      } else if (normalized === '#safety' || normalized === '/seguranca') {
        navigateTab('safety');
      } else if (normalized === '#points' || normalized === '/pontos') {
        navigateTab('points');
      } else if (normalized === '#campaigns' || normalized === '/campanhas') {
        navigateTab('campaigns');
      } else if (normalized === '#volunteers' || normalized === '/voluntarios') {
        navigateTab('volunteers');
      } else if (normalized === '#impact' || normalized === '/impacto') {
        navigateTab('impact');
      } else if (normalized === '#map' || normalized === '/') {
        scrollToMapSection('all', 'all');
      }
    },
    [navigateTab]
  );

  const scrollToMapSection = (scope?: FeedScope, category?: SocialCategory | 'all') => {
    setActiveTab('map');
    setActiveLegalDoc(null);
    syncUrlPath('/');
    if (scope) setExternalScopeFilter(scope);
    if (category) setExternalCategoryFilter(category);
    window.setTimeout(() => {
      document.getElementById('mapa-interativo')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const openReportModalFor = (channel: ReportChannel) => {
    if (channel === 'seguranca' && siteConfig.enableSafetyAlerts === false) {
      showToast('O módulo de alertas de segurança está temporariamente pausado pela moderação.');
      return;
    }
    setReportModalChannel(channel);
    setIsReportModalOpen(true);
  };

  const openSafetyTabFor = (channel: ReportChannel = 'seguranca') => {
    setSafetyViewChannel(channel);
    navigateTab('safety');
  };

  const handleOpenCreatorModal = useCallback(
    (tab: 'campaign' | 'group') => {
      if (!currentUser || !authToken) {
        setPendingCreatorTab(tab);
        setIsAuthModalOpen(true);
        return;
      }
      setCreatorModalTab(tab);
    },
    [currentUser, authToken]
  );

  const handleAuthenticated = (token: string, user: AccountUser) => {
    setAuthToken(token);
    setCurrentUser(user);
    showToast(`Bem-vindo(a), ${user.organizationName || user.name}!`);
    if (pendingCreatorTab) {
      const targetTab = pendingCreatorTab;
      setPendingCreatorTab(null);
      setCreatorModalTab(targetTab);
      return;
    }
    if (user.role === 'admin') {
      navigateTab('admin');
    } else if (user.role !== 'cidadao') {
      navigateTab('org-panel');
    }
  };

  const handleLogout = async () => {
    try {
      if (firebaseUser) {
        await signOutFirebase();
      }
      if (authToken && authToken !== 'firebase') {
        await mapaJudaApi.logout(authToken);
      }
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken(null);
    setCurrentUser(null);
    if (activeTab === 'admin' || activeTab === 'org-panel') {
      navigateTab('map');
    }
    showToast('Sessão terminada com segurança.');
  };

  const handleCreateHelpRequest = async (
    payload: Partial<HelpRequest> & { contactPhone?: string }
  ): Promise<string | void> => {
    try {
      let createdReq: HelpRequest;
      let pinCode: string | undefined;
      const hasMedia = Array.isArray(payload.mediaAttachments) && payload.mediaAttachments.length > 0;
      const isBasicBackendSession = Boolean(authToken && authToken !== 'firebase');

      if (!hasMedia && !isBasicBackendSession) {
        // Persist directly to Firestore for BOTH verified Google users AND 100% anonymous citizens
        createdReq = await createHelpRequestInFirestore(
          payload,
          firebaseUser?.emailVerified ? firebaseUser.uid : null
        );
        pinCode = createdReq.trackingCode;
      } else {
        const res = await mapaJudaApi.createHelpRequest(payload);
        createdReq = res.request;
        pinCode = res.trackingCode || res.request.trackingCode;
      }
      setHelpRequests((prev) => [createdReq, ...prev.filter((r) => r.id !== createdReq.id)]);
      const toastByCat =
        payload.category === 'seguranca'
          ? `Denúncia de Segurança Pública (CISP 111) registada.${pinCode ? ` PIN: ${pinCode}` : ''}`
          : payload.category === 'agua'
          ? `Denúncia de Água Potável registada.${pinCode ? ` PIN: ${pinCode}` : ''}`
          : payload.category === 'energia'
          ? `Denúncia de Luz / Energia registada.${pinCode ? ` PIN: ${pinCode}` : ''}`
          : `Pedido publicado no mapa com privacidade (~600m).${pinCode ? ` PIN: ${pinCode}` : ''}`;
      showToast(toastByCat);
      syncFromBackend();
      return pinCode;
    } catch (err) {
      showToast((err as Error).message || 'Não foi possível ligar ao servidor. Tente novamente.');
      return undefined;
    }
  };

  const handleConfirmAnonymousPin = async (requestId: string, pin: string): Promise<boolean> => {
    try {
      await mapaJudaApi.confirmAnonymousResolution(requestId, pin);
      showToast('Resolução confirmada com sucesso pelo seu PIN anónimo!');
      syncFromBackend();
      return true;
    } catch {
      return false;
    }
  };

  const handleReportSpam = async (requestId: string) => {
    try {
      if (firebaseUser?.emailVerified && requestId.startsWith('req_fb_')) {
        await flagSpamHelpRequestInFirestore(requestId);
      } else {
        await mapaJudaApi.reportSpam(requestId);
      }
      showToast('Registo sinalizado para revisão da equipa de moderação.');
      syncFromBackend();
    } catch {
      showToast('Não foi possível enviar a sinalização agora.');
    }
  };

  const handleCreateSupportPoint = async (payload: Partial<DistributionPoint>) => {
    try {
      const point = firebaseUser?.emailVerified
        ? await createDistributionPointInFirestore(payload, firebaseUser.uid)
        : (await mapaJudaApi.createSupportPoint(payload)).point;
      setDistributionPoints((prev) => [point, ...prev.filter((p) => p.id !== point.id)]);
      showToast(`Ponto de apoio "${point.name}" publicado no MapaJuda.`);
      syncFromBackend();
    } catch {
      showToast('Erro ao registar ponto de apoio.');
    }
  };

  const handleDonationComplete = async (donation: Partial<Donation>) => {
    try {
      if (firebaseUser?.emailVerified) {
        await createDonationInFirestore(donation, firebaseUser.uid);
      } else {
        await mapaJudaApi.createDonation(donation);
      }
      showToast('Doação registada com sucesso! Obrigado pela solidariedade.');
      syncFromBackend();
    } catch {
      showToast('Doação registada localmente.');
    }
  };

  const handleReserveSurplus = async (surplusId: string) => {
    try {
      await mapaJudaApi.reserveSurplus(
        surplusId,
        currentUser?.organizationName || currentUser?.name || 'Rede Solidária MapaJuda'
      );
      showToast('Doação reservada para recolha. Contacte o ponto indicado.');
      syncFromBackend();
    } catch {
      showToast('Não foi possível reservar este lote agora.');
    }
  };

  const handleMarkRequestFulfilled = async (requestId: string) => {
    try {
      if (firebaseUser?.emailVerified && requestId.startsWith('req_fb_')) {
        await updateHelpRequestStatusInFirestore(requestId, 'fulfilled', firebaseUser.uid, {
          resolutionSummary: 'Caso marcado como atendido na rede MapaJuda.',
        });
      } else {
        await mapaJudaApi.updateRequestStatus(requestId, 'fulfilled');
      }
      showToast('Caso marcado como atendido. Obrigado por ajudar!');
      syncFromBackend();
    } catch {
      showToast('Não foi possível atualizar o estado agora.');
    }
  };

  const handleConfirmOfferHelp = async () => {
    if (!helpingRequest) return;
    const actorName =
      currentUser?.organizationName || currentUser?.name || 'Voluntário da Rede MapaJuda';
    try {
      if (firebaseUser?.emailVerified && helpingRequest.id.startsWith('req_fb_')) {
        await updateHelpRequestStatusInFirestore(
          helpingRequest.id,
          'in_progress',
          firebaseUser.uid,
          { matchedOrgName: actorName }
        );
      } else {
        await mapaJudaApi.updateRequestStatus(helpingRequest.id, 'in_progress', actorName);
      }
      showToast(`Compromisso registado para apoiar ${helpingRequest.safeDisplayName}.`);
      setHelpingRequest(null);
      syncFromBackend();
    } catch {
      setHelpingRequest(null);
    }
  };

  const handleRegisterVolunteer = async (vol: Partial<Volunteer>) => {
    try {
      if (firebaseUser?.emailVerified) {
        const created = await createVolunteerInFirestore(vol, firebaseUser.uid);
        setVolunteers((prev) => [created, ...prev.filter((v) => v.id !== created.id)]);
      } else {
        await mapaJudaApi.registerVolunteer(vol);
      }
      showToast('Inscrição como voluntário concluída com sucesso!');
      syncFromBackend();
    } catch {
      showToast('Erro ao concluir inscrição.');
    }
  };

  const handleApplyTask = async (taskId: string) => {
    try {
      if (firebaseUser?.emailVerified && taskId.startsWith('task_fb_')) {
        await applyVolunteerTaskAtomicallyInFirestore(
          taskId,
          firebaseUser.uid,
          currentUser?.name || firebaseUser.displayName || 'Voluntário'
        );
      } else {
        await mapaJudaApi.applyToTask(taskId);
      }
      showToast('Candidatura confirmada na missão comunitária!');
      syncFromBackend();
    } catch {
      showToast('Não foi possível confirmar a candidatura agora.');
    }
  };

  const handleJoinHelpGroup = async (groupId: string) => {
    try {
      if (firebaseUser?.emailVerified && groupId.startsWith('grp_fb_')) {
        await joinHelpGroupAtomicallyInFirestore(
          groupId,
          firebaseUser.uid,
          currentUser?.name || firebaseUser.displayName || 'Voluntário'
        );
        setHelpGroups((prev) =>
          prev.map((g) => (g.id === groupId ? { ...g, membersCount: g.membersCount + 1 } : g))
        );
        showToast('Entrou no grupo com sucesso! Partilhe para convidar mais pessoas.');
      } else {
        const { group } = await mapaJudaApi.joinHelpGroup(groupId);
        setHelpGroups((prev) => prev.map((g) => (g.id === group.id ? group : g)));
        showToast(`Entrou no grupo "${group.name}". Partilhe para convidar mais pessoas!`);
      }
    } catch {
      showToast('Não foi possível entrar no grupo agora.');
    }
  };

  // Strictly separated reporting lists (never mixed)
  const safetyRequests = helpRequests.filter((r) => r.category === 'seguranca');
  const waterRequests = helpRequests.filter((r) => r.category === 'agua');
  const energyRequests = helpRequests.filter((r) => r.category === 'energia');

  const safetySupportPoints = distributionPoints.filter(
    (p) => p.category === 'seguranca' || p.category === 'habitacao'
  );
  const waterSupportPoints = distributionPoints.filter((p) => p.category === 'agua');

  const sdgCounts = useMemo<Record<number, number>>(() => {
    const counts: Record<number, number> = {};
    for (const sdg of UN_SDGS_ANGOLA) {
      if (sdg.linkedCategory) {
        const cat = sdg.linkedCategory;
        counts[sdg.number] =
          helpRequests.filter((r) => r.category === cat).length +
          distributionPoints.filter((p) => p.category === cat).length +
          campaigns.filter((c) => c.category === cat).length +
          helpGroups.filter((g) => g.category === cat).length;
      } else {
        // ODS 17 — Parcerias e Meios de Implementação
        counts[sdg.number] = organizations.length + campaigns.length + helpGroups.length;
      }
    }
    return counts;
  }, [helpRequests, distributionPoints, campaigns, helpGroups, organizations]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col font-sans">
      {/* Clean Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-md bg-slate-950 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-800 flex items-center gap-3 text-xs sm:text-sm"
        >
          <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
          <span className="font-medium leading-snug">{toastMessage}</span>
          <button
            type="button"
            aria-label="Fechar aviso"
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Navigation Bar (Strict 3-Zone Contract) */}
      <Navbar
        activeTab={activeTab}
        onTabChange={navigateTab}
        onOpenHelpWizard={() => setIsHelpWizardOpen(true)}
      />

      {/* Live Admin Broadcast Top Banner (public views only) */}
      {activeTab !== 'admin' && (
        <AdminTopBanner
          broadcasts={broadcasts}
          currentPage={activeTab}
          dismissedIds={dismissedIds}
          onDismiss={dismissBroadcast}
          onNavigateAction={handleBroadcastNavigation}
        />
      )}

      {/* Main Content */}
      <main className="flex-1">
        {activeTab !== 'admin' && (
          <AdminInlineBroadcasts
            broadcasts={broadcasts}
            currentPage={activeTab}
            dismissedIds={dismissedIds}
            onDismiss={dismissBroadcast}
            onNavigateAction={handleBroadcastNavigation}
          />
        )}

        {activeTab === 'map' && (
          <>
            <HomeHero
              metrics={metrics}
              activeRequestsCount={helpRequests.length}
              supportPointsCount={distributionPoints.length}
              pageTexts={resolvedPageTexts}
              onOpenHelpWizard={() => setIsHelpWizardOpen(true)}
              onOpenWantToHelpModal={() => setIsWantToHelpOpen(true)}
              onOpenReportModal={openReportModalFor}
              onScrollToMap={(scope, cat) => scrollToMapSection(scope || 'requests', cat)}
              onOpenPointsTab={() => navigateTab('points')}
              onOpenDonationModal={() => {
                setSelectedCampaignId(undefined);
                setIsDonationModalOpen(true);
              }}
              onOpenPlatformSupportModal={() => setIsPlatformSupportOpen(true)}
              onOpenSafetyTab={openSafetyTabFor}
              onOpenCampaignsTab={() => navigateTab('campaigns')}
              onOpenVolunteersTab={() => navigateTab('volunteers')}
              onOpenAuthModal={() => {
                if (currentUser && currentUser.role !== 'admin') {
                  navigateTab('org-panel');
                } else {
                  setIsAuthModalOpen(true);
                }
              }}
            />

            <InteractiveMap
              helpRequests={helpRequests}
              distributionPoints={distributionPoints}
              surpluses={surpluses}
              campaigns={campaigns}
              organizations={organizations}
              mapboxToken={mapboxToken}
              isSyncing={isSyncing}
              onRefresh={syncFromBackend}
              onOpenHelpWizard={() => setIsHelpWizardOpen(true)}
              onOpenDonationModal={() => {
                setSelectedCampaignId(undefined);
                setIsDonationModalOpen(true);
              }}
              onOpenSupportPointModal={() => setIsSupportPointModalOpen(true)}
              onOfferHelpToRequest={(req) => setHelpingRequest(req)}
              onMarkRequestFulfilled={handleMarkRequestFulfilled}
              onConfirmAnonymousPin={handleConfirmAnonymousPin}
              onReportSpam={handleReportSpam}
              onReserveSurplus={handleReserveSurplus}
              focusedPoint={focusedPoint}
              externalCategoryFilter={externalCategoryFilter}
              externalScopeFilter={externalScopeFilter}
              sectionTitle={resolvedPageTexts.mapSectionTitle}
              sectionSubtitle={resolvedPageTexts.mapSectionSubtitle}
            />

            <HomeGuideSections
              sdgCounts={sdgCounts}
              onSelectCategoryAndScroll={(cat) => scrollToMapSection('all', cat)}
              onOpenHelpWizard={() => setIsHelpWizardOpen(true)}
              onOpenWantToHelpModal={() => setIsWantToHelpOpen(true)}
              onOpenDonationModal={() => {
                setSelectedCampaignId(undefined);
                setIsDonationModalOpen(true);
              }}
              onOpenPlatformSupportModal={() => setIsPlatformSupportOpen(true)}
              onOpenVolunteersTab={() => navigateTab('volunteers')}
              onOpenAuthModal={() => {
                if (currentUser && currentUser.role !== 'admin') {
                  navigateTab('org-panel');
                } else {
                  setIsAuthModalOpen(true);
                }
              }}
            />
          </>
        )}

        {activeTab === 'safety' && (
          <PublicSafetyView
            initialChannel={safetyViewChannel}
            sectionTitle={resolvedPageTexts.safetySectionTitle}
            sectionSubtitle={resolvedPageTexts.safetySectionSubtitle}
            safetyRequests={safetyRequests}
            waterRequests={waterRequests}
            energyRequests={energyRequests}
            safetySupportPoints={safetySupportPoints}
            waterSupportPoints={waterSupportPoints}
            onOpenReportModal={openReportModalFor}
            onViewCategoryOnMap={(category) => scrollToMapSection('all', category)}
            onOfferHelpToRequest={(req) => setHelpingRequest(req)}
          />
        )}

        {activeTab === 'points' && (
          <DistributionPointsView
            distributionPoints={distributionPoints}
            sectionTitle={resolvedPageTexts.pointsSectionTitle}
            sectionSubtitle={resolvedPageTexts.pointsSectionSubtitle}
            onOpenMapLocation={(point) => {
              setFocusedPoint(point);
              scrollToMapSection('points');
            }}
            onOpenSupportPointModal={() => setIsSupportPointModalOpen(true)}
          />
        )}

        {activeTab === 'campaigns' && (
          <CampaignsView
            campaigns={campaigns}
            helpGroups={helpGroups}
            currentUser={currentUser}
            sectionTitle={resolvedPageTexts.campaignsSectionTitle}
            sectionSubtitle={resolvedPageTexts.campaignsSectionSubtitle}
            onOpenDonationModal={(campaignId) => {
              setSelectedCampaignId(campaignId);
              setIsDonationModalOpen(true);
            }}
            onOpenVolunteerArea={() => navigateTab('volunteers')}
            onOpenAuthModal={() => setIsAuthModalOpen(true)}
            onLogout={handleLogout}
            onOpenCreatorModal={handleOpenCreatorModal}
            onJoinHelpGroup={handleJoinHelpGroup}
            currentCurrency="AOA"
          />
        )}

        {activeTab === 'volunteers' && (
          <VolunteerArea
            volunteers={volunteers}
            volunteerTasks={tasks}
            sectionTitle={resolvedPageTexts.volunteersSectionTitle}
            sectionSubtitle={resolvedPageTexts.volunteersSectionSubtitle}
            onRegisterVolunteer={handleRegisterVolunteer}
            onApplyTask={handleApplyTask}
          />
        )}

        {activeTab === 'impact' && (
          <ImpactView
            metrics={metrics}
            organizations={organizations}
            helpRequests={helpRequests}
            sectionTitle={resolvedPageTexts.impactSectionTitle}
            sectionSubtitle={resolvedPageTexts.impactSectionSubtitle}
            currentCurrency="AOA"
          />
        )}

        {activeTab === 'org-panel' && (
          <OrganizationPanelView
            authToken={authToken}
            currentUser={currentUser}
            helpRequests={helpRequests}
            campaigns={campaigns}
            onOpenAuthModal={() => setIsAuthModalOpen(true)}
            onOpenCreateCampaign={() => handleOpenCreatorModal('campaign')}
            onUserUpdated={(updatedUser) => setCurrentUser(updatedUser)}
            onDataChanged={syncFromBackend}
            onLogout={handleLogout}
            onBackToSite={() => navigateTab('map')}
          />
        )}

        {activeTab === 'admin' && (
          <AdminPanelView
            authToken={authToken}
            currentUser={currentUser}
            onAdminAuthenticated={handleAuthenticated}
            onLogout={handleLogout}
            onBackToSite={() => navigateTab('map')}
            onDataChanged={syncFromBackend}
          />
        )}
      </main>

      {/* Live Admin Broadcast Popups & Floating Notifications (public views only) */}
      {activeTab !== 'admin' && (
        <AdminPopupAndToast
          broadcasts={broadcasts}
          currentPage={activeTab}
          dismissedIds={dismissedIds}
          onDismiss={dismissBroadcast}
          onNavigateAction={handleBroadcastNavigation}
        />
      )}

      {/* Modals */}
      <HelpRequestWizard
        isOpen={isHelpWizardOpen}
        onClose={() => setIsHelpWizardOpen(false)}
        onSubmit={handleCreateHelpRequest}
        onOpenLegalDoc={openLegalDoc}
      />

      <WantToHelpModal
        isOpen={isWantToHelpOpen}
        onClose={() => setIsWantToHelpOpen(false)}
        onGoToMapRequests={() => scrollToMapSection('requests', 'all')}
        onOpenDonation={() => {
          setSelectedCampaignId(undefined);
          setIsDonationModalOpen(true);
        }}
        onGoToCampaignsAndGroups={() => navigateTab('campaigns')}
        onGoToVolunteers={() => navigateTab('volunteers')}
        onOpenAuthRegister={() => {
          if (currentUser && currentUser.role !== 'admin') {
            navigateTab('org-panel');
          } else {
            setIsAuthModalOpen(true);
          }
        }}
      />

      <SafetyReportModal
        isOpen={isReportModalOpen}
        initialChannel={reportModalChannel}
        onClose={() => setIsReportModalOpen(false)}
        onSubmit={handleCreateHelpRequest}
        onOpenLegalDoc={openLegalDoc}
      />

      <SupportPointModal
        isOpen={isSupportPointModalOpen}
        onClose={() => setIsSupportPointModalOpen(false)}
        onSubmit={handleCreateSupportPoint}
      />

      <DonationModal
        isOpen={isDonationModalOpen}
        onClose={() => {
          setIsDonationModalOpen(false);
          setSelectedCampaignId(undefined);
        }}
        campaigns={campaigns}
        preselectedCampaignId={selectedCampaignId}
        onDonationComplete={handleDonationComplete}
        currentCurrency="AOA"
      />

      <PlatformSupportModal
        isOpen={isPlatformSupportOpen}
        config={siteConfig.platformSupport}
        onClose={() => setIsPlatformSupportOpen(false)}
      />

      <LegalDocumentModal
        docType={activeLegalDoc}
        siteConfig={siteConfig}
        onClose={closeLegalDoc}
        onSwitchDoc={openLegalDoc}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => {
          setIsAuthModalOpen(false);
          setPendingCreatorTab(null);
        }}
        onAuthenticated={handleAuthenticated}
        onOpenLegalDoc={openLegalDoc}
      />

      <CreateCampaignGroupModal
        isOpen={creatorModalTab !== null}
        initialTab={creatorModalTab || 'campaign'}
        currentUser={currentUser}
        authToken={authToken}
        onClose={() => setCreatorModalTab(null)}
        onRequireAuth={() => setIsAuthModalOpen(true)}
        onCampaignCreated={(camp) => {
          setCampaigns((prev) => [camp, ...prev]);
          showToast(`Campanha "${camp.title}" publicada! Partilhe nas redes sociais.`);
          syncFromBackend();
        }}
        onGroupCreated={(grp) => {
          setHelpGroups((prev) => [grp, ...prev]);
          showToast(`Grupo "${grp.name}" criado! Convide amigos pelo WhatsApp.`);
          syncFromBackend();
        }}
      />

      {/* Simple Confirmation Modal when clicking "Ajudar" on a case */}
      {helpingRequest && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-950">Oferecer Ajuda Direta</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {helpingRequest.safeDisplayName} · {helpingRequest.municipality},{' '}
                  {helpingRequest.province}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHelpingRequest(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 text-xs text-slate-700 space-y-1.5">
              <p className="font-semibold text-slate-900">Necessidades indicadas:</p>
              <p>{helpingRequest.needs.join(' · ')}</p>
              <p className="text-slate-500 pt-1">
                Contacto mediado pela rede local: {helpingRequest.contactPhoneProtected}
              </p>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Não precisa de conta para ajudar! Ao confirmar, o pino passa a Laranja ("Em Atendimento") para coordenar o apoio sem duplicações.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setHelpingRequest(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmOfferHelp}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer"
              >
                Confirmar que vou ajudar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Civic Footer: Emergency Numbers, Platform Support, Legal (Lei 22/11), Org Panel & Branded Admin */}
      <footer className="bg-white border-t border-slate-200 mt-10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4 text-xs text-slate-500">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-2 gap-y-1">
              <span className="font-bold text-slate-900">MapaJuda Angola</span>
              <span aria-hidden="true">·</span>
              <span>{resolvedPageTexts.footerTagline || siteConfig.platformTagline}</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsPlatformSupportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 font-semibold transition-colors cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5 text-blue-700" />
                <span>Apoiar a Plataforma</span>
              </button>

              {currentUser && currentUser.role !== 'admin' ? (
                <button
                  type="button"
                  onClick={() => navigateTab('org-panel')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    activeTab === 'org-panel'
                      ? 'bg-blue-700 text-white'
                      : 'bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Painel: {currentUser.organizationName || currentUser.name}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsAuthModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 text-blue-700" />
                  <span>ONG / Empresa / Governo</span>
                </button>
              )}

              {/* Footer Management Button featuring only the MapaJuda Site Logo Icon */}
              <button
                type="button"
                onClick={() => navigateTab('admin')}
                aria-label="Gestão da plataforma"
                title="MapaJuda"
                className={`inline-flex items-center justify-center p-2 rounded-lg border transition-colors cursor-pointer ${
                  activeTab === 'admin'
                    ? 'bg-slate-950 text-white border-slate-950'
                    : 'bg-white hover:bg-slate-50 text-slate-900 border-slate-300'
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  className="w-4 h-4 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    d="M12 2.25C7.72 2.25 4.25 5.72 4.25 10C4.25 15.25 10.68 20.68 11.58 21.41C11.83 21.61 12.17 21.61 12.42 21.41C13.32 20.68 19.75 15.25 19.75 10C19.75 5.72 16.28 2.25 12 2.25Z"
                    fill={activeTab === 'admin' ? '#3B82F6' : '#1D4ED8'}
                  />
                  <path
                    d="M12 13.6C12 13.6 8.5 11.45 8.5 9.15C8.5 8.05 9.35 7.25 10.35 7.25C11.05 7.25 11.65 7.62 12 8.18C12.35 7.62 12.95 7.25 13.65 7.25C14.65 7.25 15.5 8.05 15.5 9.15C15.5 11.45 12 13.6 12 13.6Z"
                    fill="#FFFFFF"
                  />
                </svg>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-slate-600 tabular-nums text-center sm:text-left">
              <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
              <span>
                Emergências Angola: <strong className="text-slate-900">111 CISP</strong> · 113 Polícia · 115 Bombeiros · 112 Emergência Médica · 15015 SOS Criança
              </span>
            </span>

            <div className="flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => openLegalDoc('privacy')}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-950 font-medium cursor-pointer"
              >
                <Scale className="w-3.5 h-3.5 text-blue-700" />
                <span>Privacidade e Anonimato (Lei n.º 22/11)</span>
              </button>
              <button
                type="button"
                onClick={() => openLegalDoc('terms')}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-950 font-medium cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                <span>Termos de Uso</span>
              </button>
            </div>
          </div>
          {resolvedPageTexts.footerDisclaimer && (
            <p className="text-[11px] text-slate-400 text-center sm:text-left leading-relaxed">
              {resolvedPageTexts.footerDisclaimer}
            </p>
          )}
        </div>
      </footer>
    </div>
  );
}
