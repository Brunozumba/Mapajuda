import React, { useEffect, useState } from 'react';
import {
  Bell,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Megaphone,
  Plus,
  RotateCcw,
  Save,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminBroadcast,
  BroadcastPlacement,
  BroadcastTargetPage,
  BroadcastType,
  PageTextsConfig,
  SiteConfig,
} from '../../types';
import { DEFAULT_PAGE_TEXTS } from '../../services/pageTextDefaults';
import { formatCurrency } from '../../services/territory';

const TYPE_META: Record<BroadcastType, { label: string; color: string }> = {
  notification: { label: 'Notificação', color: 'bg-blue-50 text-blue-700' },
  popup: { label: 'Popup Modal', color: 'bg-violet-50 text-violet-700' },
  announcement: { label: 'Anúncio', color: 'bg-sky-50 text-sky-700' },
  ad: { label: 'Publicidade', color: 'bg-amber-50 text-amber-800' },
  cta: { label: 'Chamada CTA', color: 'bg-indigo-50 text-indigo-700' },
};

const PLACEMENT_LABELS: Record<BroadcastPlacement, string> = {
  top_banner: 'Faixa Superior (Banner)',
  modal_popup: 'Janela Popup no Centro',
  floating_toast: 'Notificação Flutuante',
  inline_card: 'Cartão Destaque / Publicidade',
};

const TARGET_PAGE_LABELS: Record<BroadcastTargetPage, string> = {
  all: 'Todas as Páginas',
  map: 'Mapa Interativo',
  safety: 'Segurança / Água / Luz',
  points: 'Pontos de Apoio',
  campaigns: 'Campanhas & Grupos',
  volunteers: 'Voluntários',
  impact: 'Impacto & ODS',
};

