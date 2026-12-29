import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Users,
  Plus,
  Trash2,
  Camera,
  Heart,
  LogOut,
  ArrowLeft,
  AlertTriangle,
  MapPin,
  Lock,
} from 'lucide-react';
import type { AccountUser, Campaign, HelpRequest } from '../types';
import { mapaJudaApi } from '../services/api';
import { getCategoryMeta } from '../services/categories';
import { REGIONS_ANGOLA } from '../services/territory';
import { stripExifAndCompressImage } from '../utils/imagePrivacy';
import { getPinColorSpec } from './InteractiveMap';
import { useFirebase } from '../context/FirebaseProvider';
import {
  addOrgTeamMemberInFirestore,
  orgBatchAssumeRequestsInFirestore,
  removeOrgTeamMemberInFirestore,
  updateHelpRequestStatusInFirestore,
} from '../services/firestoreService';

interface OrganizationPanelViewProps {
  authToken: string | null;
  currentUser: AccountUser | null;
  helpRequests: HelpRequest[];
  campaigns: Campaign[];
  onOpenAuthModal: () => void;
  onOpenCreateCampaign: () => void;
  onUserUpdated: (user: AccountUser) => void;
  onDataChanged: () => void;
  onLogout: () => void;
  onBackToSite: () => void;
}

type OrgTab = 'cases' | 'campaigns' | 'team';

