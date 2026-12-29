import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  Droplets,
  Zap,
  Phone,
  Lock,
  MapPin,
  AlertTriangle,
  ArrowRight,
  Building2,
} from 'lucide-react';
import type { HelpRequest, DistributionPoint, SocialCategory } from '../types';
import type { ReportChannel } from './HomeLandingSections';

interface PublicSafetyViewProps {
  initialChannel?: ReportChannel;
  sectionTitle?: string;
  sectionSubtitle?: string;
  safetyRequests: HelpRequest[];
  waterRequests: HelpRequest[];
  energyRequests: HelpRequest[];
  safetySupportPoints: DistributionPoint[];
  waterSupportPoints: DistributionPoint[];
  onOpenReportModal: (channel: ReportChannel) => void;
  onViewCategoryOnMap: (category: SocialCategory) => void;
  onOfferHelpToRequest: (request: HelpRequest) => void;
}

const ANGOLA_EMERGENCY_NUMBERS = [
  {
    number: '111',
    name: 'CISP — Centro Integrado de Segurança Pública',
    detail: 'Número único integrado de emergências policiais, médicas e proteção civil em Angola (24h)',
    highlight: true,
  },
  {
    number: '113',
    name: 'Polícia Nacional de Angola',
    detail: 'Assaltos, ocorrência criminal e patrulhamento imediato',
    highlight: false,
  },
  {
    number: '115',
    name: 'Bombeiros e Proteção Civil',
    detail: 'Incêndios, inundações, desabamentos e resgate urgente',
    highlight: false,
  },
  {
    number: '116',
    name: 'INEMA — Emergência Médica',
    detail: 'Ambulâncias, acidentes rodoviários e socorro clínico',
    highlight: false,
  },
  {
    number: '15015',
    name: 'Linha SOS Criança (INAC)',
    detail: 'Denúncia gratuita de abuso, abandono ou violência contra menores',
    highlight: false,
  },
  {
    number: '145',
    name: 'Apoio à Vítima',
    detail: 'Orientação confidencial em casos de violência doméstica',
    highlight: false,
  },
];