interface BroadcastsManagerProps {
  broadcasts: AdminBroadcast[];
  busy: boolean;
  onCreate: (payload: Omit<AdminBroadcast, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdate: (id: string, patch: Partial<Omit<AdminBroadcast, 'id' | 'createdAt'>>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const AdminBroadcastsManager: React.FC<BroadcastsManagerProps> = ({
  broadcasts,
  busy,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<BroadcastType>('announcement');
  const [placement, setPlacement] = useState<BroadcastPlacement>('top_banner');
  const [targetPage, setTargetPage] = useState<BroadcastTargetPage>('all');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high'>('normal');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [active, setActive] = useState(true);

  const resetForm = () => {
    setEditingId(null);
    setType('announcement');
    setPlacement('top_banner');
    setTargetPage('all');
    setPriority('normal');
    setTitle('');
    setMessage('');
    setCtaLabel('');
    setCtaUrl('');
    setImageUrl('');
    setActive(true);
  };

  const handleTypeSelect = (nextType: BroadcastType) => {
    setType(nextType);
    if (nextType === 'popup') setPlacement('modal_popup');
    else if (nextType === 'notification') setPlacement('floating_toast');
    else if (nextType === 'ad' || nextType === 'cta') setPlacement('inline_card');
    else setPlacement('top_banner');
  };

  const startEdit = (item: AdminBroadcast) => {
    setEditingId(item.id);
    setType(item.type);
    setPlacement(item.placement);
    setTargetPage(item.targetPage);
    setPriority(item.priority);
    setTitle(item.title);
    setMessage(item.message);
    setCtaLabel(item.ctaLabel || '');
    setCtaUrl(item.ctaUrl || '');
    setImageUrl(item.imageUrl || '');
    setActive(item.active);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    const payload = {
      type,
      placement,
      targetPage,
      priority,
      title: title.trim(),
      message: message.trim(),
      ctaLabel: ctaLabel.trim() || undefined,
      ctaUrl: ctaUrl.trim() || undefined,
      imageUrl: imageUrl.trim() || undefined,
      active,
    };
    if (editingId) {
      await onUpdate(editingId, payload);
    } else {
      await onCreate(payload);
    }
    resetForm();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">
              {editingId ? 'Editar Comunicação' : 'Nova Notificação / Popup / Anúncio / CTA'}
            </h3>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Cancelar
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo</label>
            <select
              value={type}
              onChange={(e) => handleTypeSelect(e.target.value as BroadcastType)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="announcement">Anúncio (Banner)</option>
              <option value="notification">Notificação</option>
              <option value="popup">Popup Modal</option>
              <option value="ad">Publicidade / Parceiro</option>
              <option value="cta">CTA (Chamada à Ação)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Posicionamento</label>
            <select
              value={placement}
              onChange={(e) => setPlacement(e.target.value as BroadcastPlacement)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {Object.entries(PLACEMENT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Página Alvo</label>
            <select
              value={targetPage}
              onChange={(e) => setTargetPage(e.target.value as BroadcastTargetPage)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {Object.entries(TARGET_PAGE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Prioridade</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'low' | 'normal' | 'high')}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="low">Baixa</option>
              <option value="normal">Normal</option>
              <option value="high">Alta (Destaque)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Título *</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex: Campanha Nacional de Recolha de Agasalhos"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Mensagem *</label>
          <textarea
            required
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Escreva o conteúdo visível para os utilizadores..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Texto do Botão CTA (opcional)
            </label>
            <input
              type="text"
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="Ex: Participar Agora"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Link ou Ação (#map, #campaigns, https://...)
            </label>
            <input
              type="text"
              value={ctaUrl}
              onChange={(e) => setCtaUrl(e.target.value)}
              placeholder="#campaigns ou https://..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            URL de Imagem (opcional — ideal para Popup/Publicidade)
          </label>
          <input
            type="url"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="https://..."
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          Publicar imediatamente no site público
        </label>

        <button
          type="submit"
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg disabled:opacity-50 transition-colors"
        >
          {editingId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {editingId ? 'Guardar Alterações' : 'Publicar Comunicação'}
        </button>
      </form>

      {/* Active & Saved Broadcasts List */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Comunicações, Popups, Anúncios & CTAs ({broadcasts.length})
            </h3>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {broadcasts.filter((b) => b.active).length} ativos
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {broadcasts.map((item) => {
            const meta = TYPE_META[item.type] || TYPE_META.announcement;
            return (
              <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-50/70">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${meta.color}`}>
                      {meta.label}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {PLACEMENT_LABELS[item.placement]} · {TARGET_PAGE_LABELS[item.targetPage]}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                        item.active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {item.active ? 'Ativo' : 'Pausado'}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900">{item.title}</h4>
                  <p className="text-xs text-slate-600 line-clamp-2">{item.message}</p>
                  {item.ctaLabel && (
                    <div className="text-[11px] text-blue-600 font-medium">
                      Botão: {item.ctaLabel} {item.ctaUrl ? `(${item.ctaUrl})` : ''}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onUpdate(item.id, { active: !item.active })}
                    disabled={busy}
                    title={item.active ? 'Desativar' : 'Ativar'}
                    className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
                  >
                    {item.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    onClick={() => startEdit(item)}
                    disabled={busy}
                    title="Editar"
                    className="p-2 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-700"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => onDelete(item.id)}
                    disabled={busy}
                    title="Eliminar"
                    className="p-2 rounded-lg border border-slate-200 hover:bg-red-50 text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
          {broadcasts.length === 0 && (
            <div className="p-10 text-center text-sm text-slate-500">
              Nenhuma comunicação publicada. Crie uma notificação, popup, anúncio ou CTA ao lado.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface CmsEditorProps {
  siteConfig: SiteConfig;
  busy: boolean;
  onSavePageTexts: (pageTexts: PageTextsConfig) => Promise<void>;
}

const CMS_GROUPS: Array<{
  group: string;
  fields: Array<{ key: keyof PageTextsConfig; label: string; multiline?: boolean }>;
}> = [
  {
    group: 'Página Inicial & Hero',
    fields: [
      { key: 'homeHeroBadge', label: 'Etiqueta Superior (Badge)' },
      { key: 'homeHeroTitle', label: 'Título Principal do Hero' },
      { key: 'homeHeroSubtitle', label: 'Subtítulo / Descrição do Hero', multiline: true },
      { key: 'homePrimaryCta', label: 'Botão Primário (CTA Principal)' },
      { key: 'homeSecondaryCta', label: 'Botão Secundário' },
    ],
  },
  {
    group: 'Mapa Interativo & Segurança / Água / Luz',
    fields: [
      { key: 'mapSectionTitle', label: 'Título da Página do Mapa' },
      { key: 'mapSectionSubtitle', label: 'Subtítulo da Página do Mapa', multiline: true },
      { key: 'safetySectionTitle', label: 'Título de Segurança, Água & Energia' },
      { key: 'safetySectionSubtitle', label: 'Subtítulo de Segurança, Água & Energia', multiline: true },
    ],
  },
  {
    group: 'Pontos de Apoio, Campanhas, Voluntários & Impacto',
    fields: [
      { key: 'pointsSectionTitle', label: 'Título de Pontos de Apoio' },
      { key: 'pointsSectionSubtitle', label: 'Subtítulo de Pontos de Apoio' },
      { key: 'campaignsSectionTitle', label: 'Título de Campanhas & Grupos' },
      { key: 'campaignsSectionSubtitle', label: 'Subtítulo de Campanhas & Grupos' },
      { key: 'volunteersSectionTitle', label: 'Título de Voluntariado' },
      { key: 'volunteersSectionSubtitle', label: 'Subtítulo de Voluntariado' },
      { key: 'impactSectionTitle', label: 'Título de Impacto & ODS' },
      { key: 'impactSectionSubtitle', label: 'Subtítulo de Impacto & ODS' },
    ],
  },
  {
    group: 'Rodapé & Aviso Legal de Emergência',
    fields: [
      { key: 'footerTagline', label: 'Slogan do Rodapé', multiline: true },
      { key: 'footerDisclaimer', label: 'Aviso de Emergências do Rodapé', multiline: true },
    ],
  },
];

export const AdminPageTextsCms: React.FC<CmsEditorProps> = ({
  siteConfig,
  busy,
  onSavePageTexts,
}) => {
  const [draft, setDraft] = useState<PageTextsConfig>({
    ...DEFAULT_PAGE_TEXTS,
    ...(siteConfig.pageTexts || {}),
  });

  useEffect(() => {
    setDraft({
      ...DEFAULT_PAGE_TEXTS,
      ...(siteConfig.pageTexts || {}),
    });
  }, [siteConfig.pageTexts]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSavePageTexts(draft);
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600" />
            Gestor de Textos de Todas as Páginas (CMS ao Vivo)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Qualquer alteração guardada aqui atualiza automaticamente a base de dados e o texto visível no site público.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDraft({ ...DEFAULT_PAGE_TEXTS })}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Repor Padrão
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar Todos os Textos
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {CMS_GROUPS.map((section) => (
          <div key={section.group} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-700 border-b border-slate-100 pb-2">
              {section.group}
            </h4>
            {section.fields.map((field) => (
              <div key={field.key}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {field.label}
                </label>
                {field.multiline ? (
                  <textarea
                    rows={2}
                    value={draft[field.key]}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                ) : (
                  <input
                    type="text"
                    value={draft[field.key]}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </form>
  );
};

interface SettingsSectionProps {
  siteConfig: SiteConfig;
  busy: boolean;
  onSaveConfig: (config: SiteConfig) => Promise<void>;
  onAddTransparencyReport: (report: {
    monthLabel: string;
    summary: string;
    serverCostsAoa: number;
    donationsReceivedAoa: number;
  }) => Promise<void>;
}

export const AdminSettingsAndLegal: React.FC<SettingsSectionProps> = ({
  siteConfig,
  busy,
  onSaveConfig,
  onAddTransparencyReport,
}) => {
  const [draft, setDraft] = useState<SiteConfig>(siteConfig);
  const [monthLabel, setMonthLabel] = useState('');
  const [summary, setSummary] = useState('');
  const [serverCostsAoa, setServerCostsAoa] = useState(250000);
  const [donationsReceivedAoa, setDonationsReceivedAoa] = useState(0);

  useEffect(() => {
    setDraft(siteConfig);
  }, [siteConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveConfig(draft);
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!monthLabel.trim() || !summary.trim()) return;
    await onAddTransparencyReport({
      monthLabel: monthLabel.trim(),
      summary: summary.trim(),
      serverCostsAoa: Number(serverCostsAoa) || 0,
      donationsReceivedAoa: Number(donationsReceivedAoa) || 0,
    });
    setMonthLabel('');
    setSummary('');
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-blue-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Definições Globais, Apoio ao Servidor & Textos Legais
              </h3>
              <p className="text-xs text-slate-500">
                Controle políticas de moderação, dados bancários de manutenção e conformidade legal (Lei n.º 22/11).
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar Definições
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* General & Moderation */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-700 border-b border-slate-100 pb-2">
              Operação & Moderação
            </h4>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Slogan da Plataforma</label>
              <input
                type="text"
                value={draft.platformTagline}
                onChange={(e) => setDraft({ ...draft, platformTagline: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Telefone de Suporte</label>
                <input
                  type="text"
                  value={draft.supportPhone}
                  onChange={(e) => setDraft({ ...draft, supportPhone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail de Suporte</label>
                <input
                  type="email"
                  value={draft.supportEmail}
                  onChange={(e) => setDraft({ ...draft, supportEmail: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Limite de Envios por Hora (Anti-Spam)
              </label>
              <input
                type="number"
                min={3}
                max={200}
                value={draft.maxReportsPerHour}
                onChange={(e) => setDraft({ ...draft, maxReportsPerHour: Number(e.target.value) || 20 })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.autoApproveRequests}
                  onChange={(e) => setDraft({ ...draft, autoApproveRequests: e.target.checked })}
                />
                Publicar pedidos de ajuda automaticamente no mapa
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.allowAnonymousSafetyReports}
                  onChange={(e) =>
                    setDraft({ ...draft, allowAnonymousSafetyReports: e.target.checked })
                  }
                />
                Permitir denúncias 100% anónimas (Lei n.º 22/11)
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enableSafetyAlerts}
                  onChange={(e) => setDraft({ ...draft, enableSafetyAlerts: e.target.checked })}
                />
                Ativar canal de alertas de segurança pública
              </label>
            </div>
          </div>

          {/* Server Support */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-700 border-b border-slate-100 pb-2">
              Apoio à Manutenção dos Servidores
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">IBAN Angola</label>
                <input
                  type="text"
                  value={draft.platformSupport.ibanAngola}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      platformSupport: { ...draft.platformSupport, ibanAngola: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Multicaixa Express</label>
                <input
                  type="text"
                  value={draft.platformSupport.multicaixaPhone}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      platformSupport: { ...draft.platformSupport, multicaixaPhone: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Meta Mensal (AOA)</label>
                <input
                  type="number"
                  value={draft.platformSupport.monthlyServerGoalAoa}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      platformSupport: {
                        ...draft.platformSupport,
                        monthlyServerGoalAoa: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Angariado (AOA)</label>
                <input
                  type="number"
                  value={draft.platformSupport.monthlyServerRaisedAoa}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      platformSupport: {
                        ...draft.platformSupport,
                        monthlyServerRaisedAoa: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Data de Atualização Legal
              </label>
              <input
                type="text"
                value={draft.legalLastUpdated || ''}
                onChange={(e) => setDraft({ ...draft, legalLastUpdated: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        </div>

        {/* Legal Editors */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" /> Política de Privacidade (Lei n.º 22/11)
            </label>
            <textarea
              rows={8}
              value={draft.privacyPolicyText || ''}
              onChange={(e) => setDraft({ ...draft, privacyPolicyText: e.target.value })}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" /> Termos e Condições de Uso
            </label>
            <textarea
              rows={8}
              value={draft.termsOfUseText || ''}
              onChange={(e) => setDraft({ ...draft, termsOfUseText: e.target.value })}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
          </div>
        </div>
      </form>

      {/* Transparency Report Publisher */}
      <form
        onSubmit={handleReportSubmit}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <h4 className="text-xs font-bold uppercase tracking-wider text-blue-700">
          Publicar Relatório Mensal de Transparência ({draft.platformSupport.transparencyReports.length})
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            placeholder="Período (ex: Março 2025)"
            value={monthLabel}
            onChange={(e) => setMonthLabel(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
          <input
            type="number"
            placeholder="Custos (AOA)"
            value={serverCostsAoa}
            onChange={(e) => setServerCostsAoa(Number(e.target.value) || 0)}
            className="px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
          />
          <input
            type="number"
            placeholder="Doações (AOA)"
            value={donationsReceivedAoa}
            onChange={(e) => setDonationsReceivedAoa(Number(e.target.value) || 0)}
            className="px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
          >
            Publicar Relatório
          </button>
        </div>
        <input
          type="text"
          placeholder="Resumo transparente dos gastos com servidores, mapas e segurança..."
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
        />
        {draft.platformSupport.transparencyReports.length > 0 && (
          <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
            {draft.platformSupport.transparencyReports.slice(0, 5).map((r) => (
              <div key={r.id} className="py-2 flex items-center justify-between text-xs gap-4">
                <div>
                  <span className="font-semibold text-slate-800">{r.monthLabel}</span>
                  <span className="text-slate-500 ml-2">{r.summary}</span>
                </div>
                <span className="font-mono text-slate-700 whitespace-nowrap tabular-nums">
                  {formatCurrency(r.donationsReceivedAoa)} / {formatCurrency(r.serverCostsAoa)}
                </span>
              </div>
            ))}
          </div>
        )}
      </form>
    </div>
  );
};
