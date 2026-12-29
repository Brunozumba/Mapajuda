import React, { useState } from 'react';
import {
  X,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LocateFixed,
  ShieldCheck,
  ImagePlus,
  Film,
  Trash2,
} from 'lucide-react';
import type { HelpRequest, MediaAttachment, SocialCategory, UrgencyLevel } from '../types';
import { SOCIAL_CATEGORIES, getCategoryMeta } from '../services/categories';
import { REGIONS_ANGOLA, getMunicipalitiesForProvince } from '../services/territory';
import { prepareOptionalMediaAttachment } from '../utils/imagePrivacy';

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
  const [mediaAttachments, setMediaAttachments] = useState<MediaAttachment[]>([]);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [processingMedia, setProcessingMedia] = useState(false);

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

  const handleMediaFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 3 - mediaAttachments.length);
    if (remainingSlots === 0) {
      setMediaError('Limite máximo de 3 ficheiros (fotos ou vídeos) por pedido.');
      return;
    }

    setMediaError(null);
    setProcessingMedia(true);
    try {
      const added: MediaAttachment[] = [];
      for (const file of files.slice(0, remainingSlots)) {
        const attachment = await prepareOptionalMediaAttachment(file);
        added.push(attachment);
      }
      setMediaAttachments((prev) => [...prev, ...added].slice(0, 3));
    } catch (err) {
      setMediaError((err as Error).message || 'Não foi possível anexar o ficheiro.');
    } finally {
      setProcessingMedia(false);
    }
  };

  const removeMedia = (id: string) => {
    setMediaAttachments((prev) => prev.filter((m) => m.id !== id));
    setMediaError(null);
  };

  const handleFinalSubmit = async () => {
    if (step !== 3 || submitting || processingMedia) return;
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
        mediaAttachments: mediaAttachments.length > 0 ? mediaAttachments : undefined,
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
    setMediaAttachments([]);
    setMediaError(null);
    setGpsCoords(null);
    setGpsFeedback(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-lg w-full overflow-hidden my-4">
        {/* Compact Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-lg font-bold text-slate-950">
              {submitted ? 'Pedido enviado com sucesso' : 'Pedir Ajuda no MapaJuda'}
            </h2>
            {!submitted && (
              <p className="text-xs text-slate-500">
                Passo {step} de 3 ·{' '}
                {step === 1 && 'Tipo de ajuda e urgência'}
                {step === 2 && 'Zona em Angola e agregado familiar'}
                {step === 3 && 'Fotos/vídeos, contacto e privacidade (tudo opcional)'}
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

        {/* 3-Step Progress Bar */}
        {!submitted && (
          <div className="h-1 w-full bg-slate-100">
            <div
              className="h-full bg-red-600 transition-all duration-200"
              style={{ width: `${(step / 3) * 100}%` }}
            />
          </div>
        )}

        <div className="p-5 max-h-[78vh] overflow-y-auto">
          {submitted ? (
            <div className="text-center py-5 space-y-4">
              <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-bold text-slate-950">
                  O seu pedido já aparece no mapa de Angola
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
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
            <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
              {/* STEP 1: Compact Category Grid, Needs & Urgency */}
              {step === 1 && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-2">
                      1. Qual é a necessidade principal?
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {SOCIAL_CATEGORIES.map((cat) => {
                        const active = category === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => handleSelectCategory(cat.id)}
                            className={`text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
                              active
                                ? 'border-slate-950 bg-slate-950 text-white'
                                : 'border-slate-200 hover:border-slate-300 bg-white text-slate-800'
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: cat.pinColor }}
                              aria-hidden="true"
                            />
                            <span className="text-xs font-semibold truncate">{cat.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1.5">
                      O que faz mais falta agora?
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {currentCatMeta.sampleNeeds.map((item) => {
                        const active = selectedNeeds.includes(item);
                        return (
                          <button
                            key={item}
                            type="button"
                            onClick={() => toggleNeed(item)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-blue-700 text-white'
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
                    <label className="block text-xs font-bold text-slate-800 mb-1.5">
                      Urgência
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
                          className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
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
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Província *
                      </label>
                      <select
                        value={province}
                        onChange={(e) => handleProvinceChange(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {municipalities.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-8">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Bairro ou referência (sem n.º de porta)
                      </label>
                      <input
                        type="text"
                        value={neighborhood}
                        onChange={(e) => setNeighborhood(e.target.value)}
                        placeholder="Ex: Tala Hady, Zango 3, Compão..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <button
                        type="button"
                        onClick={handleLocateMe}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 border border-slate-200 text-slate-800 hover:bg-slate-200 cursor-pointer"
                      >
                        <LocateFixed className="w-3.5 h-3.5 text-blue-700" />
                        <span>Usar GPS</span>
                      </button>
                    </div>
                  </div>

                  {gpsFeedback && <p className="text-xs text-blue-700">{gpsFeedback}</p>}

                  <div className="grid grid-cols-3 gap-2.5 pt-1">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Pessoas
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

              {/* STEP 3: Optional Media (Photos/Videos), Optional Contact, Privacy */}
              {step === 3 && (
                <div className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-800">
                      Privacidade (a escolha é sua)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setIsAnonymous(true)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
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
                          Sem nome nem telefone · gera PIN
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsAnonymous(false)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          !isAnonymous
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold">Deixar contacto (opcional)</div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            !isAnonymous ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          Nome/telefone protegidos no mapa
                        </div>
                      </button>
                    </div>
                  </div>

                  {!isAnonymous && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={safeName}
                        onChange={(e) => setSafeName(e.target.value)}
                        placeholder="Primeiro nome (opcional)"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <input
                        type="tel"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="Telefone / WhatsApp (opcional)"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nota curta sobre a situação (opcional)
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ex: Temos 2 crianças pequenas e precisamos de apoio esta semana."
                      className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  {/* Optional Photos or Videos Uploader */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-800">
                          Fotos ou vídeos curtos (opcional · até 3)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Metadados EXIF/GPS removidos das fotos. Não exponha rostos nem BI.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-800 cursor-pointer shrink-0">
                        <ImagePlus className="w-3.5 h-3.5 text-blue-700" />
                        <span>{processingMedia ? 'A preparar...' : 'Anexar'}</span>
                        <input
                          type="file"
                          multiple
                          accept="image/*,video/mp4,video/webm,video/quicktime"
                          onChange={handleMediaFileChange}
                          disabled={processingMedia || mediaAttachments.length >= 3}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {mediaError && <p className="text-[11px] font-medium text-red-700">{mediaError}</p>}

                    {mediaAttachments.length > 0 && (
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        {mediaAttachments.map((item) => (
                          <div
                            key={item.id}
                            className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-900 aspect-video"
                          >
                            {item.type === 'image' ? (
                              <img
                                src={item.dataUrl}
                                alt="Pré-visualização do anexo"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center text-white text-[10px] gap-1 p-1 text-center">
                                <Film className="w-4 h-4 text-blue-400" />
                                <span className="truncate max-w-full">
                                  {item.fileName || 'Vídeo'}
                                </span>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => removeMedia(item.id)}
                              aria-label="Remover anexo"
                              className="absolute top-1 right-1 p-1 rounded-md bg-slate-950/75 text-white hover:bg-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-xl p-2.5 text-[11px] text-blue-900">
                    <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <p>
                      Sem login obrigatório. Raio aproximado (~600m) no mapa.{' '}
                      <button
                        type="button"
                        onClick={() => onOpenLegalDoc?.('terms')}
                        className="font-semibold underline hover:text-slate-950 cursor-pointer"
                      >
                        Termos de Uso
                      </button>
                    </p>
                  </div>
                </div>
              )}

              {/* Wizard Footer Navigation */}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={() => setStep((prev) => (prev - 1) as 1 | 2 | 3)}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Voltar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCloseAndReset}
                    className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}

                {step < 3 ? (
                  <button
                    key="wizard-next-step"
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setStep((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : prev));
                    }}
                    className="inline-flex items-center gap-1 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 cursor-pointer"
                  >
                    <span>Continuar</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    key="wizard-publish-request"
                    type="button"
                    onClick={handleFinalSubmit}
                    disabled={submitting || processingMedia}
                    className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'A enviar...' : 'Publicar Pedido'}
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
