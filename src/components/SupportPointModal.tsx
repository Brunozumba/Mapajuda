import React, { useState } from 'react';
import { X, MapPin, CheckCircle2 } from 'lucide-react';
import type { DistributionPoint, SocialCategory } from '../types';
import { SOCIAL_CATEGORIES } from '../services/categories';
import { REGIONS_ANGOLA, getMunicipalitiesForProvince } from '../services/territory';

interface SupportPointModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (point: Partial<DistributionPoint>) => Promise<void> | void;
}

export const SupportPointModal: React.FC<SupportPointModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [category, setCategory] = useState<SocialCategory>('alimentacao');
  const [province, setProvince] = useState('Luanda');
  const [municipality, setMunicipality] = useState('Cazenga');
  const [addressApprox, setAddressApprox] = useState('');
  const [daysOfWeek, setDaysOfWeek] = useState('Segunda a Sábado');
  const [operatingHours, setOperatingHours] = useState('08:30 - 15:30');
  const [supportType, setSupportType] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  if (!isOpen) return null;

  const municipalities = getMunicipalitiesForProvince(province);

  const handleProvinceChange = (nextProvince: string) => {
    setProvince(nextProvince);
    const nextList = getMunicipalitiesForProvince(nextProvince);
    setMunicipality(nextList[0] || nextProvince);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !supportType.trim()) return;
    setSubmitting(true);
    try {
      const region = REGIONS_ANGOLA.find((r) => r.name === province) || REGIONS_ANGOLA[0];
      await onSubmit({
        name: name.trim(),
        organizationName: organizationName.trim() || 'Iniciativa Comunitária',
        category,
        province,
        municipality,
        addressApprox: addressApprox.trim() || `${municipality}, ${province}`,
        lat: region.centerLat + (Math.random() - 0.5) * 0.02,
        lng: region.centerLng + (Math.random() - 0.5) * 0.02,
        daysOfWeek,
        operatingHours,
        supportType: supportType.trim(),
        contactPhone: contactPhone.trim() || '+244 923 000 000',
        instructions: 'Atendimento gratuito e aberto à comunidade.',
      });
      setDone(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    setDone(false);
    setName('');
    setOrganizationName('');
    setAddressApprox('');
    setSupportType('');
    setContactPhone('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-950">Registar Ponto de Apoio Gratuito</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cozinha solidária, chafariz, posto de saúde, abrigo ou balcão comunitário.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Fechar janela"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {done ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-slate-950">Ponto de apoio publicado no mapa!</h3>
                <p className="text-sm text-slate-600">
                  As famílias da zona já conseguem encontrar este local e ver os horários de atendimento.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
              >
                Voltar ao mapa
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome do local *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Cozinha Solidária do Bairro Popular"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tipo de apoio *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SocialCategory)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {SOCIAL_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quem organiza
                  </label>
                  <input
                    type="text"
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder="Ex: Igreja, Associação ou Vizinhos"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Província *
                  </label>
                  <select
                    value={province}
                    onChange={(e) => handleProvinceChange(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {REGIONS_ANGOLA.map((r) => (
                      <option key={r.id} value={r.name}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Município *
                  </label>
                  <select
                    value={municipality}
                    onChange={(e) => setMunicipality(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {municipalities.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  O que é oferecido gratuitamente? *
                </label>
                <input
                  type="text"
                  required
                  value={supportType}
                  onChange={(e) => setSupportType(e.target.value)}
                  placeholder="Ex: Sopa quente, água filtrada, medicação ou explicações"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ponto de referência / Bairro
                  </label>
                  <input
                    type="text"
                    value={addressApprox}
                    onChange={(e) => setAddressApprox(e.target.value)}
                    placeholder="Ex: Junto à escola nº 1024"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+244 923 000 000"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Dias</label>
                  <input
                    type="text"
                    value={daysOfWeek}
                    onChange={(e) => setDaysOfWeek(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Horário</label>
                  <input
                    type="text"
                    value={operatingHours}
                    onChange={(e) => setOperatingHours(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                >
                  <MapPin className="w-4 h-4" />
                  <span>{submitting ? 'A publicar...' : 'Publicar no Mapa'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
