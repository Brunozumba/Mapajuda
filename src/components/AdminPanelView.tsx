import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  FileText,
  Heart,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  RefreshCw,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AccountModerationStatus,
  AccountRole,
  AccountUser,
  AdminBroadcast,
  AuditLog,
  Campaign,
  DistributionPoint,
  EntityCategoryType,
  HelpGroup,
  PageTextsConfig,
  RequestStatus,
  SiteConfig,
  SocialCategory,
  StaffAccessLevel,
  StaffMember,
  StaffPermission,
  UrgencyLevel,
  VisitAnalyticsSummary,
} from '../types';
import {
  getFallbackBootstrap,
  mapaJudaApi,
  type AdminOverviewPayload,
} from '../services/api';
import { useFirebase } from '../context/FirebaseProvider';
import {
  adminAddTransparencyReportInFirestore,
  adminCreateBroadcastInFirestore,
  adminCreateFirestoreUser,
  adminCreateStaffInFirestore,
  adminDeleteFirestoreDoc,
  adminFetchAuditLogsFromFirestore,
  adminFetchBroadcastsFromFirestore,
  adminFetchDonationsFromFirestore,
  adminFetchFirestoreUsers,
  adminFetchStaffFromFirestore,
  adminLogEventInFirestore,
  adminSaveSiteSettingsInFirestore,
  adminUpdateBroadcastInFirestore,
  adminUpdateCampaignStatusInFirestore,
  adminUpdateDistributionPointInFirestore,
  adminUpdateFirestoreUser,
  adminUpdateHelpGroupInFirestore,
  adminUpdateHelpRequestInFirestore,
  adminUpdateStaffInFirestore,
  createCampaignInFirestore,
  createDistributionPointInFirestore,
  createHelpGroupInFirestore,
  createHelpRequestInFirestore,
  fetchPublicFirestoreSnapshot,
} from '../services/firestoreService';
import {
  ALL_STAFF_PERMISSIONS,
  DEFAULT_PAGE_TEXTS,
} from '../services/pageTextDefaults';
import {
  AdminAnalyticsView,
  AdminDashboardOverview,
  AdminLogsView,
} from './admin/AdminDashboardAndAnalytics';
import {
  AdminBroadcastsManager,
  AdminPageTextsCms,
  AdminSettingsAndLegal,
} from './admin/AdminBroadcastsAndCms';
import {
  AdminAccountsModeration,
  AdminCampaignsPointsCrud,
  AdminRequestsCrud,
  AdminStaffRbacManager,
} from './admin/AdminOperationsAndTeam';

interface AdminPanelViewProps {
  authToken: string | null;
  currentUser: AccountUser | null;
  onAdminAuthenticated: (token: string, user: AccountUser) => void;
  onLogout: () => void;
  onBackToSite: () => void;
  onDataChanged: () => void;
}

interface SidebarGroup {
  label: string;
  items: Array<{
    id: StaffPermission;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    label: 'Visão Geral',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Operações & Mapa',
    items: [
      { id: 'requests', label: 'Pedidos & Denúncias', icon: MapPin },
      { id: 'campaigns', label: 'Campanhas & Pontos', icon: Heart },
    ],
  },
  {
    label: 'Contas & Equipa',
    items: [
      { id: 'accounts', label: 'Contas & Moderação', icon: Users },
      { id: 'staff', label: 'Funcionários & Acessos', icon: UserCheck },
    ],
  },
  {
    label: 'Comunicação & CMS',
    items: [
      { id: 'broadcasts', label: 'Popups, Avisos & CTAs', icon: Megaphone },
      { id: 'cms', label: 'Textos das Páginas', icon: FileText },
    ],
  },
  {
    label: 'Monitorização & Sistema',
    items: [
      { id: 'analytics', label: 'Visitas & Analítica', icon: BarChart3 },
      { id: 'logs', label: 'Logs & Eventos', icon: History },
      { id: 'settings', label: 'Definições & Legal', icon: Settings },
    ],
  },
];

