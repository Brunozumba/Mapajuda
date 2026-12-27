import React, { useState } from 'react';
import {
  X,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LocateFixed,
  ShieldCheck,
} from 'lucide-react';
import type { HelpRequest, SocialCategory, UrgencyLevel } from '../types';
import { SOCIAL_CATEGORIES, getCategoryMeta } from '../services/categories';
import { REGIONS_ANGOLA, getMunicipalitiesForProvince } from '../services/territory';

interface HelpRequestWizardProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (
    request: Partial<HelpRequest> & { contactPhone?: string }
  ) => Promise<string | void> | string | void;
  onOpenLegalDoc?: (doc: 'privacy' | 'terms') => void;
}

export const HelpRequestWizard: React.FC<HelpRequestWizardProps> = ({
  isOpen,
  onClose,
  onSubmit,
  onOpenLegalDoc,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [category, setCategory] = useState<SocialCategory>('alimentacao');
  const [selectedNeeds, setSelectedNeeds] = useState<string[]>(['Cesta básica', 'Arroz e feijão']);
  const [urgency, setUrgency] = useState<UrgencyLevel>('urgent');

  const [province, setProvince] = useState('Luanda');
  const [municipality, setMunicipality] = useState('Cazenga');
  const [neighborhood, setNeighborhood] = useState('');
  const [householdTotal, setHouseholdTotal] = useState(4);
  const [childrenCount, setChildrenCount] = useState(2);
  const [elderlyCount, setElderlyCount] = useState(0);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsFeedback, setGpsFeedback] = useState<string | null>(null);

  const [isAnonymous, setIsAnonymous] = useState(true);
  const [safeName, setSafeName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [generatedPin, setGeneratedPin] = useState<string | null>(null);

  if (!isOpen) return null;

  const currentCatMeta = getCategoryMeta(category);
  const municipalities = getMunicipalitiesForProvince(province);

  const handleSelectCategory = (nextCat: SocialCategory) => {
    setCategory(nextCat);
    const meta = getCategoryMeta(nextCat);
    setSelectedNeeds(meta.sampleNeeds.slice(0, 2));
  };

  const toggleNeed = (need: string) => {
    setSelectedNeeds((prev) =>
      prev.includes(need) ? prev.filter((item) => item !== need) : [...prev, need]
    );
  };

  const handleProvinceChange = (nextProvince: string) => {
    setProvince(nextProvince);
    const list = getMunicipalitiesForProvince(nextProvince);
    setMunicipality(list[0] || nextProvince);
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setGpsFeedback('GPS indisponível. Escolha apenas a província e o bairro.');
      return;
    }
    setGpsFeedback('A obter localização aproximada...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsFeedback('Localização obtida (será aproximada por segurança).');
      },
      () => {
        setGpsFeedback('Não foi possível usar o GPS. Pode continuar normalmente.');
      },
      { timeout: 8000 }
    );
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const region = REGIONS_ANGOLA.find((r) => r.name === province) || REGIONS_ANGOLA[0];
      const lat = gpsCoords?.lat ?? region.centerLat;
      const lng = gpsCoords?.lng ?? region.centerLng;
      const displayNeighborhood = neighborhood.trim() || municipality;
      const safeDisplayName =
        !isAnonymous && safeName.trim()
          ? `${safeName.trim()} — ${displayNeighborhood}`
          : '';

      const pin = await onSubmit({
        category,
        beneficiaryType: householdTotal > 1 ? 'family' : 'self',
        safeDisplayName,
        isAnonymous,
        householdTotal,
        childrenCount,
        elderlyCount,
        urgency,
        needs: selectedNeeds.length > 0 ? selectedNeeds : [currentCatMeta.label],
        notes: notes.trim(),
        country: 'Angola',
        province,
        municipality,
        neighborhood: displayNeighborhood,
        lat,
        lng,
        contactPhone: isAnonymous ? '' : contactPhone.trim(),
      });
      if (typeof pin === 'string' && pin) {
        setGeneratedPin(pin);
      }
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseAndReset = () => {
    setStep(1);
    setSubmitted(false);
    setGeneratedPin(null);
    setIsAnonymous(true);
    setNeighborhood('');
    setSafeName('');
    setContactPhone('');
    setNotes('');
    setGpsCoords(null);
    setGpsFeedback(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-xl w-full overflow-hidden">
        {/* Clean Header */}
        <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-950">
              {submitted ? 'Pedido enviado com sucesso' : 'Pedir Ajuda no MapaJuda'}
            </h2>
            {!submitted && (
              <p className="text-xs text-slate-500">
                Passo {step} de 3 ·{' '}
                {step === 1 && 'Escolha o tipo de ajuda que precisa'}
                {step === 2 && 'Diga em que zona de Angola está'}
                {step === 3 && 'Contacto seguro para receber apoio'}
              </p>
            )}
          </div>

          <button
            type="button"
            aria-label="Fechar formulário"
            onClick={handleCloseAndReset}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Simple Progress Bar */}
        {!submitted && (
          <div className="h-1 w-full bg-slate-100">
            <div
              className="h-full bg-red-600 transition-all duration-200"
              style={{ width: `${(step / 3) * 100}%` }}
            />
          </div>
        )}

        <div className="p-6">
          {submitted ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-14 h-14 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-slate-950">
                  O seu pedido já aparece no mapa de Angola
                </h3>
                <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                  Voluntários e organizações da sua província já conseguem ver a área aproximada (~600m) e mobilizar apoio com segurança.
                </p>
                {generatedPin && (
                  <div className="inline-block bg-slate-950 text-white rounded-xl px-4 py-3 mt-2 text-left">
                    <div className="text-[11px] text-slate-300">
                      Seu código/PIN local (sem precisar de login):
                    </div>
                    <div className="text-lg font-extrabold tracking-wider text-blue-400 tabular-nums">
                      {generatedPin}
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">
                      Guarde este PIN para confirmar no mapa quando receber ajuda.
                    </div>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleCloseAndReset}
                className="px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
              >
                Ver no mapa
              </button>
            </div>
          ) : (
            <form onSubmit={handleFinalSubmit} className="space-y-5">
              {/* STEP 1: Problem Type & Urgency */}
              {step === 1 && (
                <div className="space-y-5">
                  <div>
                    <label className="block text-sm font-semibold text-slate-900 mb-2.5">
                      1. Qual é o problema ou necessidade principal?
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {SOCIAL_CATEGORIES.map((cat) => {
                        const active = category === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => handleSelectCategory(cat.id)}
                            className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                              active
                                ? 'border-slate-950 bg-slate-50 ring-1 ring-slate-950'
                                : 'border-slate-200 hover:border-slate-300 bg-white'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: cat.pinColor }}
                                aria-hidden="true"
                              />
                              <span className="text-sm font-semibold text-slate-900">
                                {cat.label}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-1 line-clamp-1">
                              {cat.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-slate-900 mb-2">
                      O que faz mais falta agora?
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {currentCatMeta.sampleNeeds.map((item) => {
                        const active = selectedNeeds.includes(item);
                        return (
                          <button
                            key={item}
                            type="button"
                            onClick={() => toggleNeed(item)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {item}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-slate-900 mb-2">
                      Qual é a urgência?
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'urgent' as UrgencyLevel, label: 'Hoje (Urgente)' },
                        { id: 'high' as UrgencyLevel, label: 'Esta semana' },
                        { id: 'normal' as UrgencyLevel, label: 'Pode aguardar' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setUrgency(opt.id)}
                          className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                            urgency === opt.id
                              ? 'bg-red-600 text-white border-red-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2: Location & Household */}
              {step === 2 && (
                <div className="space-y-4">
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
                      Bairro ou zona (sem número de porta)
                    </label>
                    <input
                      type="text"
                      value={neighborhood}
                      onChange={(e) => setNeighborhood(e.target.value)}
                      placeholder="Ex: Tala Hady, Zango 3, Rocha Pinto, Compão..."
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <span className="text-xs text-slate-600">
                      {gpsFeedback || 'Quer marcar a sua zona automaticamente?'}
                    </span>
                    <button
                      type="button"
                      onClick={handleLocateMe}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 cursor-pointer"
                    >
                      <LocateFixed className="w-3.5 h-3.5 text-blue-700" />
                      <span>Usar GPS</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Pessoas no total
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={householdTotal}
                        onChange={(e) => setHouseholdTotal(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Crianças
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={childrenCount}
                        onChange={(e) => setChildrenCount(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Idosos
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={elderlyCount}
                        onChange={(e) => setElderlyCount(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: Free Privacy Choice (Anonymous or Identified) */}
              {step === 3 && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-800">
                      Como prefere publicar este pedido? (A escolha é sua)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setIsAnonymous(true)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          isAnonymous
                            ? 'border-slate-950 bg-slate-950 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold">100% Anónimo</div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            isAnonymous ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          Sem nome nem telefone · recebe PIN local
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsAnonymous(false)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          !isAnonymous
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold">Identificar-me</div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            !isAnonymous ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          Deixar nome/contacto (número oculto ao público)
                        </div>
                      </button>
                    </div>
                  </div>

                  {!isAnonymous && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Primeiro nome ou apelido (opcional)
                        </label>
                        <input
                          type="text"
                          value={safeName}
                          onChange={(e) => setSafeName(e.target.value)}
                          placeholder="Ex: Maria M."
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Telefone ou WhatsApp (protegido)
                        </label>
                        <input
                          type="tel"
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          placeholder="Ex: 923 456 789"
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Explique brevemente a situação (opcional)
                    </label>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ex: Temos 2 crianças pequenas e falta água e comida esta semana."
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="flex items-start gap-2.5 bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-900">
                    <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <p>
                      Não precisa de criar conta nem fazer login. A sua morada exata nunca aparece no mapa (mostramos apenas um raio aproximado de ~600m).
                    </p>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Ao publicar, confirmas que não estás a expor rostos, dados privados de terceiros (BI/morada) ou informações falsas, conforme os{' '}
                    <button
                      type="button"
                      onClick={() => onOpenLegalDoc?.('terms')}
                      className="font-semibold text-slate-700 underline hover:text-slate-950 cursor-pointer"
                    >
                      Termos de Uso
                    </button>
                    .
                  </p>
                </div>
              )}

              {/* Wizard Footer Navigation */}
              <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={() => setStep((prev) => (prev - 1) as 1 | 2 | 3)}
                    className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Voltar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCloseAndReset}
                    className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}

                {step < 3 ? (
                  <button
                    type="button"
                    onClick={() => setStep((prev) => (prev + 1) as 1 | 2 | 3)}
                    className="inline-flex items-center gap-1 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 cursor-pointer"
                  >
                    <span>Continuar</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'A enviar...' : 'Publicar Pedido de Ajuda'}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