export const OrganizationPanelView: React.FC<OrganizationPanelViewProps> = ({
  authToken,
  currentUser,
  helpRequests,
  campaigns,
  onOpenAuthModal,
  onOpenCreateCampaign,
  onUserUpdated,
  onDataChanged,
  onLogout,
  onBackToSite,
}) => {
  const [tab, setTab] = useState<OrgTab>('cases');
  const [provinceFilter, setProvinceFilter] = useState<string>(currentUser?.province || 'all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Resolution Modal State (Green completion + EXIF-stripped photo)
  const [resolvingReq, setResolvingReq] = useState<HelpRequest | null>(null);
  const [resolutionSummary, setResolutionSummary] = useState('');
  const [resolutionPhoto, setResolutionPhoto] = useState<string | undefined>(undefined);
  const [photoStatus, setPhotoStatus] = useState<string | null>(null);

  // Team Member Form State
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState('Coordenador de Campo');
  const { firebaseUser } = useFirebase();
  const isFirebaseSession = Boolean(
    firebaseUser && (!authToken || authToken === 'firebase')
  );

  const notify = (msg: string) => {
    setErrorMsg(null);
    setFeedback(msg);
    window.setTimeout(() => setFeedback((prev) => (prev === msg ? null : prev)), 4000);
  };

  const activeAlerts = useMemo(() => {
    return helpRequests.filter((r) => {
      if (r.status === 'rejected' || r.status === 'cancelled') return false;
      if (provinceFilter !== 'all' && r.province.toLowerCase() !== provinceFilter.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [helpRequests, provinceFilter]);

  const myCampaigns = useMemo(() => {
    if (!currentUser) return [];
    return campaigns.filter(
      (c) =>
        c.organizationId === currentUser.id ||
        (currentUser.organizationName &&
          c.organizationName.toLowerCase() === currentUser.organizationName.toLowerCase())
    );
  }, [campaigns, currentUser]);

  if (!authToken || !currentUser) {
    return (
      <div className="max-w-lg mx-auto px-4 py-14">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-slate-950">Painel Institucional de Organizações</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Área exclusiva para ONGs, Associações, Cooperativas, Igrejas, Empresas e Administrações Municipais assumirem casos em lote, criarem campanhas e gerirem equipas.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer"
            >
              Entrar ou Registar Organização
            </button>
            <button
              type="button"
              onClick={onBackToSite}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
            >
              Voltar ao Mapa
            </button>
          </div>
        </div>
      </div>
    );
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBatchAssume = async () => {
    if (selectedIds.length === 0) return;
    setBusy(true);
    setErrorMsg(null);
    const orgDisplay = currentUser.organizationName || currentUser.name;
    try {
      if (isFirebaseSession && firebaseUser) {
        const firestoreIds = selectedIds.filter((id) => id.startsWith('req_fb_'));
        const backendIds = selectedIds.filter((id) => !id.startsWith('req_fb_'));
        if (firestoreIds.length > 0) {
          await orgBatchAssumeRequestsInFirestore(firestoreIds, firebaseUser.uid, orgDisplay);
        }
        if (backendIds.length > 0) {
          await Promise.all(
            backendIds.map((id) =>
              mapaJudaApi.updateRequestStatus(id, 'in_progress', orgDisplay)
            )
          );
        }
        const total = selectedIds.length;
        setSelectedIds([]);
        notify(`${total} caso(s) assumido(s) em lote pela sua organização (Pino Laranja).`);
        onDataChanged();
      } else {
        const res = await mapaJudaApi.orgBatchAssumeRequests(selectedIds, authToken);
        setSelectedIds([]);
        notify(`${res.count} caso(s) assumido(s) em lote pela sua organização (Pino Laranja).`);
        onDataChanged();
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoStatus('A limpar metadados EXIF/GPS e comprimir foto...');
    try {
      const cleanDataUrl = await stripExifAndCompressImage(file);
      setResolutionPhoto(cleanDataUrl);
      setPhotoStatus('Fotografia limpa de metadados EXIF/GPS e pronta para envio.');
    } catch (err) {
      setPhotoStatus((err as Error).message);
    }
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingReq || !resolutionSummary.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    const orgDisplay = currentUser.organizationName || currentUser.name;
    try {
      if (isFirebaseSession && firebaseUser) {
        if (resolvingReq.id.startsWith('req_fb_')) {
          await updateHelpRequestStatusInFirestore(
            resolvingReq.id,
            'fulfilled',
            firebaseUser.uid,
            { resolutionSummary: resolutionSummary.trim() }
          );
        } else {
          await mapaJudaApi.updateRequestStatus(resolvingReq.id, 'fulfilled', orgDisplay);
        }
      } else {
        await mapaJudaApi.orgResolveRequest(
          resolvingReq.id,
          {
            resolutionSummary: resolutionSummary.trim(),
            resolutionPhotoUrl: resolutionPhoto,
          },
          authToken
        );
      }
      setResolvingReq(null);
      setResolutionSummary('');
      setResolutionPhoto(undefined);
      setPhotoStatus(null);
      notify('Caso concluído e marcado como Concluído ("Impacto Realizado") com relatório!');
      onDataChanged();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim() || !memberEmail.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (isFirebaseSession && firebaseUser) {
        const added = await addOrgTeamMemberInFirestore(firebaseUser.uid, {
          name: memberName.trim(),
          email: memberEmail.trim(),
          roleTitle: memberRole.trim(),
        });
        onUserUpdated({
          ...currentUser,
          teamMembers: [...(currentUser.teamMembers || []), added],
        });
      } else {
        const res = await mapaJudaApi.orgAddTeamMember(
          { name: memberName.trim(), email: memberEmail.trim(), roleTitle: memberRole.trim() },
          authToken
        );
        onUserUpdated(res.user);
      }
      setMemberName('');
      setMemberEmail('');
      notify('Colaborador adicionado à equipa interna.');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveTeamMember = async (memberId: string) => {
    setBusy(true);
    try {
      if (isFirebaseSession && firebaseUser) {
        await removeOrgTeamMemberInFirestore(firebaseUser.uid, memberId);
        onUserUpdated({
          ...currentUser,
          teamMembers: (currentUser.teamMembers || []).filter((m) => m.id !== memberId),
        });
      } else {
        const res = await mapaJudaApi.orgRemoveTeamMember(memberId, authToken);
        onUserUpdated(res.user);
      }
      notify('Colaborador removido da equipa.');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const isPending = !currentUser.verified && currentUser.approvalStatus === 'pending_approval';

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Building2 className="w-5 h-5 text-blue-700 shrink-0" />
            <h1 className="text-2xl font-bold text-slate-950">
              {currentUser.organizationName || currentUser.name}
            </h1>
            {currentUser.verified ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-700">
                <ShieldCheck className="w-4 h-4" />
                Entidade Verificada ✓
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                <Clock className="w-4 h-4" />
                Pendente de Aprovação
              </span>
            )}
          </div>
          <p className="text-sm text-slate-600">
            Painel Institucional · {currentUser.municipality}, {currentUser.province}
            {currentUser.registrationCode ? ` · Registo: ${currentUser.registrationCode}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenCreateCampaign}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-700 text-white hover:bg-blue-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Criar Campanha</span>
          </button>
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Mapa</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-950 text-white hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair</span>
          </button>
        </div>
      </div>

      {isPending && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs sm:text-sm text-amber-950">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Conta em validação ("Pendente de Aprovação")</p>
            <p className="text-amber-800 mt-0.5">
              Pode já organizar a sua equipa e acompanhar os alertas locais. Assim que a equipa de moderação aprovar o seu registo, receberá o selo <strong>Entidade Verificada ✓</strong> e o marcador fixo <strong>Azul</strong> no mapa.
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {[
          { id: 'cases' as OrgTab, label: 'Assumir & Resolver Casos', icon: MapPin },
          { id: 'campaigns' as OrgTab, label: `As Nossas Campanhas (${myCampaigns.length})`, icon: Heart },
          {
            id: 'team' as OrgTab,
            label: `Equipa Interna (${currentUser.teamMembers?.length || 0})`,
            icon: Users,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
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

      {/* TAB 1: BATCH ASSUME & RESOLVE CASES */}
      {tab === 'cases' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-semibold text-slate-700">Filtrar província:</label>
              <select
                value={provinceFilter}
                onChange={(e) => setProvinceFilter(e.target.value)}
                className="px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl"
              >
                <option value="all">Todas as 18 províncias</option>
                {REGIONS_ANGOLA.map((r) => (
                  <option key={r.id} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </select>
              <span className="text-xs text-slate-500 tabular-nums">
                {activeAlerts.length} registo(s) encontrado(s)
              </span>
            </div>

            <button
              type="button"
              disabled={selectedIds.length === 0 || busy}
              onClick={handleBatchAssume}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Assumir Selecionados em Lote ({selectedIds.length})</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 w-10">Sel.</th>
                    <th className="px-4 py-3 font-semibold">Alerta / Pedido</th>
                    <th className="px-4 py-3 font-semibold">Cor & Estado</th>
                    <th className="px-4 py-3 font-semibold">Município</th>
                    <th className="px-4 py-3 font-semibold text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeAlerts.map((req) => {
                    const meta = getCategoryMeta(req.category);
                    const pin = getPinColorSpec({ kind: 'request', data: req });
                    const isFulfilled = req.status === 'fulfilled';
                    return (
                      <tr key={req.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            disabled={isFulfilled}
                            checked={selectedIds.includes(req.id)}
                            onChange={() => toggleSelect(req.id)}
                            className="rounded border-slate-300 text-orange-600 cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{req.safeDisplayName}</div>
                          <div className="text-slate-500 line-clamp-1 max-w-md">
                            {meta.shortLabel} · {req.notes || req.needs.join(', ')}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: pin.bgColor }}
                            />
                            <span>{pin.statusTag}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {req.municipality}, {req.province}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isFulfilled ? (
                            <span className="text-blue-700 font-semibold">Concluído ✓</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setResolvingReq(req);
                                setResolutionSummary('');
                                setResolutionPhoto(undefined);
                                setPhotoStatus(null);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Marcar Concluído (Azul Claro)</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ORGANIZATION CAMPAIGNS */}
      {tab === 'campaigns' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-950">Campanhas Sociais e Mobilização</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Crie campanhas com meta de arrecadação/voluntários, datas e ponto de recolha azul no mapa.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCreateCampaign}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-blue-700 hover:bg-blue-800 text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Lançar Nova Campanha</span>
            </button>
          </div>

          {myCampaigns.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              Ainda não lançou campanhas a partir desta conta. Clique em "Lançar Nova Campanha" acima.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myCampaigns.map((c) => (
                <div key={c.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
                  <div className="text-xs font-semibold text-blue-700">
                    {c.municipality}, {c.province} · {c.startDate} até {c.endDate}
                  </div>
                  <h3 className="text-base font-bold text-slate-950">{c.title}</h3>
                  <p className="text-xs text-slate-600">{c.description}</p>
                  {c.collectionPoint && (
                    <p className="text-xs text-slate-500">Ponto de recolha: {c.collectionPoint}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: INTERNAL TEAM MANAGEMENT */}
      {tab === 'team' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddTeamMember}
            className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5"
          >
            <h2 className="text-base font-bold text-slate-950">Adicionar Colaborador Interno</h2>
            <p className="text-xs text-slate-600">
              Os membros da equipa ficam visíveis à equipa de moderação para transparência institucional.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nome completo</label>
              <input
                type="text"
                required
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="Ex: Ana Beatriz"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail</label>
              <input
                type="email"
                required
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="colaborador@organizacao.ao"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Função</label>
              <input
                type="text"
                required
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value)}
                placeholder="Ex: Logística / Assistente Social"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl text-xs font-bold bg-slate-950 hover:bg-slate-800 text-white cursor-pointer"
            >
              Adicionar à Equipa
            </button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-950">
              Equipa Registada ({currentUser.teamMembers?.length || 0})
            </h2>
            {!currentUser.teamMembers || currentUser.teamMembers.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                Ainda não adicionou colaboradores internos.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {currentUser.teamMembers.map((m) => (
                  <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{m.name}</div>
                      <div className="text-xs text-slate-500">
                        {m.roleTitle} · {m.email}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveTeamMember(m.id)}
                      className="p-2 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                      aria-label="Remover colaborador"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Resolution Modal (Green completion + EXIF-stripped photo upload) */}
      {resolvingReq && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleResolveSubmit}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg p-6 space-y-4 my-6"
          >
            <div>
              <h2 className="text-lg font-bold text-slate-950">
                Concluir Caso e Publicar Relatório (Azul Claro)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {resolvingReq.safeDisplayName} · {resolvingReq.municipality}, {resolvingReq.province}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Resumo do que foi feito *
              </label>
              <textarea
                required
                rows={3}
                value={resolutionSummary}
                onChange={(e) => setResolutionSummary(e.target.value)}
                placeholder="Ex: Entregues 3 cestas básicas e 60L de água potável à família; iluminação da rua reparada pela equipa técnica."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Fotografia comprovativa (opcional — sem expor rostos)
              </label>
              <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                <Camera className="w-4 h-4 text-blue-700" />
                <span>Escolher foto (EXIF e GPS removidos automaticamente)</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
              </label>
              {photoStatus && <p className="text-[11px] text-blue-800">{photoStatus}</p>}
              {resolutionPhoto && (
                <img
                  src={resolutionPhoto}
                  alt="Pré-visualização limpa de metadados"
                  className="w-full max-h-40 object-cover rounded-xl border border-slate-200"
                />
              )}
              <p className="text-[11px] text-slate-500">
                Privacidade (Lei n.º 22/11): Nunca fotografe rostos de beneficiários, menores de idade ou documentos (BI).
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setResolvingReq(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-700 hover:bg-blue-800 text-white cursor-pointer"
              >
                {busy ? 'A guardar...' : 'Confirmar Resolução (Azul Claro)'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
