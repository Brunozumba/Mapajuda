import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Eye,
  FileWarning,
  Heart,
  History,
  MapPin,
  Megaphone,
  Search,
  ShieldAlert,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AdminBroadcast,
  AuditLog,
  StaffMember,
  StaffPermission,
  VisitAnalyticsSummary,
} from '../../types';
import type { AdminOverviewPayload } from '../../services/api';
import { getCategoryMeta } from '../../services/categories';

const PAGE_LABELS: Record<string, string> = {
  home: 'Início',
  map: 'Mapa Interativo',
  safety: 'Segurança / Água / Luz',
  points: 'Pontos de Apoio',
  campaigns: 'Campanhas & Grupos',
  volunteers: 'Voluntários',
  impact: 'Impacto & ODS',
  org_panel: 'Painel Entidades',
};

interface DashboardSectionProps {
  overview: AdminOverviewPayload;
  broadcasts: AdminBroadcast[];
  staffMembers: StaffMember[];
  analytics: VisitAnalyticsSummary;
  auditLogs: AuditLog[];
  onNavigate: (section: StaffPermission) => void;
}

export const AdminDashboardOverview: React.FC<DashboardSectionProps> = ({
  overview,
  broadcasts,
  staffMembers,
  analytics,
  auditLogs,
  onNavigate,
}) => {
  const activeRequests = overview.helpRequests.filter(
    (r) => r.status === 'approved' || r.status === 'in_progress' || r.status === 'matched' || r.status === 'pending_review'
  ).length;
  const resolvedRequests = overview.helpRequests.filter((r) => r.status === 'fulfilled').length;
  const spamFlagged = overview.helpRequests.filter((r) => (r.spamReportsCount || 0) > 0).length;
  const pendingAccounts = overview.accounts.filter((a) => !a.verified && a.role !== 'admin').length;
  const restrictedAccounts = overview.accounts.filter(
    (a) => a.suspended || a.blocked || a.banned || (a.moderationStatus && a.moderationStatus !== 'active')
  ).length;
  const activeBroadcasts = broadcasts.filter((b) => b.active).length;

  const dailyHistory = analytics.dailyHistory.slice(-7);
  const maxVisits = Math.max(10, ...dailyHistory.map((d) => d.visits));

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of overview.helpRequests) {
      map[r.category] = (map[r.category] || 0) + 1;
    }
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [overview.helpRequests]);

  const maxCatCount = Math.max(1, ...categoryCounts.map(([, c]) => c));

  return (
    <div className="space-y-6">
      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          onClick={() => onNavigate('analytics')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-300 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
            <span>Visitas Totais</span>
            <Eye className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {analytics.totalVisits.toLocaleString('pt-AO')}
            </span>
            <span className="text-xs font-semibold text-blue-600 tabular-nums">
              +{analytics.todayVisits} hoje
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {analytics.uniqueVisitors.toLocaleString('pt-AO')} sessões únicas
          </p>
        </button>

        <button
          onClick={() => onNavigate('requests')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-300 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
            <span>Pedidos & Alertas</span>
            <MapPin className="w-4 h-4 text-sky-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {overview.helpRequests.length}
            </span>
            <span className="text-xs font-semibold text-sky-700 tabular-nums">
              {activeRequests} ativos
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {resolvedRequests} resolvidos · {spamFlagged} sinalizados
          </p>
        </button>

        <button
          onClick={() => onNavigate('accounts')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-300 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
            <span>Contas & Entidades</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {overview.accounts.length}
            </span>
            {pendingAccounts > 0 && (
              <span className="text-xs font-semibold text-amber-600 tabular-nums">
                {pendingAccounts} pendentes
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {restrictedAccounts} suspensas/bloqueadas/banidas
          </p>
        </button>

        <button
          onClick={() => onNavigate('broadcasts')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-300 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
            <span>Comunicações & Equipa</span>
            <Megaphone className="w-4 h-4 text-violet-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {activeBroadcasts}
            </span>
            <span className="text-xs font-semibold text-slate-500">ativos no site</span>
          </div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {staffMembers.length} funcionários · {overview.campaigns.length} campanhas
          </p>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 7-Day Visits Bar Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Tráfego Diário do Sistema (7 dias)</h3>
              <p className="text-xs text-slate-500">Visualizações reais registadas por dia</p>
            </div>
            <button
              onClick={() => onNavigate('analytics')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Ver Analítica Completa
            </button>
          </div>
          <div className="h-52 flex items-end gap-3 pt-4 pb-2 px-1">
            {dailyHistory.map((day) => {
              const heightPct = Math.max(8, Math.round((day.visits / maxVisits) * 100));
              const label = day.date.slice(5).split('-').reverse().join('/');
              return (
                <div key={day.date} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <span className="text-xs font-semibold text-slate-700 tabular-nums">
                    {day.visits}
                  </span>
                  <div className="w-full max-w-[44px] bg-slate-100 rounded-t-md h-36 flex items-end overflow-hidden">
                    <div
                      className="w-full bg-blue-600 hover:bg-blue-700 transition-all rounded-t-md"
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 tabular-nums">{label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Category Distribution */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Registos por Categoria</h3>
              <p className="text-xs text-slate-500">Distribuição atual no mapa</p>
            </div>
            <BarChart3 className="w-4 h-4 text-slate-400" />
          </div>
          <div className="space-y-3">
            {categoryCounts.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">Sem registos disponíveis.</p>
            ) : (
              categoryCounts.map(([cat, count]) => {
                const meta = getCategoryMeta(cat as Parameters<typeof getCategoryMeta>[0]);
                const pct = Math.round((count / maxCatCount) * 100);
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">{meta.shortLabel}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {count}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Audit Events + Quick Management Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">Eventos & Auditoria Recentes</h3>
            </div>
            <button
              onClick={() => onNavigate('logs')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Ver Todos os Logs ({auditLogs.length})
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {auditLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="px-5 py-3 flex items-start justify-between gap-4 hover:bg-slate-50/60">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                      {log.action}
                    </span>
                    <span className="text-xs font-semibold text-slate-800">{log.userName}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 truncate">{log.details}</p>
                </div>
                <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap tabular-nums">
                  {new Date(log.timestamp).toLocaleString('pt-AO', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
            {auditLogs.length === 0 && (
              <p className="px-5 py-8 text-center text-sm text-slate-500">
                Nenhum evento de auditoria registado ainda.
              </p>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-1">Ações Rápidas</h3>
            <p className="text-xs text-slate-500 mb-4">Atalhos diretos para gestão operacional</p>
            <div className="space-y-2">
              <button
                onClick={() => onNavigate('broadcasts')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 text-left text-xs font-semibold text-slate-800 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-blue-600" />
                  Criar Notificação / Popup / CTA
                </span>
                <span className="text-slate-400">→</span>
              </button>
              <button
                onClick={() => onNavigate('cms')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 text-left text-xs font-semibold text-slate-800 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-sky-600" />
                  Editar Textos de Todas as Páginas
                </span>
                <span className="text-slate-400">→</span>
              </button>
              <button
                onClick={() => onNavigate('staff')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 text-left text-xs font-semibold text-slate-800 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-indigo-600" />
                  Adicionar Funcionário & Permissões
                </span>
                <span className="text-slate-400">→</span>
              </button>
              <button
                onClick={() => onNavigate('campaigns')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 text-left text-xs font-semibold text-slate-800 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Heart className="w-4 h-4 text-violet-600" />
                  Gerir Campanhas, Grupos & Pontos
                </span>
                <span className="text-slate-400">→</span>
              </button>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 gap-3 text-center">
            <div className="bg-slate-50 rounded-lg p-2.5">
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {overview.distributionPoints.length}
              </div>
              <div className="text-[11px] text-slate-500">Pontos de Apoio</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-2.5">
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {overview.helpGroups.length}
              </div>
              <div className="text-[11px] text-slate-500">Grupos Ativos</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const AdminAnalyticsView: React.FC<{ analytics: VisitAnalyticsSummary }> = ({ analytics }) => {
  const pageEntries = (Object.entries(analytics.byPage || {}) as [string, number][]).sort(
    (a, b) => b[1] - a[1]
  );
  const totalPageViews = Math.max(1, pageEntries.reduce((sum, [, n]) => sum + n, 0));
  const history = analytics.dailyHistory.slice(-14);
  const maxDay = Math.max(10, ...history.map((d) => d.visits));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Total de Visitas Registadas
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">
            {analytics.totalVisits.toLocaleString('pt-AO')}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Visitantes / Sessões Únicas
          </div>
          <div className="mt-2 text-3xl font-bold text-blue-700 tabular-nums">
            {analytics.uniqueVisitors.toLocaleString('pt-AO')}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Visitas Hoje
          </div>
          <div className="mt-2 text-3xl font-bold text-sky-700 tabular-nums">
            {analytics.todayVisits.toLocaleString('pt-AO')}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-1">Histórico Diário de Visitas</h3>
          <p className="text-xs text-slate-500 mb-4">Evolução de acessos às páginas da plataforma</p>
          <div className="h-56 flex items-end gap-2 pt-4 pb-2 overflow-x-auto">
            {history.map((d) => {
              const pct = Math.max(8, Math.round((d.visits / maxDay) * 100));
              return (
                <div key={d.date} className="flex-1 min-w-[36px] flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-[11px] font-mono font-semibold text-slate-700 tabular-nums">
                    {d.visits}
                  </span>
                  <div className="w-full max-w-[36px] bg-slate-100 rounded-t h-40 flex items-end">
                    <div
                      className="w-full bg-blue-600 rounded-t"
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                    {d.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-1">Páginas Mais Visitadas</h3>
          <p className="text-xs text-slate-500 mb-4">Quota de visualizações por secção</p>
          <div className="space-y-3">
            {pageEntries.map(([page, count]) => {
              const pct = Math.round((count / totalPageViews) * 100);
              return (
                <div key={page} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{PAGE_LABELS[page] || page}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-sky-600 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">Registo Recente de Visitas & Eventos</h3>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            Últimos {analytics.recentEvents.length} eventos
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-2.5">Data / Hora</th>
                <th className="px-5 py-2.5">Página</th>
                <th className="px-5 py-2.5">Evento</th>
                <th className="px-5 py-2.5">Sessão Anónima</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {analytics.recentEvents.slice(0, 30).map((evt) => (
                <tr key={evt.id} className="hover:bg-slate-50">
                  <td className="px-5 py-2.5 font-mono text-slate-500 tabular-nums">
                    {new Date(evt.timestamp).toLocaleString('pt-AO')}
                  </td>
                  <td className="px-5 py-2.5 font-semibold text-slate-800">
                    {PAGE_LABELS[evt.page] || evt.page}
                  </td>
                  <td className="px-5 py-2.5 font-mono text-blue-700">{evt.event}</td>
                  <td className="px-5 py-2.5 font-mono text-slate-400">
                    {evt.visitorHash || 'anon'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const AdminLogsView: React.FC<{ auditLogs: AuditLog[] }> = ({ auditLogs }) => {
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('all');

  const entities = useMemo(() => {
    const set = new Set<string>();
    auditLogs.forEach((l) => set.add(l.entity));
    return Array.from(set);
  }, [auditLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (entityFilter !== 'all' && l.entity !== entityFilter) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.userName.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.entity.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, search, entityFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar por ação, utilizador, entidade ou detalhe..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
        >
          <option value="all">Todas as entidades ({auditLogs.length})</option>
          {entities.map((ent) => (
            <option key={ent} value={ent}>
              {ent}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Ação</th>
                <th className="px-4 py-3">Responsável</th>
                <th className="px-4 py-3">Entidade</th>
                <th className="px-4 py-3">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((log) => {
                const isDanger =
                  log.action.includes('DELETE') ||
                  log.action.includes('BAN') ||
                  log.action.includes('BLOCK') ||
                  log.action.includes('SUSPEND');
                return (
                  <tr key={log.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {new Date(log.timestamp).toLocaleString('pt-AO')}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold px-2 py-0.5 rounded ${
                          isDanger
                            ? 'bg-red-50 text-red-700'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {isDanger ? (
                          <ShieldAlert className="w-3 h-3" />
                        ) : (
                          <FileWarning className="w-3 h-3" />
                        )}
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{log.userName}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {log.userRole || 'admin'} · {log.ip}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {log.entity}
                      <div className="text-[10px] text-slate-400 truncate max-w-[120px]">
                        {log.entityId}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-md">{log.details}</td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                    Nenhum registo corresponde aos filtros aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