export const PublicSafetyView: React.FC<PublicSafetyViewProps> = ({
  initialChannel = 'seguranca',
  sectionTitle,
  sectionSubtitle,
  safetyRequests,
  waterRequests,
  energyRequests,
  safetySupportPoints,
  waterSupportPoints,
  onOpenReportModal,
  onViewCategoryOnMap,
  onOfferHelpToRequest,
}) => {
  const [activeChannel, setActiveChannel] = useState<ReportChannel>(initialChannel);

  useEffect(() => {
    setActiveChannel(initialChannel);
  }, [initialChannel]);

  const currentReports =
    activeChannel === 'seguranca'
      ? safetyRequests
      : activeChannel === 'agua'
      ? waterRequests
      : energyRequests;

  const channelMeta = {
    seguranca: {
      title: sectionTitle?.trim() || 'Painel de Denúncias — Segurança Pública (CISP 111)',
      subtitle:
        sectionSubtitle?.trim() ||
        'Apenas ocorrências de segurança pública, zonas perigosas, violência doméstica e proteção familiar (separado de água e luz).',
      buttonLabel: 'Nova Denúncia de Segurança',
      buttonClass: 'bg-blue-900 hover:bg-blue-950 text-white',
      labelColor: 'text-blue-800',
      labelName: 'Segurança Pública · CISP 111',
      emptyText: 'Nenhuma denúncia de segurança pública registada no momento.',
    },
    agua: {
      title: 'Painel de Denúncias — Água Potável e Saneamento',
      subtitle:
        'Apenas ocorrências de falta de água, rotura de condutas, chafarizes avariados e pedido de cisternas (separado de luz e segurança).',
      buttonLabel: 'Nova Denúncia de Água',
      buttonClass: 'bg-sky-700 hover:bg-sky-800 text-white',
      labelColor: 'text-sky-700',
      labelName: 'Água Potável · ODS 6',
      emptyText: 'Nenhuma denúncia de água registada no momento.',
    },
    energia: {
      title: 'Painel de Denúncias — Luz e Energia Elétrica',
      subtitle:
        'Apenas ocorrências de cortes de energia elétrica, postes apagados, transformadores/PT avariados e cabos caídos (separado de água e segurança).',
      buttonLabel: 'Nova Denúncia de Luz / Energia',
      buttonClass: 'bg-orange-600 hover:bg-orange-700 text-white',
      labelColor: 'text-orange-700',
      labelName: 'Luz / Energia Elétrica · ODS 7',
      emptyText: 'Nenhuma denúncia de energia elétrica registada no momento.',
    },
  }[activeChannel];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header + 3 Separated Panel Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className={`text-xs font-semibold ${channelMeta.labelColor}`}>
              Canais Separados de Denúncia Comunitária · Angola
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-950">{channelMeta.title}</h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              {channelMeta.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onOpenReportModal(activeChannel)}
              className={`inline-flex items-center gap-2 px-5 py-3.5 rounded-xl text-sm font-bold cursor-pointer whitespace-nowrap ${channelMeta.buttonClass}`}
            >
              {activeChannel === 'seguranca' && <ShieldAlert className="w-4 h-4" />}
              {activeChannel === 'agua' && <Droplets className="w-4 h-4" />}
              {activeChannel === 'energia' && <Zap className="w-4 h-4" />}
              <span>{channelMeta.buttonLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => onViewCategoryOnMap(activeChannel)}
              className="inline-flex items-center gap-2 px-4 py-3.5 rounded-xl text-sm font-semibold bg-slate-100 text-slate-800 hover:bg-slate-200 cursor-pointer whitespace-nowrap"
            >
              <MapPin className="w-4 h-4" />
              <span>Ver no Mapa</span>
            </button>
          </div>
        </div>

        {/* 3 Dedicated Unmixed Reporting Panels Switcher */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setActiveChannel('seguranca')}
            className={`text-left p-4 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
              activeChannel === 'seguranca'
                ? 'bg-blue-900 text-white border-blue-900'
                : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center gap-3">
              <ShieldAlert
                className={`w-5 h-5 shrink-0 ${
                  activeChannel === 'seguranca' ? 'text-blue-200' : 'text-blue-800'
                }`}
              />
              <div>
                <div className="text-sm font-bold">1. Segurança Pública</div>
                <div
                  className={`text-xs ${
                    activeChannel === 'seguranca' ? 'text-blue-100' : 'text-slate-500'
                  }`}
                >
                  CISP 111 · Assaltos e Proteção
                </div>
              </div>
            </div>
            <span className="text-sm font-extrabold tabular-nums">{safetyRequests.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveChannel('agua')}
            className={`text-left p-4 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
              activeChannel === 'agua'
                ? 'bg-sky-700 text-white border-sky-700'
                : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center gap-3">
              <Droplets
                className={`w-5 h-5 shrink-0 ${
                  activeChannel === 'agua' ? 'text-sky-100' : 'text-sky-700'
                }`}
              />
              <div>
                <div className="text-sm font-bold">2. Denúncias de Água</div>
                <div
                  className={`text-xs ${
                    activeChannel === 'agua' ? 'text-sky-100' : 'text-slate-500'
                  }`}
                >
                  Falta de água, roturas e chafarizes
                </div>
              </div>
            </div>
            <span className="text-sm font-extrabold tabular-nums">{waterRequests.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveChannel('energia')}
            className={`text-left p-4 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
              activeChannel === 'energia'
                ? 'bg-orange-600 text-white border-orange-600'
                : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center gap-3">
              <Zap
                className={`w-5 h-5 shrink-0 ${
                  activeChannel === 'energia' ? 'text-orange-100' : 'text-orange-600'
                }`}
              />
              <div>
                <div className="text-sm font-bold">3. Denúncias de Luz</div>
                <div
                  className={`text-xs ${
                    activeChannel === 'energia' ? 'text-orange-100' : 'text-slate-500'
                  }`}
                >
                  Cortes de energia, PT e postes apagados
                </div>
              </div>
            </div>
            <span className="text-sm font-extrabold tabular-nums">{energyRequests.length}</span>
          </button>
        </div>
      </div>

      {/* Real Emergency Quick-Dial Strip for Angola — Featuring CISP 111 */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold text-slate-950">
            Números Oficiais de Emergência em Angola (Toque para ligar)
          </h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Em qualquer situação de perigo imediato, ligue diretamente ao <strong>111 — CISP (Centro Integrado de Segurança Pública)</strong> ou ao serviço específico abaixo.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {ANGOLA_EMERGENCY_NUMBERS.map((item) => (
            <a
              key={item.number}
              href={`tel:${item.number}`}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors group ${
                item.highlight
                  ? 'bg-blue-950 text-white border-blue-950 hover:bg-blue-900'
                  : 'bg-white text-slate-950 border-slate-200 hover:border-blue-400'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span
                    className={`text-2xl font-extrabold tabular-nums ${
                      item.highlight ? 'text-white' : 'text-blue-900'
                    }`}
                  >
                    {item.number}
                  </span>
                  <Phone
                    className={`w-4 h-4 group-hover:scale-110 transition-transform ${
                      item.highlight ? 'text-blue-300' : 'text-blue-700'
                    }`}
                  />
                </div>
                <h3
                  className={`text-xs font-bold leading-snug ${
                    item.highlight ? 'text-white' : 'text-slate-950'
                  }`}
                >
                  {item.name}
                </h3>
              </div>
              <p
                className={`text-[11px] leading-relaxed ${
                  item.highlight ? 'text-blue-100' : 'text-slate-600'
                }`}
              >
                {item.detail}
              </p>
            </a>
          ))}
        </div>
      </section>

      {/* Active Unmixed Reports Feed + Relevant Support Points */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-950">
              Registos Ativos neste Painel ({currentReports.length})
            </h2>
            <button
              type="button"
              onClick={() => onOpenReportModal(activeChannel)}
              className={`text-xs font-semibold hover:underline cursor-pointer ${channelMeta.labelColor}`}
            >
              + {channelMeta.buttonLabel}
            </button>
          </div>

          {currentReports.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900">{channelMeta.emptyText}</p>
              <p className="text-xs text-slate-600">
                Use o botão acima para publicar um alerta neste canal específico.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {currentReports.map((req) => (
                <article
                  key={req.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5"
                >
                  <div>
                    <h3 className="text-base font-bold text-slate-950">{req.safeDisplayName}</h3>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 mt-0.5">
                      <span className={`font-semibold ${channelMeta.labelColor}`}>
                        {channelMeta.labelName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {req.neighborhood}, {req.municipality} ({req.province})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-slate-600">
                        <Lock className="w-3 h-3" /> Identidade protegida
                      </span>
                    </div>
                  </div>

                  {req.notes && (
                    <p className="text-sm text-slate-700 leading-relaxed">{req.notes}</p>
                  )}

                  <div className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-900">Ocorrência: </span>
                    {req.needs.join(' · ')}
                  </div>

                  <div className="pt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOfferHelpToRequest(req)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${channelMeta.buttonClass}`}
                    >
                      Apoiar / Encaminhar
                    </button>
                    <button
                      type="button"
                      onClick={() => onViewCategoryOnMap(activeChannel)}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-800 hover:bg-slate-200 cursor-pointer"
                    >
                      <span>Ver zona no mapa</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Right: Channel-Matched Support Points & Privacy Guarantee */}
        <aside className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-950 flex items-center gap-2">
              <Building2 className={`w-4 h-4 ${channelMeta.labelColor}`} />
              <span>
                {activeChannel === 'agua'
                  ? 'Chafarizes e Pontos de Água Gratuitos'
                  : activeChannel === 'energia'
                  ? 'Apoio Comunitário em Iluminação e Energia'
                  : 'Centros de Apoio à Vítima e Proteção'}
              </span>
            </h2>

            {(activeChannel === 'agua' ? waterSupportPoints : safetySupportPoints).map((pt) => (
              <div
                key={pt.id}
                className="pt-3 border-t border-slate-100 first:border-t-0 first:pt-0 space-y-1.5"
              >
                <h3 className="text-sm font-bold text-slate-950">{pt.name}</h3>
                <p className="text-xs text-slate-600">{pt.supportType}</p>
                <p className="text-xs text-slate-500">
                  {pt.municipality}, {pt.province} · {pt.operatingHours}
                </p>
                <p className={`text-xs font-semibold ${channelMeta.labelColor}`}>
                  Contacto: {pt.contactPhone}
                </p>
              </div>
            ))}
          </div>

          <div className="bg-slate-900 text-white rounded-2xl p-5 space-y-2.5">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Canais separados e privacidade garantida</span>
            </h3>
            <ul className="text-xs text-slate-300 space-y-1.5 leading-relaxed list-disc pl-4">
              <li>
                Denúncias de <strong>Segurança Pública (CISP 111)</strong>, <strong>Água</strong> e{' '}
                <strong>Luz/Energia</strong> ficam sempre em painéis separados para facilitar a resposta.
              </li>
              <li>Não pedimos documentos pessoais nem criação de conta para enviar um alerta.</li>
              <li>
                A localização no mapa é aproximada num raio de ~600 metros para nunca expor residências.
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
};
