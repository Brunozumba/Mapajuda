import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ShieldCheck,
  Lock,
  LogOut,
  Trash2,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  Users,
  MapPin,
  Heart,
  Settings,
  AlertTriangle,
  ArrowLeft,
  Save,
  UserCheck,
  Ban,
  Search,
  Edit3,
  X,
  Flag,
  FileText,
  History,
  Plus,
} from 'lucide-react';
import type {
  AccountApprovalStatus,
  AccountRole,
  AccountUser,
  HelpRequest,
  RequestStatus,
  SiteConfig,
  SocialCategory,
} from '../types';
import { mapaJudaApi, type AdminOverviewPayload } from '../services/api';
import { getCategoryMeta, SOCIAL_CATEGORIES } from '../services/categories';
import { formatCurrency, REGIONS_ANGOLA } from '../services/territory';

interface AdminPanelViewProps {
  authToken: string | null;
  currentUser: AccountUser | null;
  onAdminAuthenticated: (token: string, user: AccountUser) => void;
  onLogout: () => void;
  onBackToSite: () => void;
  onDataChanged: () => void;
}

type AdminSection = 'requests' | 'accounts' | 'campaigns' | 'support' | 'settings' | 'audit';

const ROLE_LABELS: Record<AccountRole, string> = {
  cidadao: 'Cidadão / Voluntário',
  ong: 'ONG / Associação',
  empresa: 'Empresa',
  governo: 'Governo / Administração',
  admin: 'Super Admin',
};

const APPROVAL_LABELS: Record<AccountApprovalStatus, string> = {
  pending_approval: 'Pendente de Aprovação',
  approved: 'Entidade Verificada ✓',
  rejected: 'Rejeitada',
};

