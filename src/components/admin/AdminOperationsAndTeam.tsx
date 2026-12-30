import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Edit3,
  Flag,
  Heart,
  Lock,
  MapPin,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  ShieldBan,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AccountModerationStatus,
  AccountRole,
  AccountUser,
  Campaign,
  DistributionPoint,
  EntityCategoryType,
  HelpGroup,
  HelpRequest,
  RequestStatus,
  SocialCategory,
  StaffAccessLevel,
  StaffMember,
  StaffPermission,
  UrgencyLevel,
} from '../../types';
import { getCategoryMeta, SOCIAL_CATEGORIES } from '../../services/categories';
import { REGIONS_ANGOLA, formatCurrency } from '../../services/territory';
import {
  ACCESS_LEVEL_PRESETS,
  ALL_STAFF_PERMISSIONS,
  STAFF_PERMISSION_LABELS,
} from '../../services/pageTextDefaults';

/* ============================================================================
 * 1. REQUESTS & REPORTS FULL CRUD
 * ========================================================================== */
interface RequestsCrudProps {
  requests: HelpRequest[];
  busy: boolean;
  onCreate: (payload: {
    safeDisplayName: string;
    category: SocialCategory;
    urgency: UrgencyLevel;
    province: string;
    municipality: string;
    neighborhood?: string;
    householdTotal?: number;
    notes?: string;
    status?: RequestStatus;
  }) => Promise<void>;
  onUpdate: (
    id: string,
    patch: {
      safeDisplayName?: string;
      notes?: string;
      category?: SocialCategory;
      urgency?: UrgencyLevel;
      province?: string;
      municipality?: string;
      status?: RequestStatus;
      spamReportsCount?: number;
    }
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const AdminRequestsCrud: React.FC<RequestsCrudProps> = ({
  requests,
  busy,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'fulfilled' | 'spam'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<HelpRequest | null>(null);

  // Create form state
  const [newTitle, setNewTitle] = useState('');
  const [newCat, setNewCat] = useState<SocialCategory>('alimentacao');
  const [newUrgency, setNewUrgency] = useState<UrgencyLevel>('high');
  const [newProv, setNewProv] = useState('Luanda');
  const [newMuni, setNewMuni] = useState('Luanda');
  const [newNotes, setNewNotes] = useState('');

  // Edit state
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editCat, setEditCat] = useState<SocialCategory>('alimentacao');
  const [editStatus, setEditStatus] = useState<RequestStatus>('approved');
  const [editUrgency, setEditUrgency] = useState<UrgencyLevel>('high');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter === 'active' && (r.status === 'fulfilled' || r.status === 'rejected')) return false;
      if (statusFilter === 'fulfilled' && r.status !== 'fulfilled') return false;
      if (statusFilter === 'spam' && (r.spamReportsCount || 0) === 0) return false;
      if (!q) return true;
      return (
        r.safeDisplayName.toLowerCase().includes(q) ||
        r.province.toLowerCase().includes(q) ||
        r.municipality.toLowerCase().includes(q) ||
        (r.notes || '').toLowerCase().includes(q)
      );
    });
  }, [requests, search, statusFilter]);

  const openEdit = (req: HelpRequest) => {
    setEditing(req);
    setEditTitle(req.safeDisplayName);
    setEditNotes(req.notes || '');
    setEditCat(req.category);
    setEditStatus(req.status);
    setEditUrgency(req.urgency);
  };

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await onCreate({
      safeDisplayName: newTitle.trim(),
      category: newCat,
      urgency: newUrgency,
      province: newProv,
      municipality: newMuni || newProv,
      notes: newNotes.trim(),
      status: 'approved',
    });
    setNewTitle('');
    setNewNotes('');
    setShowCreate(false);
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    await onUpdate(editing.id, {
      safeDisplayName: editTitle.trim(),
      notes: editNotes.trim(),
      category: editCat,
      status: editStatus,
      urgency: editUrgency,
    });
    setEditing(null);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar pedidos, alertas, província ou notas..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(['all', 'active', 'fulfilled', 'spam'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setStatusFilter(f)}
              className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors ${
                statusFilter === f
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {f === 'all' ? 'Todos' : f === 'active' ? 'Ativos' : f === 'fulfilled' ? 'Resolvidos' : 'Sinalizados'}
            </button>
          ))}
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo Registo
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={submitCreate} className="bg-white border border-blue-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900">Criar Pedido ou Alerta Comunitário</h4>
            <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              required
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Título / Descrição curta *"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={newCat}
              onChange={(e) => setNewCat(e.target.value as SocialCategory)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {SOCIAL_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={newUrgency}
              onChange={(e) => setNewUrgency(e.target.value as UrgencyLevel)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="urgent">Urgência Crítica</option>
              <option value="high">Alta</option>
              <option value="normal">Normal</option>
              <option value="low">Baixa</option>
            </select>
            <select
              value={newProv}
              onChange={(e) => setNewProv(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {REGIONS_ANGOLA.map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newMuni}
              onChange={(e) => setNewMuni(e.target.value)}
              placeholder="Município / Bairro"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Notas operacionais (opcional)"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
            >
              Guardar Registo na Base de Dados
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Registo</th>
                <th className="px-4 py-3">Categoria</th>
                <th className="px-4 py-3">Localização</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((req) => {
                const cat = getCategoryMeta(req.category);
                return (
                  <tr key={req.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 max-w-xs">
                      <div className="font-semibold text-slate-900 truncate">{req.safeDisplayName}</div>
                      <div className="text-[11px] text-slate-500 truncate">{req.notes || 'Sem notas'}</div>
                      {(req.spamReportsCount || 0) > 0 && (
                        <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-semibold text-red-700 bg-red-50 px-1.5 py-0.5 rounded">
                          <Flag className="w-3 h-3" /> {req.spamReportsCount} sinalização(ões) spam
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-medium text-slate-700">{cat.shortLabel}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {req.municipality}, {req.province}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                          req.status === 'fulfilled'
                            ? 'bg-sky-100 text-sky-800'
                            : req.status === 'rejected'
                            ? 'bg-red-100 text-red-800'
                            : req.status === 'in_progress'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {req.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {req.status !== 'fulfilled' && (
                          <button
                            onClick={() => onUpdate(req.id, { status: 'fulfilled' })}
                            disabled={busy}
                            title="Marcar Resolvido"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-sky-50 text-sky-700"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(req.spamReportsCount || 0) > 0 && (
                          <button
                            onClick={() => onUpdate(req.id, { spamReportsCount: 0, status: 'approved' })}
                            disabled={busy}
                            title="Limpar Spam"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-700"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => openEdit(req)}
                          disabled={busy}
                          title="Editar"
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-700"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDelete(req.id)}
                          disabled={busy}
                          title="Eliminar"
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                    Nenhum pedido de ajuda encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={submitEdit}
            className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Editar Registo</h4>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Título</label>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Categoria</label>
                <select
                  value={editCat}
                  onChange={(e) => setEditCat(e.target.value as SocialCategory)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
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
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="pending_review">Pendente</option>
                  <option value="approved">Aprovado</option>
                  <option value="in_progress">Em Curso</option>
                  <option value="fulfilled">Resolvido</option>
                  <option value="rejected">Rejeitado</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Urgência</label>
                <select
                  value={editUrgency}
                  onChange={(e) => setEditUrgency(e.target.value as UrgencyLevel)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="urgent">Crítica</option>
                  <option value="high">Alta</option>
                  <option value="normal">Normal</option>
                  <option value="low">Baixa</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notas</label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                Guardar Alterações
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 2. ACCOUNTS & COMPLETE MODERATION (VERIFY / SUSPEND / BLOCK / BAN / CRUD)
 * ========================================================================== */
interface AccountsModerationProps {
  accounts: AccountUser[];
  busy: boolean;
  onCreate: (payload: {
    name: string;
    organizationName?: string;
    email: string;
    phone?: string;
    password: string;
    role: Exclude<AccountRole, 'admin'>;
    entityType: EntityCategoryType;
    province: string;
    municipality: string;
    verified?: boolean;
  }) => Promise<void>;
  onUpdate: (
    id: string,
    patch: {
      name?: string;
      organizationName?: string;
      verified?: boolean;
      suspended?: boolean;
      blocked?: boolean;
      banned?: boolean;
      moderationStatus?: AccountModerationStatus;
      moderationReason?: string;
      approvalStatus?: 'pending_approval' | 'approved' | 'rejected';
      role?: Exclude<AccountRole, 'admin'>;
    }
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const MODERATION_BADGE: Record<AccountModerationStatus, { label: string; cls: string }> = {
  active: { label: 'Ativa', cls: 'bg-blue-50 text-blue-700' },
  suspended: { label: 'Suspensa', cls: 'bg-amber-100 text-amber-800' },
  blocked: { label: 'Bloqueada', cls: 'bg-orange-100 text-orange-800' },
  banned: { label: 'Banida', cls: 'bg-red-100 text-red-800' },
};

export const AdminAccountsModeration: React.FC<AccountsModerationProps> = ({
  accounts,
  busy,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [modFilter, setModFilter] = useState<'all' | 'pending' | 'restricted'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [reasonTarget, setReasonTarget] = useState<{
    account: AccountUser;
    status: Exclude<AccountModerationStatus, 'active'>;
  } | null>(null);
  const [reasonText, setReasonText] = useState('');

  // Create form
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+244 ');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Exclude<AccountRole, 'admin'>>('ong');
  const [province, setProvince] = useState('Luanda');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((a) => {
      const modStatus: AccountModerationStatus =
        a.moderationStatus || (a.banned ? 'banned' : a.blocked ? 'blocked' : a.suspended ? 'suspended' : 'active');
      if (modFilter === 'pending' && a.verified) return false;
      if (modFilter === 'restricted' && modStatus === 'active') return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        (a.organizationName || '').toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.province.toLowerCase().includes(q)
      );
    });
  }, [accounts, search, modFilter]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || password.length < 6) return;
    await onCreate({
      name: name.trim(),
      organizationName: orgName.trim() || undefined,
      email: email.trim(),
      phone: phone.trim(),
      password,
      role,
      entityType: role === 'empresa' ? 'empresa' : role === 'governo' ? 'governo' : role === 'cidadao' ? 'cidadao' : 'ong',
      province,
      municipality: province,
      verified: true,
    });
    setName('');
    setOrgName('');
    setEmail('');
    setPassword('');
    setShowCreate(false);
  };

  const confirmModeration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonTarget) return;
    const st = reasonTarget.status;
    await onUpdate(reasonTarget.account.id, {
      moderationStatus: st,
      moderationReason: reasonText.trim() || `Ação aplicada: ${MODERATION_BADGE[st].label}`,
      suspended: st === 'suspended',
      blocked: st === 'blocked',
      banned: st === 'banned',
    });
    setReasonTarget(null);
    setReasonText('');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar conta, organização, e-mail ou província..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(['all', 'pending', 'restricted'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setModFilter(f)}
              className={`px-3 py-2 text-xs font-semibold rounded-lg ${
                modFilter === f
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {f === 'all' ? 'Todas' : f === 'pending' ? 'Pendentes' : 'Suspensas / Bloqueadas / Banidas'}
            </button>
          ))}
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Nova Conta
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreateSubmit} className="bg-white border border-blue-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900">Criar Conta de Utilizador ou Entidade</h4>
            <button type="button" onClick={() => setShowCreate(false)}>
              <X className="w-4 h-4 text-slate-400" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              required
              type="text"
              placeholder="Nome completo *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Nome da Organização / ONG (opcional)"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              required
              type="email"
              placeholder="E-mail *"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              required
              type="password"
              minLength={6}
              placeholder="Senha inicial (mín. 6 caract.) *"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Exclude<AccountRole, 'admin'>)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="ong">ONG / Associação</option>
              <option value="empresa">Empresa Parceira</option>
              <option value="governo">Órgão Público</option>
              <option value="cidadao">Cidadão / Voluntário</option>
            </select>
            <select
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {REGIONS_ANGOLA.map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
            >
              Criar Conta Verificada
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Entidade / Utilizador</th>
                <th className="px-4 py-3">Perfil & Local</th>
                <th className="px-4 py-3">Verificação</th>
                <th className="px-4 py-3">Estado Acesso</th>
                <th className="px-4 py-3 text-right">Moderação & Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((acc) => {
                const modStatus: AccountModerationStatus =
                  acc.moderationStatus ||
                  (acc.banned ? 'banned' : acc.blocked ? 'blocked' : acc.suspended ? 'suspended' : 'active');
                const badge = MODERATION_BADGE[modStatus];
                return (
                  <tr key={acc.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {acc.organizationName || acc.name}
                      </div>
                      <div className="text-[11px] text-slate-500">{acc.email}</div>
                      {acc.moderationReason && (
                        <div className="text-[11px] text-red-600 mt-0.5">
                          Motivo: {acc.moderationReason}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-700 uppercase text-[11px]">{acc.role}</div>
                      <div className="text-[11px] text-slate-500">{acc.province}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                          acc.verified ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {acc.verified ? 'Verificada' : 'Pendente'}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {!acc.verified && (
                          <button
                            onClick={() =>
                              onUpdate(acc.id, { verified: true, approvalStatus: 'approved' })
                            }
                            disabled={busy}
                            title="Aprovar / Verificar"
                            className="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <UserCheck className="w-3 h-3" /> Aprovar
                          </button>
                        )}
                        {modStatus !== 'active' ? (
                          <button
                            onClick={() =>
                              onUpdate(acc.id, {
                                moderationStatus: 'active',
                                moderationReason: '',
                                suspended: false,
                                blocked: false,
                                banned: false,
                              })
                            }
                            disabled={busy}
                            className="px-2 py-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold"
                          >
                            Reativar
                          </button>
                        ) : (
                          <>
                            <button
                              onClick={() => setReasonTarget({ account: acc, status: 'suspended' })}
                              disabled={busy}
                              title="Suspender Temporariamente"
                              className="px-2 py-1 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <PauseCircle className="w-3 h-3" /> Suspender
                            </button>
                            <button
                              onClick={() => setReasonTarget({ account: acc, status: 'blocked' })}
                              disabled={busy}
                              title="Bloquear Conta"
                              className="px-2 py-1 rounded-md border border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-800 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Lock className="w-3 h-3" /> Bloquear
                            </button>
                            <button
                              onClick={() => setReasonTarget({ account: acc, status: 'banned' })}
                              disabled={busy}
                              title="Banir Permanentemente"
                              className="px-2 py-1 rounded-md border border-red-300 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <ShieldBan className="w-3 h-3" /> Banir
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => onDelete(acc.id)}
                          disabled={busy}
                          title="Eliminar Conta"
                          className="p-1.5 rounded-md border border-slate-200 hover:bg-red-50 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                    Nenhuma conta encontrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Suspend / Block / Ban Reason Modal */}
      {reasonTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={confirmModeration}
            className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Ban className="w-4 h-4 text-red-600" />
                {reasonTarget.status === 'banned'
                  ? 'Banir Conta Permanentemente'
                  : reasonTarget.status === 'blocked'
                  ? 'Bloquear Acesso da Conta'
                  : 'Suspender Conta Temporariamente'}
              </h4>
              <button type="button" onClick={() => setReasonTarget(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Entidade: <strong>{reasonTarget.account.organizationName || reasonTarget.account.name}</strong>
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Motivo da ação (fica registado nos logs)
              </label>
              <textarea
                rows={3}
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder="Ex: Violação dos termos de uso, informação falsa ou atividade suspeita..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReasonTarget(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                Confirmar Ação
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 3. CAMPAIGNS, GROUPS & SUPPORT POINTS FULL CRUD
 * ========================================================================== */
interface CampaignsCrudProps {
  campaigns: Campaign[];
  groups: HelpGroup[];
  points: DistributionPoint[];
  busy: boolean;
  onCreateCampaign: (payload: Partial<Campaign>) => Promise<void>;
  onUpdateCampaign: (id: string, patch: Partial<Campaign>) => Promise<void>;
  onDeleteCampaign: (id: string) => Promise<void>;
  onCreateGroup: (payload: Partial<HelpGroup>) => Promise<void>;
  onUpdateGroup: (id: string, patch: Partial<HelpGroup>) => Promise<void>;
  onDeleteGroup: (id: string) => Promise<void>;
  onCreatePoint: (payload: Partial<DistributionPoint>) => Promise<void>;
  onUpdatePoint: (id: string, patch: Partial<DistributionPoint>) => Promise<void>;
  onDeletePoint: (id: string) => Promise<void>;
}

export const AdminCampaignsPointsCrud: React.FC<CampaignsCrudProps> = ({
  campaigns,
  groups,
  points,
  busy,
  onCreateCampaign,
  onUpdateCampaign,
  onDeleteCampaign,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
  onCreatePoint,
  onUpdatePoint,
  onDeletePoint,
}) => {
  const [subTab, setSubTab] = useState<'campaigns' | 'groups' | 'points'>('campaigns');
  const [showAdd, setShowAdd] = useState(false);

  // Shared quick-create fields
  const [title, setTitle] = useState('');
  const [orgName, setOrgName] = useState('Rede Solidária MapaJuda');
  const [province, setProvince] = useState('Luanda');
  const [extra, setExtra] = useState('');
  const [goalAoa, setGoalAoa] = useState(500000);

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (subTab === 'campaigns') {
      await onCreateCampaign({
        title: title.trim(),
        organizationName: orgName.trim() || 'Rede MapaJuda',
        province,
        municipality: province,
        description: extra.trim() || 'Campanha oficial solidária em Angola.',
        financialGoal: Number(goalAoa) || 500000,
        foodGoalUnits: 100,
        foodUnitLabel: 'cestas básicas',
        expectedBeneficiaries: 120,
        category: 'alimentacao',
        status: 'active',
      });
    } else if (subTab === 'groups') {
      await onCreateGroup({
        name: title.trim(),
        organizerName: orgName.trim() || 'Coordenação Local',
        province,
        municipality: province,
        meetingPoint: extra.trim() || `Centro Comunitário de ${province}`,
        description: extra.trim() || 'Grupo comunitário de recolha e entrega solidária.',
        category: 'alimentacao',
        itemsCollecting: ['Alimentos', 'Água', 'Roupas'],
      });
    } else {
      await onCreatePoint({
        name: title.trim(),
        organizationName: orgName.trim() || 'Parceiro Oficial',
        province,
        municipality: province,
        supportType: extra.trim() || 'Apoio social e recolha gratuita',
        addressApprox: `${province}`,
        category: 'alimentacao',
        verifiedEntity: true,
        isOpenNow: true,
        isOpenToday: true,
      });
    }
    setTitle('');
    setExtra('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setSubTab('campaigns');
              setShowAdd(false);
            }}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 ${
              subTab === 'campaigns' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <Heart className="w-3.5 h-3.5" /> Campanhas ({campaigns.length})
          </button>
          <button
            onClick={() => {
              setSubTab('groups');
              setShowAdd(false);
            }}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 ${
              subTab === 'groups' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Grupos de Ajuda ({groups.length})
          </button>
          <button
            onClick={() => {
              setSubTab('points');
              setShowAdd(false);
            }}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 ${
              subTab === 'points' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" /> Pontos de Apoio ({points.length})
          </button>
        </div>

        <button
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
        >
          <Plus className="w-3.5 h-3.5" />
          {subTab === 'campaigns'
            ? 'Nova Campanha'
            : subTab === 'groups'
            ? 'Novo Grupo'
            : 'Novo Ponto de Apoio'}
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleQuickCreate} className="bg-white border border-blue-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900">
              {subTab === 'campaigns'
                ? 'Criar Nova Campanha Solidária'
                : subTab === 'groups'
                ? 'Criar Novo Grupo de Ajuda'
                : 'Criar Novo Ponto Oficial de Apoio'}
            </h4>
            <button type="button" onClick={() => setShowAdd(false)}>
              <X className="w-4 h-4 text-slate-400" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nome / Título *"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="Organização responsável"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {REGIONS_ANGOLA.map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              placeholder={
                subTab === 'campaigns'
                  ? 'Descrição breve'
                  : subTab === 'groups'
                  ? 'Local de encontro / recolha'
                  : 'Tipo de apoio oferecido'
              }
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            {subTab === 'campaigns' && (
              <input
                type="number"
                value={goalAoa}
                onChange={(e) => setGoalAoa(Number(e.target.value) || 0)}
                placeholder="Meta Financeira (AOA)"
                className="px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            )}
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
            >
              Guardar na Base de Dados
            </button>
          </div>
        </form>
      )}

      {subTab === 'campaigns' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="divide-y divide-slate-100">
            {campaigns.map((c) => (
              <div key={c.id} className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 truncate">{c.title}</span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                        c.status === 'active'
                          ? 'bg-blue-50 text-blue-700'
                          : c.status === 'completed'
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {c.organizationName} · {c.province} · {formatCurrency(c.financialRaised)} / {formatCurrency(c.financialGoal)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() =>
                      onUpdateCampaign(c.id, { status: c.status === 'active' ? 'paused' : 'active' })
                    }
                    disabled={busy}
                    title={c.status === 'active' ? 'Pausar' : 'Ativar'}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
                  >
                    {c.status === 'active' ? (
                      <PauseCircle className="w-4 h-4" />
                    ) : (
                      <PlayCircle className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    onClick={() => onUpdateCampaign(c.id, { status: 'completed' })}
                    disabled={busy}
                    title="Concluir Campanha"
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-sky-50 text-sky-700"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onDeleteCampaign(c.id)}
                    disabled={busy}
                    title="Eliminar"
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'groups' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="divide-y divide-slate-100">
            {groups.map((g) => (
              <div key={g.id} className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 truncate">{g.name}</span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                      {g.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {g.organizerName} · {g.municipality}, {g.province} · {g.membersCount} membros
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() =>
                      onUpdateGroup(g.id, { status: g.status === 'active' ? 'paused' : 'active' })
                    }
                    disabled={busy}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
                  >
                    {g.status === 'active' ? (
                      <PauseCircle className="w-4 h-4" />
                    ) : (
                      <PlayCircle className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    onClick={() => onDeleteGroup(g.id)}
                    disabled={busy}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'points' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="divide-y divide-slate-100">
            {points.map((p) => (
              <div key={p.id} className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 truncate">{p.name}</span>
                    {p.verifiedEntity && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-sky-50 text-sky-700">
                        Oficial
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {p.organizationName} · {p.municipality}, {p.province} · {p.operatingHours}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onUpdatePoint(p.id, { isOpenNow: !p.isOpenNow })}
                    disabled={busy}
                    className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
                  >
                    {p.isOpenNow ? 'Aberto' : 'Fechado'}
                  </button>
                  <button
                    onClick={() => onDeletePoint(p.id)}
                    disabled={busy}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 4. STAFF / EMPLOYEES & GRANULAR RBAC PERMISSIONS
 * ========================================================================== */
interface StaffRbacProps {
  staffMembers: StaffMember[];
  busy: boolean;
  onCreate: (payload: {
    name: string;
    email: string;
    department: string;
    accessLevel: StaffAccessLevel;
    permissions: StaffPermission[];
    password?: string;
  }) => Promise<void>;
  onUpdate: (
    id: string,
    patch: Partial<{
      name: string;
      email: string;
      department: string;
      accessLevel: StaffAccessLevel;
      permissions: StaffPermission[];
      status: 'active' | 'suspended';
      password: string;
    }>
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const AdminStaffRbacManager: React.FC<StaffRbacProps> = ({
  staffMembers,
  busy,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Moderação & Operações');
  const [accessLevel, setAccessLevel] = useState<StaffAccessLevel>('moderator');
  const [permissions, setPermissions] = useState<StaffPermission[]>(
    ACCESS_LEVEL_PRESETS.moderator.defaultPermissions
  );
  const [password, setPassword] = useState('');

  const reset = () => {
    setEditingId(null);
    setName('');
    setEmail('');
    setDepartment('Moderação & Operações');
    setAccessLevel('moderator');
    setPermissions([...ACCESS_LEVEL_PRESETS.moderator.defaultPermissions]);
    setPassword('');
  };

  const handleLevelChange = (lvl: StaffAccessLevel) => {
    setAccessLevel(lvl);
    setPermissions([...ACCESS_LEVEL_PRESETS[lvl].defaultPermissions]);
  };

  const togglePerm = (perm: StaffPermission) => {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const startEdit = (member: StaffMember) => {
    setEditingId(member.id);
    setName(member.name);
    setEmail(member.email);
    setDepartment(member.department);
    setAccessLevel(member.accessLevel);
    setPermissions([...member.permissions]);
    setPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    if (editingId) {
      await onUpdate(editingId, {
        name: name.trim(),
        email: email.trim(),
        department: department.trim() || 'Operações',
        accessLevel,
        permissions: permissions.length > 0 ? permissions : ['dashboard'],
        ...(password.trim().length >= 6 ? { password: password.trim() } : {}),
      });
    } else {
      await onCreate({
        name: name.trim(),
        email: email.trim(),
        department: department.trim() || 'Operações',
        accessLevel,
        permissions: permissions.length > 0 ? permissions : ['dashboard'],
        password: password.trim().length >= 6 ? password.trim() : undefined,
      });
    }
    reset();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-blue-600" />
            {editingId ? 'Editar Funcionário & Permissões' : 'Adicionar Funcionário do Sistema'}
          </h3>
          {editingId && (
            <button type="button" onClick={reset} className="text-xs text-slate-500">
              Cancelar
            </button>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nome Completo *</label>
            <input
              required
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Ana Paula Mendes"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail *</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="equipa@mapajuda.ao"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Departamento</label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Moderação / Suporte"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Senha de Acesso Direto (opcional, mín. 6 caract.)
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={editingId ? 'Deixe em branco para manter a atual' : 'Permite login direto na consola'}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nível de Acesso (Perfil)</label>
            <select
              value={accessLevel}
              onChange={(e) => handleLevelChange(e.target.value as StaffAccessLevel)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {(Object.keys(ACCESS_LEVEL_PRESETS) as StaffAccessLevel[]).map((lvl) => (
                <option key={lvl} value={lvl}>
                  {ACCESS_LEVEL_PRESETS[lvl].label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              {ACCESS_LEVEL_PRESETS[accessLevel].description}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Permissões Granulares por Módulo ({permissions.length}/{ALL_STAFF_PERMISSIONS.length})
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {ALL_STAFF_PERMISSIONS.map((perm) => {
                const checked = permissions.includes(perm);
                return (
                  <label
                    key={perm}
                    className={`flex items-start gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-blue-300 bg-blue-50/60 text-slate-900'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePerm(perm)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600"
                    />
                    <span className="leading-tight">
                      <span className="font-semibold block">{STAFF_PERMISSION_LABELS[perm].label}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
        >
          {editingId ? 'Atualizar Funcionário' : 'Adicionar Funcionário à Equipa'}
        </button>
      </form>

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Equipa Interna & Níveis de Acesso ({staffMembers.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-100">
          {staffMembers.map((member) => (
            <div key={member.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-50/70">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm text-slate-900">{member.name}</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                    {ACCESS_LEVEL_PRESETS[member.accessLevel]?.label || member.accessLevel}
                  </span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                      member.status === 'active'
                        ? 'bg-sky-50 text-sky-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {member.status === 'active' ? 'Ativo' : 'Suspenso'}
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  {member.email} · {member.department}
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {member.permissions.map((p) => (
                    <span
                      key={p}
                      className="text-[10px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded"
                    >
                      {STAFF_PERMISSION_LABELS[p]?.label || p}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() =>
                    onUpdate(member.id, {
                      status: member.status === 'active' ? 'suspended' : 'active',
                    })
                  }
                  disabled={busy}
                  title={member.status === 'active' ? 'Suspender Acesso' : 'Reativar Acesso'}
                  className="p-2 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-700"
                >
                  {member.status === 'active' ? (
                    <PauseCircle className="w-3.5 h-3.5" />
                  ) : (
                    <PlayCircle className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  onClick={() => startEdit(member)}
                  disabled={busy}
                  title="Editar Permissões"
                  className="p-2 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-700"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onDelete(member.id)}
                  disabled={busy}
                  title="Remover Funcionário"
                  className="p-2 rounded-lg border border-slate-200 hover:bg-red-50 text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
          {staffMembers.length === 0 && (
            <div className="p-10 text-center text-sm text-slate-500">
              Nenhum funcionário registado. Adicione o primeiro membro da equipa ao lado.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
