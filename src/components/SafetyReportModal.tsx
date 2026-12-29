import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldAlert,
  Droplets,
  Zap,
  Phone,
  Lock,
  LocateFixed,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Film,
  Trash2,
} from 'lucide-react';
import type { HelpRequest, MediaAttachment, UrgencyLevel } from '../types';
import type { ReportChannel } from './HomeLandingSections';
import { REGIONS_ANGOLA, getMunicipalitiesForProvince } from '../services/territory';
import { prepareOptionalMediaAttachment } from '../utils/imagePrivacy';

interface SafetyReportModalProps {
  isOpen: boolean;
  initialChannel?: ReportChannel;
  onClose: () => void;
  onSubmit: (
    report: Partial<HelpRequest> & { contactPhone?: string }
  ) => Promise<string | void> | string | void;
  onOpenLegalDoc?: (doc: 'privacy' | 'terms') => void;
}

const CHANNEL_CONFIG: Record<
  ReportChannel,
  {
    tabLabel: string;
    title: string;
    subtitle: string;
    prefixTitle: string;
    placeholder: string;
    buttonLabel: string;
    accentBg: string;
    accentHover: string;
    accentRing: string;
    accentText: string;
    reportTypes: string[];
  }
> = {
  seguranca: {
    tabLabel: 'Segurança Pública (CISP 111)',
    title: 'Denúncia de Segurança Pública',
    subtitle: 'Registe zonas de assaltos, violência doméstica ou emergências policiais com anonimato garantido.',
    prefixTitle: 'Alerta de Segurança',
    placeholder: 'Ex: Assaltos frequentes ao final da tarde perto da passadeira; pedido de patrulhamento na zona.',
    buttonLabel: 'Enviar Denúncia de Segurança',
    accentBg: 'bg-blue-900',
    accentHover: 'hover:bg-blue-950',
    accentRing: 'focus:ring-blue-800',
    accentText: 'text-blue-800',
    reportTypes: [
      'Alerta de assaltos / zona perigosa',
      'Violência doméstica / proteção familiar',
      'Proteção de crianças (SOS 15015)',
      'Burla, extorsão ou vandalismo',
      'Pedido de patrulhamento / CISP 111',
    ],
  },
  agua: {
    tabLabel: 'Água Potável',
    title: 'Denúncia de Água e Saneamento',
    subtitle: 'Reportar falta de água no bairro, roturas de condutas, chafarizes avariados ou fuga de água.',
    prefixTitle: 'Denúncia de Água',
    placeholder: 'Ex: Conduta principal rebentada há 3 dias na rua do mercado ou chafariz comunitário sem água.',
    buttonLabel: 'Enviar Denúncia de Água',
    accentBg: 'bg-sky-700',
    accentHover: 'hover:bg-sky-800',
    accentRing: 'focus:ring-sky-700',
    accentText: 'text-sky-700',
    reportTypes: [
      'Falta de abastecimento de água',
      'Rotura de conduta / fuga de água',
      'Chafariz comunitário avariado',
      'Necessidade urgente de cisterna comunitária',
      'Saneamento ou vala de drenagem entupida',
    ],
  },
  energia: {
    tabLabel: 'Luz / Energia Elétrica',
    title: 'Denúncia de Luz e Energia Elétrica',
    subtitle: 'Reportar postes de iluminação pública apagados, cortes prolongados de energia, PT avariado ou fios caídos.',
    prefixTitle: 'Denúncia de Luz',
    placeholder: 'Ex: Postes apagados em toda a avenida principal ou transformador avariado há 48 horas.',
    buttonLabel: 'Enviar Denúncia de Luz',
    accentBg: 'bg-orange-600',
    accentHover: 'hover:bg-orange-700',
    accentRing: 'focus:ring-orange-600',
    accentText: 'text-orange-700',
    reportTypes: [
      'Corte prolongado de energia elétrica',
      'Postes de iluminação pública apagados',
      'Transformador ou PT avariado',
      'Fios elétricos caídos / risco de choque',
      'Oscilação grave de tensão na rede',
    ],
  },
};

