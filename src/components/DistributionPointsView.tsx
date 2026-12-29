import React, { useState } from 'react';
import { Search, MapPin, Clock, Phone, Navigation, Plus } from 'lucide-react';
import type { DistributionPoint, SocialCategory } from '../types';
import { REGIONS_ANGOLA } from '../services/territory';
import { SOCIAL_CATEGORIES, getCategoryMeta } from '../services/categories';

interface DistributionPointsViewProps {
  distributionPoints: DistributionPoint[];
  sectionTitle?: string;
  sectionSubtitle?: string;
  onOpenMapLocation: (point: DistributionPoint) => void;
  onOpenSupportPointModal?: () => void;
}

export const DistributionPointsView: React.FC<DistributionPointsViewProps> = ({
  distributionPoints = [],
  sectionTitle,
  sectionSubtitle,
  onOpenMapLocation,
  onOpenSupportPointModal,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedProvince, setSelectedProvince] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState<SocialCategory | 'all'>('all');

  const filteredPoints = distributionPoints.filter((point) => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      point.name.toLowerCase().includes(q) ||
      point.organizationName.toLowerCase().includes(q) ||
      point.municipality.toLowerCase().includes(q) ||
      point.supportType.toLowerCase().includes(q);

    const matchesProvince =
      selectedProvince === 'all' ||
      point.province.toLowerCase() === selectedProvince.toLowerCase();

    const matchesCategory =
      selectedCategory === 'all' || point.category === selectedCategory;

    return matchesSearch && matchesProvince && matchesCategory;
  });

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-950">
            {sectionTitle?.trim() || 'Pontos de Apoio Gratuito em Angola'}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            {sectionSubtitle?.trim() ||
              'Cozinhas comunitárias, pontos de água potável, postos de saúde, bancos escolares e apoio documental abertos à comunidade.'}
          </p>
        </div>

        {onOpenSupportPointModal && (
          <button
            type="button"
            onClick={onOpenSupportPointModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-700 text-white hover:bg-blue-800 transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Registar Novo Ponto</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="relative md:col-span-6">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Pesquisar por bairro, serviço ou nome do local..."
              className="w-full pl-10 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedProvince}
              onChange={(e) => setSelectedProvince(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">Todas as Províncias</option>
              {REGIONS_ANGOLA.map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as SocialCategory | 'all')}
              className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">Todas as áreas sociais</option>
              {SOCIAL_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Points Grid */}
      {filteredPoints.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <p className="text-base font-semibold text-slate-900">Nenhum ponto encontrado</p>
          <p className="text-sm text-slate-600">
            Altere a província ou área social para ver mais locais de atendimento gratuito.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredPoints.map((point) => {
            const meta = getCategoryMeta(point.category);
            return (
              <article
                key={point.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-950 leading-snug">
                      {point.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 mt-1">
                      <span className={`font-semibold ${meta.textColor}`}>{meta.shortLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {point.municipality}, {point.province}
                      </span>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">{point.supportType}</p>

                  <div className="space-y-1.5 text-xs text-slate-600 pt-1">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <span>{point.addressApprox}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>
                        {point.daysOfWeek} · {point.operatingHours}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{point.contactPhone}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenMapLocation(point)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Ver no Mapa</span>
                  </button>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${point.lat},${point.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Rota</span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