function createEmptyAnalytics(): VisitAnalyticsSummary {
  const today = new Date().toISOString().slice(0, 10);
  return {
    totalVisits: 1,
    uniqueVisitors: 1,
    todayVisits: 1,
    byPage: { home: 1 },
    dailyHistory: [{ date: today, visits: 1 }],
    recentEvents: [],
  };
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  authToken,
  currentUser,
  onAdminAuthenticated,
  onLogout,
  onBackToSite,
  onDataChanged,
}) => {
  const {
    firebaseUser,
    isFirebaseAdmin,
    signInWithGoogle,
    signOutFirebase,
  } = useFirebase();

  const isBackendAdmin = Boolean(authToken && authToken !== 'firebase' && currentUser?.role === 'admin');
  const isFirebaseAdminOnly = Boolean(!isBackendAdmin && isFirebaseAdmin && firebaseUser);
  const isAdminSession = isBackendAdmin || isFirebaseAdminOnly;

  // Allowed modules based on staff RBAC
  const allowedPermissions = useMemo<StaffPermission[]>(() => {
    if (currentUser?.staffPermissions && currentUser.staffPermissions.length > 0) {
      return currentUser.staffPermissions;
    }
    return ALL_STAFF_PERMISSIONS;
  }, [currentUser?.staffPermissions]);

  const [section, setSection] = useState<StaffPermission>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Auth Gate state
  const [authTab, setAuthTab] = useState<'passphrase' | 'staff'>('passphrase');
  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Data state
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const flash = useCallback((text: string, type: 'ok' | 'err' = 'ok') => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    if (!allowedPermissions.includes(section) && allowedPermissions.length > 0) {
      setSection(allowedPermissions[0]);
    }
  }, [allowedPermissions, section]);

  useEffect(() => {
    if (isAdminSession) return;
    mapaJudaApi
      .getAuthStatus(null)
      .then((res) => setAdminConfigured(res.adminConfigured))
      .catch(() => setAdminConfigured(true));
  }, [isAdminSession]);

  const loadOverview = useCallback(async () => {
    if (!isAdminSession) return;
    setLoading(true);
    try {
      if (isBackendAdmin && authToken) {
        const data = await mapaJudaApi.getAdminOverview(authToken);
        setOverview({
          ...data,
          broadcasts: Array.isArray(data.broadcasts) ? data.broadcasts : [],
          staffMembers: Array.isArray(data.staffMembers) ? data.staffMembers : [],
          analytics: data.analytics || createEmptyAnalytics(),
        });
      } else if (isFirebaseAdminOnly) {
        const [fbSnap, fbUsers, fbDonations, fbBroadcasts, fbStaff, fbLogs, baseBoot] =
          await Promise.all([
            fetchPublicFirestoreSnapshot(),
            adminFetchFirestoreUsers().catch(() => []),
            adminFetchDonationsFromFirestore().catch(() => []),
            adminFetchBroadcastsFromFirestore().catch(() => []),
            adminFetchStaffFromFirestore().catch(() => []),
            adminFetchAuditLogsFromFirestore().catch(() => []),
            mapaJudaApi.getBootstrap().catch(() => getFallbackBootstrap()),
          ]);

        const mergeById = <T extends { id: string }>(primary: T[], fallback: T[]) => {
          const map = new Map<string, T>();
          for (const item of fallback) map.set(item.id, item);
          for (const item of primary) map.set(item.id, item);
          return Array.from(map.values());
        };

        const mergedSiteConfig: SiteConfig = {
          ...baseBoot.siteConfig,
          ...(fbSnap.siteSettingsPatch || {}),
          pageTexts: {
            ...DEFAULT_PAGE_TEXTS,
            ...(baseBoot.siteConfig.pageTexts || {}),
            ...(fbSnap.siteSettingsPatch?.pageTexts || {}),
          },
          platformSupport: {
            ...baseBoot.siteConfig.platformSupport,
            ...(fbSnap.siteSettingsPatch?.platformSupport || {}),
            transparencyReports:
              fbSnap.transparencyReports.length > 0
                ? fbSnap.transparencyReports
                : baseBoot.siteConfig.platformSupport.transparencyReports,
          },
        };

        setOverview({
          metrics: baseBoot.metrics,
          accounts: fbUsers,
          helpRequests: mergeById(fbSnap.helpRequests, baseBoot.helpRequests),
          campaigns: mergeById(fbSnap.campaigns, baseBoot.campaigns),
          helpGroups: mergeById(fbSnap.helpGroups, baseBoot.helpGroups),
          distributionPoints: mergeById(fbSnap.distributionPoints, baseBoot.distributionPoints),
          donations: mergeById(fbDonations, baseBoot.donations),
          volunteers: mergeById(fbSnap.volunteers, baseBoot.volunteers),
          surpluses: baseBoot.surpluses,
          broadcasts: mergeById(fbBroadcasts, baseBoot.broadcasts || []),
          staffMembers: fbStaff,
          analytics: createEmptyAnalytics(),
          auditLogs: fbLogs,
          siteConfig: mergedSiteConfig,
        });
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erro ao carregar dados da consola.', 'err');
    } finally {
      setLoading(false);
    }
  }, [isAdminSession, isBackendAdmin, isFirebaseAdminOnly, authToken, flash]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const recordFirestoreAudit = useCallback(
    async (action: string, entity: string, entityId: string, details: string) => {
      if (!isFirebaseAdminOnly || !firebaseUser) return;
      await adminLogEventInFirestore({
        userId: firebaseUser.uid,
        userName: firebaseUser.displayName || firebaseUser.email || 'Gestor',
        userRole: 'admin',
        action,
        entity,
        entityId,
        details,
      });
    },
    [isFirebaseAdminOnly, firebaseUser]
  );

  // --- Auth Handlers ---
  const handlePassphraseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      if (!adminConfigured) {
        if (password.length < 8) {
          throw new Error('Defina uma senha com pelo menos 8 caracteres.');
        }
        if (password !== confirmPassword) {
          throw new Error('As senhas não coincidem.');
        }
        const res = await mapaJudaApi.bootstrapAdmin(password);
        onAdminAuthenticated(res.token, res.user);
      } else {
        const res = await mapaJudaApi.loginAdmin(password);
        onAdminAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Falha na autenticação.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleStaffLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await mapaJudaApi.loginAccount(staffEmail, staffPassword);
      if (res.user.role !== 'admin') {
        throw new Error('Esta conta não tem permissões de acesso à consola de gestão.');
      }
      onAdminAuthenticated(res.token, res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Credenciais de funcionário inválidas.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleAdminSignIn = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erro ao autenticar com Google.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOutAll = async () => {
    if (firebaseUser) {
      await signOutFirebase().catch(() => {});
    }
    onLogout();
  };

  // --- Unified Mutation Wrapper ---
  const runAction = async (fn: () => Promise<void>, successMessage: string) => {
    setBusy(true);
    try {
      await fn();
      await loadOverview();
      onDataChanged();
      flash(successMessage, 'ok');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Erro ao executar operação.', 'err');
    } finally {
      setBusy(false);
    }
  };

  // --- Auth Gate Render ---
  if (!isAdminSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-900">Consola de Gestão MapaJuda</h1>
                <p className="text-xs text-slate-500">Acesso autenticado de equipa e operação</p>
              </div>
            </div>
            <button
              onClick={onBackToSite}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              title="Voltar ao Site"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={authLoading}
            onClick={handleGoogleAdminSignIn}
            className="w-full py-2.5 px-4 border border-slate-300 hover:bg-slate-50 rounded-lg text-sm font-semibold text-slate-800 flex items-center justify-center gap-2 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.23 1.18-3.26 0-6.02-2.2-7-5.16H1.01v3.14C3.05 21.2 7.24 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5 14.01c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.15H1.01C.37 7.43 0 8.87 0 10.35s.37 2.92 1.01 4.2l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.79 0 3.41.62 4.68 1.82l3.51-3.51C18.07 1.19 15.3 0 12 0 7.24 0 3.05 2.8 1.01 6.86l3.99 3.14c.98-2.96 3.74-5.25 7-5.25z"
              />
            </svg>
            Continuar com Conta Google Autorizada
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="mx-3 text-[11px] font-medium text-slate-400 uppercase">ou acesso direto</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setAuthTab('passphrase')}
              className={`py-1.5 rounded-md transition-colors ${
                authTab === 'passphrase' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Chave Mestre
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('staff')}
              className={`py-1.5 rounded-md transition-colors ${
                authTab === 'staff' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Funcionário (E-mail)
            </button>
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {authError}
            </div>
          )}

          {authTab === 'passphrase' ? (
            <form onSubmit={handlePassphraseSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {adminConfigured ? 'Senha de Gestão' : 'Criar Senha Inicial (mín. 8 caracteres)'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              {!adminConfigured && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Confirmar Senha
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg disabled:opacity-50"
              >
                {authLoading ? 'A verificar...' : adminConfigured ? 'Entrar na Consola' : 'Configurar & Entrar'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleStaffLoginSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  E-mail do Funcionário
                </label>
                <input
                  type="email"
                  required
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="funcionario@mapajuda.ao"
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Senha</label>
                <input
                  type="password"
                  required
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg disabled:opacity-50"
              >
                {authLoading ? 'A entrar...' : 'Entrar como Funcionário'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // Active breadcrumb labels
  let activeGroupLabel = 'Visão Geral';
  let activeItemLabel = 'Dashboard';
  for (const grp of SIDEBAR_GROUPS) {
    const found = grp.items.find((i) => i.id === section);
    if (found) {
      activeGroupLabel = grp.label;
      activeItemLabel = found.label;
      break;
    }
  }

  const activeUserLabel =
    currentUser?.name || firebaseUser?.displayName || firebaseUser?.email || 'Gestor MapaJuda';
  const activeRoleLabel =
    currentUser?.staffAccessLevel || (isFirebaseAdminOnly ? 'Firebase + Firestore' : 'Super Admin');

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation (Fixed on Desktop, Drawer on Mobile) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-slate-950 text-slate-200 border-r border-slate-800 flex flex-col shrink-0 transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">MapaJuda Gestão</div>
              <div className="text-[11px] text-slate-400 truncate">Consola Operacional</div>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {SIDEBAR_GROUPS.map((group) => {
            const visibleItems = group.items.filter((it) => allowedPermissions.includes(it.id));
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.label}>
                <div className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = section === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setSection(item.id);
                          setSidebarOpen(false);
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                          isActive
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Sidebar Profile Footer */}
        <div className="p-3 border-t border-slate-800 space-y-2">
          <div className="px-2.5 py-2 rounded-lg bg-slate-900/90">
            <div className="text-xs font-semibold text-white truncate">{activeUserLabel}</div>
            <div className="text-[11px] text-slate-400 font-mono truncate">{activeRoleLabel}</div>
          </div>
          <button
            onClick={handleSignOutAll}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Terminar Sessão
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar with Breadcrumbs */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <span className="hidden sm:inline font-medium text-slate-400">MapaJuda</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="hidden md:inline font-medium text-slate-500 truncate">{activeGroupLabel}</span>
              <span className="hidden md:inline text-slate-300">/</span>
              <span className="text-sm font-bold text-slate-900 truncate">{activeItemLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => void loadOverview()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
            <button
              onClick={onBackToSite}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar ao Site
            </button>
          </div>
        </header>

        {/* Inline Feedback Toast */}
        {notice && (
          <div className="px-4 lg:px-6 pt-4">
            <div
              className={`px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between border ${
                notice.type === 'err'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-blue-50 text-blue-800 border-blue-200'
              }`}
            >
              <span>{notice.text}</span>
              <button onClick={() => setNotice(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {!overview ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
              <Activity className="w-6 h-6 text-blue-600 animate-pulse mx-auto" />
              <p className="text-sm font-medium text-slate-600">
                A carregar dados da base de dados...
              </p>
            </div>
          ) : (
            <>
              {section === 'dashboard' && (
                <AdminDashboardOverview
                  overview={overview}
                  broadcasts={overview.broadcasts}
                  staffMembers={overview.staffMembers}
                  analytics={overview.analytics}
                  auditLogs={overview.auditLogs}
                  onNavigate={(next) => {
                    if (allowedPermissions.includes(next)) setSection(next);
                  }}
                />
              )}

              {section === 'requests' && (
                <AdminRequestsCrud
                  requests={overview.helpRequests}
                  busy={busy}
                  onCreate={async (payload) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminCreateRequest(payload, authToken);
                      } else if (isFirebaseAdminOnly && firebaseUser) {
                        const created = await createHelpRequestInFirestore(
                          { ...payload, isAnonymous: false },
                          firebaseUser.uid
                        );
                        await recordFirestoreAudit(
                          'ADMIN_CREATE_REQUEST',
                          'help_request',
                          created.id,
                          `Registo "${created.safeDisplayName}" criado.`
                        );
                      }
                    }, 'Novo pedido/alerta guardado na base de dados.')
                  }
                  onUpdate={async (id, patch) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminUpdateRequest(id, patch, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminUpdateHelpRequestInFirestore(id, patch);
                        await recordFirestoreAudit(
                          'ADMIN_EDIT_REQUEST',
                          'help_request',
                          id,
                          `Registo ${id} atualizado.`
                        );
                      }
                    }, 'Registo atualizado com sucesso.')
                  }
                  onDelete={async (id) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminDeleteRequest(id, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminDeleteFirestoreDoc('help_requests', id);
                        await recordFirestoreAudit(
                          'ADMIN_DELETE_REQUEST',
                          'help_request',
                          id,
                          `Registo ${id} eliminado.`
                        );
                      }
                    }, 'Registo eliminado permanentemente.')
                  }
                />
              )}

              {section === 'accounts' && (
                <AdminAccountsModeration
                  accounts={overview.accounts}
                  busy={busy}
                  onCreate={async (payload) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminCreateAccount(payload, authToken);
                      } else if (isFirebaseAdminOnly) {
                        const acc = await adminCreateFirestoreUser(payload);
                        await recordFirestoreAudit(
                          'ADMIN_CREATE_ACCOUNT',
                          'account',
                          acc.id,
                          `Conta "${acc.organizationName || acc.name}" criada.`
                        );
                      }
                    }, 'Nova conta criada na base de dados.')
                  }
                  onUpdate={async (id, patch) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminUpdateAccount(id, patch, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminUpdateFirestoreUser(id, patch);
                        await recordFirestoreAudit(
                          patch.moderationStatus === 'banned'
                            ? 'ADMIN_BAN_ACCOUNT'
                            : patch.moderationStatus === 'blocked'
                            ? 'ADMIN_BLOCK_ACCOUNT'
                            : patch.moderationStatus === 'suspended'
                            ? 'ADMIN_SUSPEND_ACCOUNT'
                            : 'ADMIN_UPDATE_ACCOUNT',
                          'account',
                          id,
                          `Estado da conta ${id} atualizado (${patch.moderationStatus || 'verificada'}).`
                        );
                      }
                    }, 'Conta atualizada com sucesso.')
                  }
                  onDelete={async (id) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminDeleteAccount(id, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminDeleteFirestoreDoc('users', id);
                        await recordFirestoreAudit(
                          'ADMIN_DELETE_ACCOUNT',
                          'account',
                          id,
                          `Conta ${id} eliminada.`
                        );
                      }
                    }, 'Conta eliminada da base de dados.')
                  }
                />
              )}

              {section === 'campaigns' && (
                <AdminCampaignsPointsCrud
                  campaigns={overview.campaigns}
                  groups={overview.helpGroups}
                  points={overview.distributionPoints}
                  busy={busy}
                  onCreateCampaign={async (payload) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminCreateCampaign(payload, authToken);
                      } else if (isFirebaseAdminOnly && firebaseUser) {
                        const created = await createCampaignInFirestore(
                          {
                            category: (payload.category || 'alimentacao') as SocialCategory,
                            title: payload.title || 'Campanha Solidária',
                            description: payload.description || 'Campanha oficial.',
                            organizationName: payload.organizationName || 'Rede MapaJuda',
                            financialGoal: payload.financialGoal || 500000,
                            foodGoalUnits: payload.foodGoalUnits || 100,
                            foodUnitLabel: payload.foodUnitLabel || 'cestas',
                            province: payload.province || 'Luanda',
                            municipality: payload.municipality || 'Luanda',
                            expectedBeneficiaries: payload.expectedBeneficiaries || 100,
                          },
                          firebaseUser.uid
                        );
                        await recordFirestoreAudit(
                          'ADMIN_CREATE_CAMPAIGN',
                          'campaign',
                          created.id,
                          `Campanha "${created.title}" criada.`
                        );
                      }
                    }, 'Campanha criada com sucesso.')
                  }
                  onUpdateCampaign={async (id, patch) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminUpdateCampaign(id, patch, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminUpdateCampaignStatusInFirestore(id, patch);
                        await recordFirestoreAudit(
                          'ADMIN_EDIT_CAMPAIGN',
                          'campaign',
                          id,
                          `Campanha ${id} atualizada.`
                        );
                      }
                    }, 'Campanha atualizada.')
                  }
                  onDeleteCampaign={async (id) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminDeleteCampaign(id, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminDeleteFirestoreDoc('campaigns', id);
                        await recordFirestoreAudit(
                          'ADMIN_DELETE_CAMPAIGN',
                          'campaign',
                          id,
                          `Campanha ${id} eliminada.`
                        );
                      }
                    }, 'Campanha eliminada.')
                  }
                  onCreateGroup={async (payload) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminCreateGroup(payload, authToken);
                      } else if (isFirebaseAdminOnly && firebaseUser) {
                        const created = await createHelpGroupInFirestore(
                          {
                            category: (payload.category || 'alimentacao') as SocialCategory,
                            name: payload.name || 'Grupo Solidário',
                            description: payload.description || 'Grupo comunitário.',
                            organizerName: payload.organizerName || 'Gestão MapaJuda',
                            organizerRole: 'admin',
                            province: payload.province || 'Luanda',
                            municipality: payload.municipality || 'Luanda',
                            meetingPoint: payload.meetingPoint || 'Centro Comunitário',
                            itemsCollecting: payload.itemsCollecting || ['Alimentos'],
                          },
                          firebaseUser.uid
                        );
                        await recordFirestoreAudit(
                          'ADMIN_CREATE_GROUP',
                          'help_group',
                          created.id,
                          `Grupo "${created.name}" criado.`
                        );
                      }
                    }, 'Grupo comunitário criado.')
                  }
                  onUpdateGroup={async (id, patch) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminUpdateGroup(id, patch, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminUpdateHelpGroupInFirestore(id, patch);
                      }
                    }, 'Grupo atualizado.')
                  }
                  onDeleteGroup={async (id) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminDeleteGroup(id, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminDeleteFirestoreDoc('help_groups', id);
                      }
                    }, 'Grupo eliminado.')
                  }
                  onCreatePoint={async (payload) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminCreateSupportPoint(payload, authToken);
                      } else if (isFirebaseAdminOnly && firebaseUser) {
                        const created = await createDistributionPointInFirestore(
                          payload,
                          firebaseUser.uid
                        );
                        await recordFirestoreAudit(
                          'ADMIN_CREATE_POINT',
                          'distribution_point',
                          created.id,
                          `Ponto "${created.name}" criado.`
                        );
                      }
                    }, 'Ponto de apoio criado.')
                  }
                  onUpdatePoint={async (id, patch) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminUpdateSupportPoint(id, patch, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminUpdateDistributionPointInFirestore(id, patch);
                      }
                    }, 'Ponto de apoio atualizado.')
                  }
                  onDeletePoint={async (id) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminDeleteSupportPoint(id, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminDeleteFirestoreDoc('distribution_points', id);
                      }
                    }, 'Ponto de apoio eliminado.')
                  }
                />
              )}

              {section === 'broadcasts' && (
                <AdminBroadcastsManager
                  broadcasts={overview.broadcasts}
                  busy={busy}
                  onCreate={async (payload) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminCreateBroadcast(payload, authToken);
                      } else if (isFirebaseAdminOnly) {
                        const bc = await adminCreateBroadcastInFirestore({
                          ...payload,
                          createdBy: activeUserLabel,
                        });
                        await recordFirestoreAudit(
                          'ADMIN_CREATE_BROADCAST',
                          'broadcast',
                          bc.id,
                          `Comunicação (${bc.type}) "${bc.title}" publicada.`
                        );
                      }
                    }, 'Comunicação publicada com sucesso.')
                  }
                  onUpdate={async (id, patch) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminUpdateBroadcast(id, patch, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminUpdateBroadcastInFirestore(id, patch);
                        await recordFirestoreAudit(
                          'ADMIN_UPDATE_BROADCAST',
                          'broadcast',
                          id,
                          `Comunicação ${id} atualizada.`
                        );
                      }
                    }, 'Comunicação atualizada.')
                  }
                  onDelete={async (id) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminDeleteBroadcast(id, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminDeleteFirestoreDoc('admin_broadcasts', id);
                        await recordFirestoreAudit(
                          'ADMIN_DELETE_BROADCAST',
                          'broadcast',
                          id,
                          `Comunicação ${id} eliminada.`
                        );
                      }
                    }, 'Comunicação eliminada.')
                  }
                />
              )}

              {section === 'cms' && (
                <AdminPageTextsCms
                  siteConfig={overview.siteConfig}
                  busy={busy}
                  onSavePageTexts={async (pageTexts: PageTextsConfig) =>
                    runAction(async () => {
                      const nextConfig: SiteConfig = {
                        ...overview.siteConfig,
                        pageTexts,
                      };
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminUpdateSettings({ pageTexts }, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminSaveSiteSettingsInFirestore(nextConfig);
                        await recordFirestoreAudit(
                          'ADMIN_UPDATE_PAGE_TEXTS',
                          'site_config',
                          'main',
                          'Textos das páginas (CMS) atualizados.'
                        );
                      }
                    }, 'Textos das páginas guardados e publicados no site.')
                  }
                />
              )}

              {section === 'staff' && (
                <AdminStaffRbacManager
                  staffMembers={overview.staffMembers}
                  busy={busy}
                  onCreate={async (payload) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminCreateStaff(payload, authToken);
                      } else if (isFirebaseAdminOnly) {
                        const created = await adminCreateStaffInFirestore({
                          ...payload,
                          addedBy: activeUserLabel,
                        });
                        await recordFirestoreAudit(
                          'ADMIN_CREATE_STAFF',
                          'staff',
                          created.id,
                          `Funcionário "${created.name}" (${created.accessLevel}) adicionado.`
                        );
                      }
                    }, 'Funcionário adicionado com permissões configuradas.')
                  }
                  onUpdate={async (id, patch) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminUpdateStaff(id, patch, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminUpdateStaffInFirestore(id, patch);
                        await recordFirestoreAudit(
                          'ADMIN_UPDATE_STAFF',
                          'staff',
                          id,
                          `Permissões do funcionário ${id} atualizadas.`
                        );
                      }
                    }, 'Permissões do funcionário atualizadas.')
                  }
                  onDelete={async (id) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminDeleteStaff(id, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminDeleteFirestoreDoc('staff_members', id);
                        await recordFirestoreAudit(
                          'ADMIN_DELETE_STAFF',
                          'staff',
                          id,
                          `Funcionário ${id} removido.`
                        );
                      }
                    }, 'Funcionário removido da equipa.')
                  }
                />
              )}

              {section === 'analytics' && (
                <AdminAnalyticsView analytics={overview.analytics} />
              )}

              {section === 'logs' && <AdminLogsView auditLogs={overview.auditLogs} />}

              {section === 'settings' && (
                <AdminSettingsAndLegal
                  siteConfig={overview.siteConfig}
                  busy={busy}
                  onSaveConfig={async (nextCfg) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminUpdateSettings(nextCfg, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminSaveSiteSettingsInFirestore(nextCfg);
                        await recordFirestoreAudit(
                          'ADMIN_UPDATE_SETTINGS',
                          'site_config',
                          'main',
                          'Definições globais, apoio ao servidor e textos legais atualizados.'
                        );
                      }
                    }, 'Definições e textos legais guardados com sucesso.')
                  }
                  onAddTransparencyReport={async (report) =>
                    runAction(async () => {
                      if (isBackendAdmin && authToken) {
                        await mapaJudaApi.adminAddTransparencyReport(report, authToken);
                      } else if (isFirebaseAdminOnly) {
                        await adminAddTransparencyReportInFirestore(report);
                        await recordFirestoreAudit(
                          'ADMIN_ADD_TRANSPARENCY',
                          'transparency_report',
                          report.monthLabel,
                          `Relatório de transparência "${report.monthLabel}" publicado.`
                        );
                      }
                    }, 'Relatório mensal de transparência publicado.')
                  }
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