export const SafetyReportModal: React.FC<SafetyReportModalProps> = ({
  isOpen,
  initialChannel = 'seguranca',
  onClose,
  onSubmit,
  onOpenLegalDoc,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [channel, setChannel] = useState<ReportChannel>(initialChannel);
  const [reportType, setReportType] = useState<string>(CHANNEL_CONFIG[initialChannel].reportTypes[0]);
  const [urgency, setUrgency] = useState<UrgencyLevel>('urgent');
  const [province, setProvince] = useState('Luanda');
  const [municipality, setMunicipality] = useState('Belas');
  const [neighborhood, setNeighborhood] = useState('');
  const [notes, setNotes] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [reporterName, setReporterName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [mediaAttachments, setMediaAttachments] = useState<MediaAttachment[]>([]);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [processingMedia, setProcessingMedia] = useState(false);

  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsNote, setGpsNote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [generatedPin, setGeneratedPin] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setChannel(initialChannel);
      setReportType(CHANNEL_CONFIG[initialChannel].reportTypes[0]);
    }
  }, [isOpen, initialChannel]);

  if (!isOpen) return null;

  const cfg = CHANNEL_CONFIG[channel];
  const municipalities = getMunicipalitiesForProvince(province);

  const handleChannelSwitch = (next: ReportChannel) => {
    setChannel(next);
    setReportType(CHANNEL_CONFIG[next].reportTypes[0]);
  };

  const handleProvinceChange = (nextProvince: string) => {
    setProvince(nextProvince);
    const list = getMunicipalitiesForProvince(nextProvince);
    setMunicipality(list[0] || nextProvince);
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsNote('GPS indisponível. Indique apenas o bairro.');
      return;
    }
    setGpsNote('A obter zona aproximada...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsNote('Zona marcada com proteção de privacidade.');
      },
      () => {
        setGpsNote('Pode continuar escolhendo apenas o município e bairro.');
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
      setMediaError('Limite máximo de 3 ficheiros (fotos ou vídeos) por denúncia.');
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

  const handleSubmit = async () => {
    if (step !== 2 || submitting || processingMedia || !notes.trim()) return;
    setSubmitting(true);
    try {
      const region = REGIONS_ANGOLA.find((r) => r.name === province) || REGIONS_ANGOLA[0];
      const lat = gpsCoords?.lat ?? region.centerLat;
      const lng = gpsCoords?.lng ?? region.centerLng;
      const areaLabel = neighborhood.trim() || municipality;

      const pin = await onSubmit({
        category: channel,
        beneficiaryType: 'other',
        safeDisplayName:
          !isAnonymous && reporterName.trim()
            ? `${cfg.prefixTitle} (${reporterName.trim()}) — ${areaLabel}`
            : '',
        isAnonymous,
        householdTotal: 1,
        childrenCount: reportType.includes('crianças') ? 1 : 0,
        elderlyCount: 0,
        urgency,
        needs: [reportType],
        notes: notes.trim(),
        mediaAttachments: mediaAttachments.length > 0 ? mediaAttachments : undefined,
        country: 'Angola',
        province,
        municipality,
        neighborhood: areaLabel,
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

  const handleResetAndClose = () => {
    setStep(1);
    setSubmitted(false);
    setGeneratedPin(null);
    setNeighborhood('');
    setNotes('');
    setReporterName('');
    setContactPhone('');
    setIsAnonymous(true);
    setMediaAttachments([]);
    setMediaError(null);
    setGpsCoords(null);
    setGpsNote(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-lg w-full overflow-hidden my-4">
        {/* Compact Header */}
        <div className="px-5 py-4 bg-slate-950 text-white flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-lg font-bold flex items-center gap-2">
              {channel === 'seguranca' && <ShieldAlert className="w-5 h-5 text-blue-400 shrink-0" />}
              {channel === 'agua' && <Droplets className="w-5 h-5 text-sky-400 shrink-0" />}
              {channel === 'energia' && <Zap className="w-5 h-5 text-orange-400 shrink-0" />}
              <span>{cfg.title}</span>
            </h2>
            {!submitted ? (
              <p className="text-xs text-slate-300">
                Passo {step} de 2 ·{' '}
                {step === 1
                  ? 'Escolha o canal, o tipo e a localização'
                  : 'Descreva o caso, anexe foto/vídeo e escolha privacidade (tudo opcional)'}
              </p>
            ) : (
              <p className="text-xs text-slate-300">{cfg.subtitle}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Fechar janela"
            onClick={handleResetAndClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 2-Step Progress Bar */}
        {!submitted && (
          <div className="h-1 w-full bg-slate-100">
            <div
              className={`h-full transition-all duration-200 ${cfg.accentBg}`}
              style={{ width: `${(step / 2) * 100}%` }}
            />
          </div>
        )}

        <div className="p-5 max-h-[76vh] overflow-y-auto">
          {submitted ? (
            <div className="text-center py-5 space-y-4">
              <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-bold text-slate-950">
                  Denúncia registada no painel de {cfg.tabLabel}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                  A ocorrência já aparece separadamente no canal correspondente e no mapa com proteção de privacidade.
                </p>
                {generatedPin && (
                  <div className="inline-block bg-slate-950 text-white rounded-xl px-4 py-3 mt-1 text-left">
                    <div className="text-[11px] text-slate-300">
                      Seu código/PIN local (sem login):
                    </div>
                    <div className="text-lg font-extrabold tracking-wider text-blue-400 tabular-nums">
                      {generatedPin}
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">
                      Use este PIN no mapa se quiser marcar a ocorrência como resolvida.
                    </div>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
              >
                Concluir
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
              {/* STEP 1: Channel, Type, Urgency & Location */}
              {step === 1 && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => handleChannelSwitch('seguranca')}
                      className={`py-2 px-2 rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        channel === 'seguranca'
                          ? 'bg-blue-900 text-white shadow-xs'
                          : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Segurança</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChannelSwitch('agua')}
                      className={`py-2 px-2 rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        channel === 'agua'
                          ? 'bg-sky-700 text-white shadow-xs'
                          : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      <Droplets className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Água</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChannelSwitch('energia')}
                      className={`py-2 px-2 rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        channel === 'energia'
                          ? 'bg-orange-600 text-white shadow-xs'
                          : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Luz / Energia</span>
                    </button>
                  </div>

                  {channel === 'seguranca' && (
                    <div className="px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
                      <span className="font-semibold">Emergência agora?</span>
                      <div className="flex flex-wrap items-center gap-2.5 font-bold tabular-nums">
                        <a href="tel:111" className="inline-flex items-center gap-1 underline">
                          <Phone className="w-3 h-3" /> 111 CISP
                        </a>
                        <a href="tel:113" className="underline">113 Polícia</a>
                        <a href="tel:115" className="underline">115 Bombeiros</a>
                        <a href="tel:112" className="underline">112 Saúde</a>
                        <a href="tel:15015" className="underline">15015 SOS</a>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tipo de ocorrência em {cfg.tabLabel} *
                    </label>
                    <select
                      value={reportType}
                      onChange={(e) => setReportType(e.target.value)}
                      className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 ${cfg.accentRing}`}
                    >
                      {cfg.reportTypes.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Urgência
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'urgent' as UrgencyLevel, label: 'Urgente hoje' },
                        { id: 'high' as UrgencyLevel, label: 'Prioridade alta' },
                        { id: 'normal' as UrgencyLevel, label: 'Acompanhamento' },
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setUrgency(item.id)}
                          className={`py-2 px-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                            urgency === item.id
                              ? `${cfg.accentBg} text-white border-transparent`
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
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
                        className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 ${cfg.accentRing}`}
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
                        className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 ${cfg.accentRing}`}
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
                        Bairro ou ponto de referência
                      </label>
                      <input
                        type="text"
                        value={neighborhood}
                        onChange={(e) => setNeighborhood(e.target.value)}
                        placeholder="Ex: Zango 3, Benfica, Rua do Mercado..."
                        className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 ${cfg.accentRing}`}
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <button
                        type="button"
                        onClick={handleUseGps}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
                      >
                        <LocateFixed className={`w-3.5 h-3.5 ${cfg.accentText}`} />
                        <span>Marcar GPS</span>
                      </button>
                    </div>
                  </div>

                  {gpsNote && <p className={`text-xs ${cfg.accentText}`}>{gpsNote}</p>}
                </div>
              )}

              {/* STEP 2: Description, Optional Photo/Video, Optional Contact & Privacy */}
              {step === 2 && (
                <div className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Descreva o problema no local *
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={cfg.placeholder}
                      className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 ${cfg.accentRing}`}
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
                          EXIF/GPS removido das imagens. Não filme rostos nem matrículas privadas.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-800 cursor-pointer shrink-0">
                        <ImagePlus className={`w-3.5 h-3.5 ${cfg.accentText}`} />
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

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                    <div className="text-[11px] font-semibold text-slate-600">
                      Anónimo ou identificado — você escolhe:
                    </div>
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isAnonymous}
                        onChange={(e) => setIsAnonymous(e.target.checked)}
                        className="rounded border-slate-300 text-slate-900 focus:ring-slate-800"
                      />
                      <Lock className="w-4 h-4 text-slate-700 shrink-0" />
                      <span>Manter denúncia 100% anónima (recebe apenas PIN local)</span>
                    </label>

                    {!isAnonymous && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={reporterName}
                          onChange={(e) => setReporterName(e.target.value)}
                          placeholder="O seu nome (opcional)"
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-800"
                        />
                        <input
                          type="tel"
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          placeholder="Telefone / WhatsApp (opcional)"
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-800"
                        />
                      </div>
                    )}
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

              {/* 2-Step Footer Navigation */}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
                {step === 2 ? (
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Voltar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleResetAndClose}
                    className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}

                {step === 1 ? (
                  <button
                    key="safety-next-step"
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setStep(2);
                    }}
                    className={`inline-flex items-center gap-1 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer ${cfg.accentBg} ${cfg.accentHover}`}
                  >
                    <span>Continuar</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    key="safety-publish-report"
                    type="button"
                    onClick={handleSubmit}
                    disabled={submitting || processingMedia || !notes.trim()}
                    className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white disabled:opacity-60 cursor-pointer ${cfg.accentBg} ${cfg.accentHover}`}
                  >
                    {submitting ? 'A registar...' : cfg.buttonLabel}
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