function getPinBadge(req: HelpRequest): { label: string; colorClass: string } {
  if (req.status === 'fulfilled') return { label: 'Azul Claro · Resolvido', colorClass: 'bg-sky-100 text-sky-800' };
  if (req.category === 'seguranca') return { label: 'Vermelho · Segurança', colorClass: 'bg-red-100 text-red-800' };
  if (req.category === 'agua' || req.category === 'energia') {
    return { label: 'Roxo · Água/Luz', colorClass: 'bg-violet-100 text-violet-800' };
  }
  if (req.status === 'in_progress' || req.status === 'matched') {
    return { label: 'Laranja · Em Curso', colorClass: 'bg-orange-100 text-orange-800' };
  }
  return { label: 'Amarelo · Pedido Social', colorClass: 'bg-yellow-100 text-yellow-900' };
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  authToken,
  currentUser,
  onAdminAuthenticated,
  onLogout,
  onBackToSite,
  onDataChanged,
}) => {
  const [adminConfigured, setAdminConfigured] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [section, setSection] = useState<AdminSection>('requests');
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [settingsForm, setSettingsForm] = useState<SiteConfig | null>(null);

  // Moderation Filters & Inline Edit
  const [reqSearch, setReqSearch] = useState('');
  const [reqProvince, setReqProvince] = useState('all');
  const [reqStatusFilter, setReqStatusFilter] = useState<string>('all');
  const [reqSpamOnly, setReqSpamOnly] = useState(false);
  const [editingRequest, setEditingRequest] = useState<HelpRequest | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editCategory, setEditCategory] = useState<SocialCategory>('alimentacao');
  const [editStatus, setEditStatus] = useState<RequestStatus>('approved');

  // New Transparency Report Form
  const [repPeriod, setRepPeriod] = useState('');
  const [repReceived, setRepReceived] = useState('150000');
  const [repSpent, setRepSpent] = useState('120000');
  const [repSummary, setRepSummary] = useState('');

  const isAdminSession = Boolean(authToken && currentUser?.role === 'admin');

  const notify = (msg: string) => {
    setStatusFeedback(msg);
    window.setTimeout(() => {
      setStatusFeedback((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  useEffect(() => {
    mapaJudaApi
      .getAuthStatus(authToken)
      .then((st) => setAdminConfigured(st.adminConfigured))
      .catch(() => setAdminConfigured(true));
  }, [authToken]);

  const loadOverview = useCallback(async () => {
    if (!authToken || currentUser?.role !== 'admin') return;
    setLoadingOverview(true);
    try {
      const data = await mapaJudaApi.getAdminOverview(authToken);
      setOverview(data);
      setSettingsForm(data.siteConfig);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setLoadingOverview(false);
    }
  }, [authToken, currentUser]);

  useEffect(() => {
    if (isAdminSession) {
      loadOverview();
    }
  }, [isAdminSession, loadOverview]);

  const filteredRequests = useMemo(() => {
    if (!overview) return [];
    const q = reqSearch.trim().toLowerCase();
    return overview.helpRequests.filter((r) => {
      if (reqProvince !== 'all' && r.province !== reqProvince) return false;
      if (reqStatusFilter !== 'all' && r.status !== reqStatusFilter) return false;
      if (reqSpamOnly && !(r.spamReportsCount && r.spamReportsCount > 0)) return false;
      if (!q) return true;
      return (
        r.safeDisplayName.toLowerCase().includes(q) ||
        (r.notes || '').toLowerCase().includes(q) ||
        r.municipality.toLowerCase().includes(q) ||
        r.province.toLowerCase().includes(q) ||
        r.neighborhood.toLowerCase().includes(q)
      );
    });
  }, [overview, reqSearch, reqProvince, reqStatusFilter, reqSpamOnly]);

  const pendingAccountsCount = useMemo(
    () =>
      (overview?.accounts || []).filter((a) => a.approvalStatus === 'pending_approval' && !a.verified)
        .length,
    [overview]
  );

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (!adminConfigured) {
        if (password.length < 8) {
          throw new Error('Defina uma senha com pelo menos 8 caracteres.');
        }
        if (password !== confirmPassword) {
          throw new Error('As duas senhas não coincidem.');
        }
        const res = await mapaJudaApi.bootstrapAdmin(password);
        onAdminAuthenticated(res.token, res.user);
        setAdminConfigured(true);
      } else {
        const res = await mapaJudaApi.loginAdmin(password);
        onAdminAuthenticated(res.token, res.user);
      }
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setAuthError((err as Error).message || 'Não foi possível aceder ao painel.');
    } finally {
      setAuthBusy(false);
    }
  };

  const openEditRequestModal = (req: HelpRequest) => {
    setEditingRequest(req);
    setEditTitle(req.safeDisplayName);
    setEditNotes(req.notes || '');
    setEditCategory(req.category);
    setEditStatus(req.status);
  };

  const handleSaveEditedRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !editingRequest) return;
    try {
      await mapaJudaApi.adminUpdateRequest(
        editingRequest.id,
        {
          safeDisplayName: editTitle.trim(),
          notes: editNotes.trim(),
          status: editStatus,
        },
        authToken
      );
      setEditingRequest(null);
      notify('Registo atualizado com sucesso.');
      await loadOverview();
      onDataChanged();
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const handleQuickRequestPatch = async (
    id: string,
    patch: { status?: RequestStatus; spamReportsCount?: number }
  ) => {
    if (!authToken) return;
    try {
      await mapaJudaApi.adminUpdateRequest(id, patch, authToken);
      notify('Estado de moderação atualizado.');
      await loadOverview();
      onDataChanged();
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const handleDeleteRequest = async (id: string) => {
    if (!authToken) return;
    await mapaJudaApi.adminDeleteRequest(id, authToken);
    notify('Pino / denúncia eliminado permanentemente.');
    await loadOverview();
    onDataChanged();
  };

  const handleAccountPatch = async (
    id: string,
    patch: {
      verified?: boolean;
      suspended?: boolean;
      role?: Exclude<AccountRole, 'admin'>;
      approvalStatus?: AccountApprovalStatus;
    }
  ) => {
    if (!authToken) return;
    await mapaJudaApi.adminUpdateAccount(id, patch, authToken);
    notify('Conta institucional atualizada (selo e mapa sincronizados).');
    await loadOverview();
    onDataChanged();
  };

  const handleDeleteAccount = async (id: string) => {
    if (!authToken) return;
    await mapaJudaApi.adminDeleteAccount(id, authToken);
    notify('Conta removida.');
    await loadOverview();
    onDataChanged();
  };

  const handleCampaignStatus = async (id: string, status: 'active' | 'paused' | 'completed') => {
    if (!authToken) return;
    await mapaJudaApi.adminUpdateCampaign(id, status, authToken);
    notify('Estado da campanha atualizado.');
    await loadOverview();
    onDataChanged();
  };

  const handleDeleteCampaign = async (id: string) => {
    if (!authToken) return;
    await mapaJudaApi.adminDeleteCampaign(id, authToken);
    notify('Campanha removida.');
    await loadOverview();
    onDataChanged();
  };

  const handleDeleteGroup = async (id: string) => {
    if (!authToken) return;
    await mapaJudaApi.adminDeleteGroup(id, authToken);
    notify('Grupo removido.');
    await loadOverview();
    onDataChanged();
  };

  const handleDeletePoint = async (id: string) => {
    if (!authToken) return;
    await mapaJudaApi.adminDeleteSupportPoint(id, authToken);
    notify('Ponto de apoio removido.');
    await loadOverview();
    onDataChanged();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !settingsForm) return;
    await mapaJudaApi.adminUpdateSettings(settingsForm, authToken);
    notify('Configurações, regras e textos legais guardados.');
    await loadOverview();
    onDataChanged();
  };

  const handlePublishTransparencyReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !repPeriod.trim() || !repSummary.trim()) return;
    try {
      await mapaJudaApi.adminAddTransparencyReport(
        {
          monthLabel: repPeriod.trim(),
          donationsReceivedAoa: Number(repReceived) || 0,
          serverCostsAoa: Number(repSpent) || 0,
          summary: repSummary.trim(),
        },
        authToken
      );
      setRepPeriod('');
      setRepSummary('');
      notify('Relatório de transparência financeira publicado.');
      await loadOverview();
      onDataChanged();
    } catch (err) {
      notify((err as Error).message);
    }
  };

  if (!isAdminSession) {
    return (
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-950 text-white flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-950">Super Admin — MapaJuda</h1>
              <p className="text-xs text-slate-500">
                {adminConfigured === false
                  ? 'Configuração inicial de segurança'
                  : 'Acesso restrito ao controlo total da plataforma'}
              </p>
            </div>
          </div>

          {adminConfigured === false ? (
            <p className="text-sm text-slate-600 leading-relaxed">
              Esta é a primeira abertura do Painel Super Admin. Defina uma senha forte (mínimo 8 caracteres) para controlar moderação, contas verificadas, doações de infraestrutura, textos legais e auditoria.
            </p>
          ) : (
            <p className="text-sm text-slate-600 leading-relaxed">
              Introduza a senha de Super Administrador para gerir todo o sistema MapaJuda Angola.
            </p>
          )}

          {authError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {authError}
            </div>
          )}

          <form onSubmit={handleAdminAuthSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {adminConfigured === false ? 'Criar senha de Super Admin' : 'Senha de Super Admin'}
              </label>
              <input
                type="password"
                required
                minLength={adminConfigured === false ? 8 : 4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            {adminConfigured === false && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Confirmar senha
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy || adminConfigured === null}
              className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-slate-950 hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {authBusy
                ? 'A verificar...'
                : adminConfigured === false
                ? 'Guardar Senha e Entrar'
                : 'Entrar no Painel Super Admin'}
            </button>
          </form>

          <button
            type="button"
            onClick={onBackToSite}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-950 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar ao mapa público</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-700" />
            <h1 className="text-2xl font-bold text-slate-950">Painel de Super Admin — MapaJuda</h1>
          </div>
          <p className="text-sm text-slate-600">
            Controlo total de moderação de pinos, aprovação de entidades verificadas, campanhas, apoio à infraestrutura, textos legais (Lei 22/11) e auditoria.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Ver Site</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-950 text-white hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Terminar Sessão</span>
          </button>
        </div>
      </div>

      {statusFeedback && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0" />
          <span>{statusFeedback}</span>
        </div>
      )}

      {/* KPIs */}
      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-slate-500">Pinos & Denúncias</div>
            <div className="text-2xl font-bold text-slate-950 tabular-nums mt-1">
              {overview.helpRequests.length}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-slate-500">Entidades Pendentes</div>
            <div className="text-2xl font-bold text-amber-700 tabular-nums mt-1">
              {pendingAccountsCount}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-slate-500">Total de Contas</div>
            <div className="text-2xl font-bold text-slate-950 tabular-nums mt-1">
              {overview.accounts.length}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-slate-500">Campanhas & Pontos</div>
            <div className="text-2xl font-bold text-slate-950 tabular-nums mt-1">
              {overview.campaigns.length + overview.distributionPoints.length}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-slate-500">Logs de Auditoria</div>
            <div className="text-2xl font-bold text-slate-950 tabular-nums mt-1">
              {overview.auditLogs.length}
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {[
          { id: 'requests' as AdminSection, label: 'Moderação do Mapa', icon: AlertTriangle },
          {
            id: 'accounts' as AdminSection,
            label: `Organizações & Contas${pendingAccountsCount > 0 ? ` (${pendingAccountsCount})` : ''}`,
            icon: Users,
          },
          { id: 'campaigns' as AdminSection, label: 'Campanhas, Grupos & Pontos', icon: MapPin },
          { id: 'support' as AdminSection, label: 'Apoiar Site & Transparência', icon: Heart },
          { id: 'settings' as AdminSection, label: 'Regras, Flags & Textos Legais', icon: Settings },
          { id: 'audit' as AdminSection, label: 'Auditoria & Logs', icon: History },
        ].map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-950 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {loadingOverview || !overview ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          A carregar dados do painel administrativo...
        </div>
      ) : (
        <>
          {/* 1. MAP MODERATION TABLE */}
          {section === 'requests' && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={reqSearch}
                    onChange={(e) => setReqSearch(e.target.value)}
                    placeholder="Pesquisar título, bairro, município ou descrição..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                  />
                </div>
                <select
                  value={reqProvince}
                  onChange={(e) => setReqProvince(e.target.value)}
                  className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium"
                >
                  <option value="all">Todas as províncias</option>
                  {REGIONS_ANGOLA.map((r) => (
                    <option key={r.id} value={r.name}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <select
                  value={reqStatusFilter}
                  onChange={(e) => setReqStatusFilter(e.target.value)}
                  className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium"
                >
                  <option value="all">Todos os estados</option>
                  <option value="approved">Aprovado (Ativo)</option>
                  <option value="in_progress">Em Atendimento</option>
                  <option value="fulfilled">Resolvido (Azul Claro)</option>
                  <option value="pending_review">Em Revisão</option>
                  <option value="rejected">Oculto / Rejeitado</option>
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer px-2">
                  <input
                    type="checkbox"
                    checked={reqSpamOnly}
                    onChange={(e) => setReqSpamOnly(e.target.checked)}
                    className="rounded border-slate-300 text-red-600"
                  />
                  <Flag className="w-3.5 h-3.5 text-red-600" />
                  <span>Só com denúncia de spam</span>
                </label>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Pino / Ocorrência</th>
                        <th className="px-4 py-3 font-semibold">Cor & Local</th>
                        <th className="px-4 py-3 font-semibold">Estado</th>
                        <th className="px-4 py-3 font-semibold text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRequests.map((req) => {
                        const meta = getCategoryMeta(req.category);
                        const pin = getPinBadge(req);
                        return (
                          <tr key={req.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-900">
                                  {req.safeDisplayName}
                                </span>
                                {req.trackingCode && (
                                  <span className="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                                    {req.trackingCode}
                                  </span>
                                )}
                                {req.spamReportsCount && req.spamReportsCount > 0 ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-red-100 text-red-800 px-1.5 py-0.5 rounded">
                                    <Flag className="w-3 h-3" /> {req.spamReportsCount} spam
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-slate-500 line-clamp-1 max-w-md mt-0.5">
                                {req.notes}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded ${pin.colorClass}`}
                              >
                                {pin.label}
                              </span>
                              <div className="text-slate-600 mt-1">
                                {meta.shortLabel} · {req.municipality}, {req.province}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <select
                                value={req.status}
                                onChange={(e) =>
                                  handleQuickRequestPatch(req.id, {
                                    status: e.target.value as RequestStatus,
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-medium"
                              >
                                <option value="approved">Aprovado (No Mapa)</option>
                                <option value="pending_review">Em Revisão</option>
                                <option value="in_progress">Em Atendimento (Laranja)</option>
                                <option value="matched">Encaminhado</option>
                                <option value="fulfilled">Concluído (Azul Claro)</option>
                                <option value="rejected">Oculto / Rejeitado</option>
                              </select>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditRequestModal(req)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Editar</span>
                                </button>
                                {req.spamReportsCount && req.spamReportsCount > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleQuickRequestPatch(req.id, { spamReportsCount: 0 })
                                    }
                                    className="px-2 py-1.5 rounded-lg bg-blue-50 text-blue-800 hover:bg-blue-100 font-semibold cursor-pointer"
                                  >
                                    Limpar Spam
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRequest(req.id)}
                                  className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                                  title="Eliminar definitivamente"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredRequests.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                            Nenhum pino encontrado com estes filtros.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 2. ACCOUNTS & ORGANIZATIONS VERIFICATION */}
          {section === 'accounts' && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Entidade / Representante</th>
                      <th className="px-4 py-3 font-semibold">Perfil & Equipa</th>
                      <th className="px-4 py-3 font-semibold">Local & Ponto Azul</th>
                      <th className="px-4 py-3 font-semibold">Estado</th>
                      <th className="px-4 py-3 font-semibold text-right">Gestão</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overview.accounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">
                            {acc.organizationName || acc.name}
                          </div>
                          <div className="text-slate-500">
                            {acc.name} · {acc.email} · {acc.phone}
                          </div>
                          {acc.registrationCode && (
                            <div className="text-[11px] text-slate-500">
                              NIF/Registo: {acc.registrationCode}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 space-y-1">
                          <select
                            value={acc.role}
                            onChange={(e) =>
                              handleAccountPatch(acc.id, {
                                role: e.target.value as Exclude<AccountRole, 'admin'>,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-medium"
                          >
                            <option value="cidadao">{ROLE_LABELS.cidadao}</option>
                            <option value="ong">{ROLE_LABELS.ong}</option>
                            <option value="empresa">{ROLE_LABELS.empresa}</option>
                            <option value="governo">{ROLE_LABELS.governo}</option>
                          </select>
                          {acc.teamMembers && acc.teamMembers.length > 0 && (
                            <div className="text-[11px] text-slate-500">
                              Equipa: {acc.teamMembers.map((m) => m.name).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          <div>
                            {acc.municipality}, {acc.province}
                          </div>
                          {acc.hasPhysicalPoint && (
                            <div className="text-[11px] text-blue-700 font-medium">
                              Ponto físico: {acc.physicalAddress || 'Ativo'}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-semibold ${
                              acc.suspended
                                ? 'text-red-700'
                                : acc.verified
                                ? 'text-blue-700'
                                : acc.approvalStatus === 'rejected'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                            }`}
                          >
                            {acc.suspended
                              ? 'Suspensa'
                              : APPROVAL_LABELS[
                                  acc.approvalStatus || (acc.verified ? 'approved' : 'pending_approval')
                                ]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                            {!acc.verified ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleAccountPatch(acc.id, {
                                    verified: true,
                                    approvalStatus: 'approved',
                                    suspended: false,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Aprovar & Verificar ✓</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  handleAccountPatch(acc.id, {
                                    verified: false,
                                    approvalStatus: 'pending_approval',
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                              >
                                <span>Retirar Selo</span>
                              </button>
                            )}
                            {acc.approvalStatus === 'pending_approval' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleAccountPatch(acc.id, {
                                    verified: false,
                                    approvalStatus: 'rejected',
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-semibold cursor-pointer"
                              >
                                Rejeitar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleAccountPatch(acc.id, { suspended: !acc.suspended })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5 text-amber-700" />
                              <span>{acc.suspended ? 'Reativar' : 'Suspender'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAccount(acc.id)}
                              className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                              aria-label="Eliminar conta"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. CAMPAIGNS, GROUPS & SUPPORT POINTS */}
          {section === 'campaigns' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <h2 className="text-base font-bold text-slate-950">
                    Campanhas Sociais ({overview.campaigns.length})
                  </h2>
                  <div className="divide-y divide-slate-100">
                    {overview.campaigns.map((camp) => (
                      <div key={camp.id} className="py-3 flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-slate-900">{camp.title}</div>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {camp.organizationName} · {camp.province} ·{' '}
                            {formatCurrency(camp.financialRaised, 'AOA')} /{' '}
                            {formatCurrency(camp.financialGoal, 'AOA')}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleCampaignStatus(
                                camp.id,
                                camp.status === 'active' ? 'paused' : 'active'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
                          >
                            {camp.status === 'active' ? (
                              <>
                                <PauseCircle className="w-3.5 h-3.5" />
                                <span>Pausar</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle className="w-3.5 h-3.5 text-blue-700" />
                                <span>Ativar</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCampaign(camp.id)}
                            className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                            aria-label="Eliminar campanha"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <h2 className="text-base font-bold text-slate-950">
                    Grupos de Ajuda e Recolha ({overview.helpGroups.length})
                  </h2>
                  <div className="divide-y divide-slate-100">
                    {overview.helpGroups.map((grp) => (
                      <div key={grp.id} className="py-3 flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-slate-900">{grp.name}</div>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {grp.organizerName} · {grp.municipality}, {grp.province} ·{' '}
                            {grp.membersCount} membros
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteGroup(grp.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remover</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="text-base font-bold text-slate-950">
                  Pontos Fixos de Apoio & Entidades Verificadas ({overview.distributionPoints.length})
                </h2>
                <div className="divide-y divide-slate-100">
                  {overview.distributionPoints.map((pt) => (
                    <div
                      key={pt.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {pt.name}{' '}
                          {pt.verifiedEntity && (
                            <span className="text-xs font-semibold text-blue-700">
                              (Azul · Verificada ✓)
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {pt.organizationName} · {pt.municipality}, {pt.province} · {pt.daysOfWeek}{' '}
                          ({pt.operatingHours})
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeletePoint(pt.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer self-start sm:self-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remover</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 4. PLATFORM SUPPORT DONATION & FINANCIAL TRANSPARENCY */}
          {section === 'support' && settingsForm && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleSaveSettings}
                className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
              >
                <h2 className="text-base font-bold text-slate-950">
                  Configurar "Apoiar a Plataforma / Manter o Site no Ar"
                </h2>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Título do modal de apoio
                  </label>
                  <input
                    type="text"
                    value={settingsForm.platformSupport.headline}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        platformSupport: {
                          ...settingsForm.platformSupport,
                          headline: e.target.value,
                        },
                      })
                    }
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Texto transparente de explicação dos custos
                  </label>
                  <textarea
                    rows={3}
                    value={settingsForm.platformSupport.explanation}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        platformSupport: {
                          ...settingsForm.platformSupport,
                          explanation: e.target.value,
                        },
                      })
                    }
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      IBAN (Angola — AOA)
                    </label>
                    <input
                      type="text"
                      value={settingsForm.platformSupport.ibanAngola}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          platformSupport: {
                            ...settingsForm.platformSupport,
                            ibanAngola: e.target.value,
                          },
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Banco / Titular
                    </label>
                    <input
                      type="text"
                      value={settingsForm.platformSupport.bankName}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          platformSupport: {
                            ...settingsForm.platformSupport,
                            bankName: e.target.value,
                          },
                        })
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Telefone Multicaixa Express
                    </label>
                    <input
                      type="text"
                      value={settingsForm.platformSupport.multicaixaPhone}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          platformSupport: {
                            ...settingsForm.platformSupport,
                            multicaixaPhone: e.target.value,
                          },
                        })
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Link Internacional (HTTPS)
                    </label>
                    <input
                      type="url"
                      value={settingsForm.platformSupport.internationalDonationUrl}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          platformSupport: {
                            ...settingsForm.platformSupport,
                            internationalDonationUrl: e.target.value,
                          },
                        })
                      }
                      placeholder="https://..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsForm.platformSupport.showServerGoalBar}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          platformSupport: {
                            ...settingsForm.platformSupport,
                            showServerGoalBar: e.target.checked,
                          },
                        })
                      }
                      className="rounded border-slate-300 text-blue-700"
                    />
                    <span>Exibir barra de meta mensal de custos de servidor no modal</span>
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Meta mensal (AOA)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={settingsForm.platformSupport.monthlyServerGoalAoa}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            platformSupport: {
                              ...settingsForm.platformSupport,
                              monthlyServerGoalAoa: Number(e.target.value) || 0,
                            },
                          })
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Arrecadado este mês (AOA)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={settingsForm.platformSupport.monthlyServerRaisedAoa}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            platformSupport: {
                              ...settingsForm.platformSupport,
                              monthlyServerRaisedAoa: Number(e.target.value) || 0,
                            },
                          })
                        }
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Dados de Apoio</span>
                </button>
              </form>

              {/* Publish Financial Transparency Report */}
              <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <h2 className="text-base font-bold text-slate-950 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-700" />
                  <span>Publicar Relatório de Transparência</span>
                </h2>

                <form onSubmit={handlePublishTransparencyReport} className="space-y-3">
                  <input
                    type="text"
                    required
                    value={repPeriod}
                    onChange={(e) => setRepPeriod(e.target.value)}
                    placeholder="Período (ex: Abril 2025)"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Recebido (AOA)</label>
                      <input
                        type="number"
                        min={0}
                        value={repReceived}
                        onChange={(e) => setRepReceived(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Gasto (AOA)</label>
                      <input
                        type="number"
                        min={0}
                        value={repSpent}
                        onChange={(e) => setRepSpent(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50"
                      />
                    </div>
                  </div>
                  <textarea
                    required
                    rows={3}
                    value={repSummary}
                    onChange={(e) => setRepSummary(e.target.value)}
                    placeholder="Resumo dos custos pagos (servidor, domínio, API de mapas, backups)..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Publicar Relatório Público</span>
                  </button>
                </form>

                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="text-xs font-bold text-slate-800">
                    Relatórios Publicados ({settingsForm.platformSupport.transparencyReports.length})
                  </div>
                  {settingsForm.platformSupport.transparencyReports.map((r) => (
                    <div key={r.id} className="rounded-xl bg-slate-50 p-3 text-xs space-y-0.5">
                      <div className="font-bold text-slate-900">{r.monthLabel}</div>
                      <div className="text-slate-600">{r.summary}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        Recebido: {formatCurrency(r.donationsReceivedAoa, 'AOA')} · Custos:{' '}
                        {formatCurrency(r.serverCostsAoa, 'AOA')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 5. DYNAMIC FEATURE FLAGS, RATE LIMIT & LEGAL TEXTS (LEI 22/11) */}
          {section === 'settings' && settingsForm && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5"
            >
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <h2 className="text-base font-bold text-slate-950">
                    Regras Globais & Feature Flags
                  </h2>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Descrição institucional no rodapé
                    </label>
                    <input
                      type="text"
                      value={settingsForm.platformTagline}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, platformTagline: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Telefone de apoio
                      </label>
                      <input
                        type="text"
                        value={settingsForm.supportPhone}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, supportPhone: e.target.value })
                        }
                        className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        E-mail institucional / DPO
                      </label>
                      <input
                        type="email"
                        value={settingsForm.supportEmail}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, supportEmail: e.target.value })
                        }
                        className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Limite anti-spam por IP/hora (Rate Limit)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={settingsForm.maxReportsPerHour}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          maxReportsPerHour: Math.max(1, Number(e.target.value) || 25),
                        })
                      }
                      className="w-36 px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 tabular-nums"
                    />
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.autoApproveRequests}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            autoApproveRequests: e.target.checked,
                          })
                        }
                        className="rounded border-slate-300 text-blue-700"
                      />
                      <span>Publicar novos pedidos automaticamente no mapa (desmarcar exige revisão prévia)</span>
                    </label>

                    <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.enableSafetyAlerts}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            enableSafetyAlerts: e.target.checked,
                          })
                        }
                        className="rounded border-slate-300 text-blue-700"
                      />
                      <span>Ativar módulo de Alertas de Segurança Pública (CISP 111)</span>
                    </label>

                    <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.allowAnonymousSafetyReports}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            allowAnonymousSafetyReports: e.target.checked,
                          })
                        }
                        className="rounded border-slate-300 text-blue-700"
                      />
                      <span>Permitir denúncias 100% anónimas de segurança pública</span>
                    </label>
                  </div>
                </div>

                {/* Editable Legal Texts (Lei n.º 22/11 & Termos de Uso) */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-950">
                      Textos Legais (Lei n.º 22/11 & Termos)
                    </h2>
                    <input
                      type="text"
                      value={settingsForm.legalLastUpdated}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, legalLastUpdated: e.target.value })
                      }
                      placeholder="Data de atualização"
                      className="w-40 px-2.5 py-1 text-xs rounded-lg border border-slate-200 bg-slate-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Política de Privacidade e Anonimato (/privacidade)
                    </label>
                    <textarea
                      rows={6}
                      value={settingsForm.privacyPolicyText}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, privacyPolicyText: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Termos de Uso e Conduta Cívica (/termos-de-uso)
                    </label>
                    <textarea
                      rows={6}
                      value={settingsForm.termsOfUseText}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, termsOfUseText: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Regras e Textos Legais</span>
                </button>
              </div>
            </form>
          )}

          {/* 6. AUDIT LOGS */}
          {section === 'audit' && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Data / Hora</th>
                      <th className="px-4 py-3 font-semibold">Autor</th>
                      <th className="px-4 py-3 font-semibold">Ação</th>
                      <th className="px-4 py-3 font-semibold">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overview.auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/50">
                        <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap tabular-nums">
                          {new Date(log.timestamp).toLocaleString('pt-AO')}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          {log.userName}{' '}
                          {log.userRole && (
                            <span className="text-[10px] font-normal text-slate-500">
                              ({log.userRole})
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-blue-800">
                          {log.action}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{log.details}</td>
                      </tr>
                    ))}
                    {overview.auditLogs.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                          Ainda não existem registos de auditoria.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Inline Request Editor Modal */}
      {editingRequest && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-950">Editar Pino / Ocorrência</h3>
              <button
                type="button"
                onClick={() => setEditingRequest(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditedRequest} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Título público seguro
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Categoria
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as SocialCategory)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  >
                    {SOCIAL_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Estado</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as RequestStatus)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="approved">Aprovado</option>
                    <option value="pending_review">Em Revisão</option>
                    <option value="in_progress">Em Atendimento</option>
                    <option value="fulfilled">Resolvido (Azul Claro)</option>
                    <option value="rejected">Oculto / Rejeitado</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Descrição pública (remova qualquer dado pessoal sensível)
                </label>
                <textarea
                  rows={4}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRequest(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer"
                >
                  Guardar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
