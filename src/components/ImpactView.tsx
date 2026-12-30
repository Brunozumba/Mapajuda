import React from 'react';
import { Download, ShieldCheck, Phone, MapPin, Globe2 } from 'lucide-react';
import type { ImpactMetrics, Organization, HelpRequest } from '../types';
import { formatCurrency } from '../services/territory';
import { SOCIAL_CATEGORIES } from '../services/categories';
import { UN_SDGS_ANGOLA } from '../services/sdgs';

interface ImpactViewProps {
  metrics: ImpactMetrics;
  organizations: Organization[];
  helpRequests: HelpRequest[];
  currentCurrency: string;
  sectionTitle?: string;
  sectionSubtitle?: string;
}

export const ImpactView: React.FC<ImpactViewProps> = ({
  metrics,
  organizations = [],
  helpRequests = [],
  currentCurrency,
  sectionTitle,
  sectionSubtitle,
}) => {
  const handleDownloadCsv = () => {
    const headers = ['ID', 'Categoria', 'Provincia', 'Municipio', 'Pessoas', 'Urgencia', 'Estado'];
    const rows = helpRequests.map((r) => [
      r.id,
      r.category,
      r.province,
      r.municipality,
      String(r.householdTotal),
      r.urgency,
      r.status,
    ]);
    const csv = [headers.join(','), ...rows.map((row) => row.map((v) => `"${v}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mapajuda-angola-transparencia.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const categoryBreakdown = SOCIAL_CATEGORIES.map((cat) => {
    const count = helpRequests.filter((r) => r.category === cat.id).length;
    return { ...cat, count };
  }).sort((a, b) => b.count - a.count);

  const maxCount = Math.max(1, ...categoryBreakdown.map((c) => c.count));

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-950">
            {sectionTitle?.trim() || 'Transparência e Rede de Organizações'}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            {sectionSubtitle?.trim() ||
              'Acompanhe os pedidos abertos por área social em Angola, os fundos mobilizados e as entidades parceiras verificadas.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadCsv}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Exportar Dados (CSV)</span>
        </button>
      </div>

      {/* 4 Clean KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Pessoas apoiadas na rede</p>
          <p className="text-3xl font-bold text-slate-950 tabular-nums">
            {metrics.peopleHelped.toLocaleString('pt-AO')}
          </p>
          <p className="text-xs text-blue-700 font-medium">Todas as 18 províncias elegíveis</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Pedidos ativos no mapa</p>
          <p className="text-3xl font-bold text-slate-950 tabular-nums">
            {metrics.activeCasesCount ?? helpRequests.length}
          </p>
          <p className="text-xs text-slate-600 tabular-nums">
            {metrics.resolvedCasesCount ?? 184} pedidos resolvidos
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Doações mobilizadas</p>
          <p className="text-3xl font-bold text-slate-950 tabular-nums">
            {formatCurrency(metrics.financialDonationsTotal, currentCurrency)}
          </p>
          <p className="text-xs text-slate-600 tabular-nums">
            {metrics.foodBasketsDelivered.toLocaleString('pt-AO')} kits e cestas entregues
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Voluntários e Pontos de Apoio</p>
          <p className="text-3xl font-bold text-slate-950 tabular-nums">
            {metrics.activeVolunteers}
          </p>
          <p className="text-xs text-slate-600 tabular-nums">
            {metrics.supportPointsCount ?? 5} pontos presenciais · {organizations.length} organizações
          </p>
        </div>
      </div>

      {/* Category Distribution + Verified Organizations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-950">Pedidos por Área Social</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Distribuição dos pedidos registados atualmente no MapaJuda.
            </p>
          </div>

          <div className="space-y-3">
            {categoryBreakdown.map((cat) => (
              <div key={cat.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">{cat.label}</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {cat.count} {cat.count === 1 ? 'pedido' : 'pedidos'}
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(cat.count > 0 ? 12 : 0, Math.round((cat.count / maxCount) * 100))}%`,
                      backgroundColor: cat.pinColor,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-950">Organizações Parceiras Verificadas</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Entidades locais que validam pedidos e coordenam entregas no terreno.
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {organizations.map((org) => (
              <div key={org.id} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-950 inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                    <span>{org.name}</span>
                  </h3>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {org.peopleHelpedCount.toLocaleString('pt-AO')} pessoas apoiadas
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{org.description}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {org.municipality}, {org.province}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" />
                    {org.phone}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* UN SDGs Alignment in Angola */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-950 inline-flex items-center gap-2">
              <Globe2 className="w-5 h-5 text-sky-700 shrink-0" />
              <span>ODS da ONU Cobertos pelo MapaJuda em Angola</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Alinhamento transparente das ações de ajuda social e solidariedade comunitária com a Agenda 2030.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-600 tabular-nums">
            {UN_SDGS_ANGOLA.length} Objetivos Ativos
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {UN_SDGS_ANGOLA.map((sdg) => (
            <div
              key={sdg.number}
              className="rounded-xl border border-slate-200 p-3.5 space-y-2 bg-slate-50/40"
            >
              <div className="flex items-center gap-2">
                <span
                  className="w-8 h-8 rounded-lg text-white font-extrabold text-xs flex items-center justify-center shrink-0 tabular-nums"
                  style={{ backgroundColor: sdg.color }}
                >
                  {sdg.number}
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-slate-500 tabular-nums">{sdg.code}</div>
                  <div className="text-xs font-bold text-slate-950 leading-tight">{sdg.title}</div>
                </div>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">{sdg.angolaImpact}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
