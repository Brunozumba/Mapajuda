import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  ExternalLink,
  Megaphone,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type { AdminBroadcast, BroadcastTargetPage, BroadcastType } from '../types';

const DISMISSED_STORAGE_KEY = 'mapajuda_dismissed_broadcasts_v1';

function loadDismissedIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveDismissedIds(ids: string[]) {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(ids.slice(-60)));
  } catch {
    // Ignore storage quota errors
  }
}

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

function isBroadcastVisibleForPage(
  b: AdminBroadcast,
  currentPage: string,
  dismissedIds: string[]
): boolean {
  if (!b.active) return false;
  if (dismissedIds.includes(b.id)) return false;
  const target: BroadcastTargetPage = b.targetPage || 'all';
  return target === 'all' || target === currentPage;
}

function getToneClasses(b: AdminBroadcast) {
  if (b.priority === 'high') {
    return {
      banner: 'bg-red-700 border-b border-red-800 text-white',
      card: 'bg-white border-red-200 text-slate-900',
      badge: 'bg-red-100 text-red-800',
      button: 'bg-red-600 hover:bg-red-700 text-white',
      isDark: false,
      isLightBanner: false,
    };
  }
  if (b.type === 'ad') {
    return {
      banner: 'bg-slate-900 border-b border-slate-800 text-white',
      card: 'bg-slate-900 border-slate-800 text-white',
      badge: 'bg-slate-800 text-sky-300',
      button: 'bg-blue-600 hover:bg-blue-700 text-white',
      isDark: true,
      isLightBanner: false,
    };
  }
  if (b.type === 'cta') {
    return {
      banner: 'bg-indigo-700 border-b border-indigo-800 text-white',
      card: 'bg-indigo-50 border-indigo-200 text-indigo-950',
      badge: 'bg-indigo-100 text-indigo-800',
      button: 'bg-indigo-700 hover:bg-indigo-800 text-white',
      isDark: false,
      isLightBanner: false,
    };
  }
  if (b.type === 'announcement') {
    return {
      banner: 'bg-amber-50 border-b border-amber-200 text-amber-950',
      card: 'bg-amber-50/90 border-amber-200 text-amber-950',
      badge: 'bg-amber-200/80 text-amber-950',
      button: 'bg-amber-600 hover:bg-amber-700 text-white',
      isDark: false,
      isLightBanner: true,
    };
  }
  return {
    banner: 'bg-blue-700 border-b border-blue-800 text-white',
    card: 'bg-white border-blue-200 text-slate-900',
    badge: 'bg-blue-100 text-blue-800',
    button: 'bg-blue-700 hover:bg-blue-800 text-white',
    isDark: false,
    isLightBanner: false,
  };
}

function getTypeLabel(type: BroadcastType): string {
  switch (type) {
    case 'notification':
      return 'Notificação';
    case 'popup':
      return 'Destaque';
    case 'announcement':
      return 'Anúncio Oficial';
    case 'ad':
      return 'Publicidade Solidária';
    case 'cta':
      return 'Chamada à Ação';
  }
}

function BroadcastTypeIcon({ type, className }: { type: BroadcastType; className?: string }) {
  switch (type) {
    case 'notification':
      return <Bell className={className} />;
    case 'popup':
      return <Sparkles className={className} />;
    case 'announcement':
      return <Megaphone className={className} />;
    case 'ad':
      return <Tag className={className} />;
    case 'cta':
      return <AlertTriangle className={className} />;
  }
}

interface BroadcastActionProps {
  broadcast: AdminBroadcast;
  buttonClass: string;
  onInternalNavigate: (target: string) => void;
  onDismiss?: () => void;
}

const BroadcastCtaButton: React.FC<BroadcastActionProps> = ({
  broadcast,
  buttonClass,
  onInternalNavigate,
  onDismiss,
}) => {
  if (!broadcast.ctaLabel || !broadcast.ctaUrl) return null;
  const url = broadcast.ctaUrl.trim();
  if (isSafeExternalUrl(url)) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${buttonClass}`}
      >
        <span>{broadcast.ctaLabel}</span>
        <ExternalLink className="w-3.5 h-3.5" />
      </a>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        onInternalNavigate(url);
        if (onDismiss) onDismiss();
      }}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${buttonClass}`}
    >
      <span>{broadcast.ctaLabel}</span>
      <ArrowRight className="w-3.5 h-3.5" />
    </button>
  );
};

export function useBroadcastDismissals() {
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => loadDismissedIds());

  const dismiss = (id: string) => {
    setDismissedIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      saveDismissedIds(next);
      return next;
    });
  };

  return { dismissedIds, dismiss };
}

interface OverlayCommonProps {
  broadcasts: AdminBroadcast[];
  currentPage: string;
  dismissedIds: string[];
  onDismiss: (id: string) => void;
  onNavigateAction: (url: string) => void;
}

export const AdminTopBanner: React.FC<OverlayCommonProps> = ({
  broadcasts,
  currentPage,
  dismissedIds,
  onDismiss,
  onNavigateAction,
}) => {
  const activeBanner = useMemo(
    () =>
      broadcasts.find(
        (b) =>
          b.placement === 'top_banner' && isBroadcastVisibleForPage(b, currentPage, dismissedIds)
      ),
    [broadcasts, currentPage, dismissedIds]
  );

  if (!activeBanner) return null;
  const tone = getToneClasses(activeBanner);

  return (
    <div className={tone.banner}>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <BroadcastTypeIcon type={activeBanner.type} className="w-4 h-4 shrink-0" />
          <div className="text-xs sm:text-sm leading-snug">
            <strong className="font-bold mr-1.5">{activeBanner.title}</strong>
            <span className="opacity-95">{activeBanner.message}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <BroadcastCtaButton
            broadcast={activeBanner}
            buttonClass={
              tone.isLightBanner
                ? 'bg-amber-700 hover:bg-amber-800 text-white'
                : 'bg-white/15 hover:bg-white/25 text-white border border-white/25'
            }
            onInternalNavigate={onNavigateAction}
          />
          <button
            type="button"
            aria-label="Fechar anúncio"
            onClick={() => onDismiss(activeBanner.id)}
            className="p-1 rounded-md opacity-80 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const AdminInlineBroadcasts: React.FC<OverlayCommonProps> = ({
  broadcasts,
  currentPage,
  dismissedIds,
  onDismiss,
  onNavigateAction,
}) => {
  const inlineCards = useMemo(
    () =>
      broadcasts
        .filter(
          (b) =>
            b.placement === 'inline_card' && isBroadcastVisibleForPage(b, currentPage, dismissedIds)
        )
        .slice(0, 2),
    [broadcasts, currentPage, dismissedIds]
  );

  if (inlineCards.length === 0) return null;

  return (
    <section
      aria-label="Avisos e destaques da plataforma"
      className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4"
    >
      <div
        className={`grid gap-3 ${inlineCards.length > 1 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}
      >
        {inlineCards.map((item) => {
          const tone = getToneClasses(item);
          return (
            <div
              key={item.id}
              className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${tone.card}`}
            >
              <div className="flex items-start gap-3.5 min-w-0">
                {item.imageUrl && isSafeExternalUrl(item.imageUrl) ? (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-16 h-16 rounded-lg object-cover shrink-0 border border-slate-200"
                  />
                ) : (
                  <div
                    className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                      tone.isDark ? 'bg-slate-800 text-sky-400' : 'bg-blue-50 text-blue-700'
                    }`}
                  >
                    <BroadcastTypeIcon type={item.type} className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${tone.badge}`}
                    >
                      {getTypeLabel(item.type)}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold leading-snug">{item.title}</h3>
                  <p
                    className={`text-xs leading-relaxed ${
                      tone.isDark ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {item.message}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                <BroadcastCtaButton
                  broadcast={item}
                  buttonClass={tone.button}
                  onInternalNavigate={onNavigateAction}
                />
                <button
                  type="button"
                  aria-label="Ocultar destaque"
                  onClick={() => onDismiss(item.id)}
                  className={`p-1.5 rounded-lg cursor-pointer ${
                    tone.isDark
                      ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export const AdminPopupAndToast: React.FC<OverlayCommonProps> = ({
  broadcasts,
  currentPage,
  dismissedIds,
  onDismiss,
  onNavigateAction,
}) => {
  const activePopup = useMemo(
    () =>
      broadcasts.find(
        (b) =>
          b.placement === 'modal_popup' && isBroadcastVisibleForPage(b, currentPage, dismissedIds)
      ),
    [broadcasts, currentPage, dismissedIds]
  );

  const activeToast = useMemo(
    () =>
      broadcasts.find(
        (b) =>
          b.placement === 'floating_toast' &&
          isBroadcastVisibleForPage(b, currentPage, dismissedIds)
      ),
    [broadcasts, currentPage, dismissedIds]
  );

  const popupTone = activePopup ? getToneClasses(activePopup) : null;
  const toastTone = activeToast ? getToneClasses(activeToast) : null;

  return (
    <>
      {activePopup && popupTone && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`broadcast-popup-${activePopup.id}`}
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            {activePopup.imageUrl && isSafeExternalUrl(activePopup.imageUrl) && (
              <div className="h-44 w-full bg-slate-100 overflow-hidden">
                <img
                  src={activePopup.imageUrl}
                  alt={activePopup.title}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${popupTone.badge}`}
                  >
                    <BroadcastTypeIcon type={activePopup.type} className="w-3 h-3" />
                    {getTypeLabel(activePopup.type)}
                  </span>
                  <h2
                    id={`broadcast-popup-${activePopup.id}`}
                    className="text-lg font-bold text-slate-950 leading-snug"
                  >
                    {activePopup.title}
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Fechar janela"
                  onClick={() => onDismiss(activePopup.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                {activePopup.message}
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => onDismiss(activePopup.id)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Agora não
                </button>
                <BroadcastCtaButton
                  broadcast={activePopup}
                  buttonClass={popupTone.button}
                  onInternalNavigate={onNavigateAction}
                  onDismiss={() => onDismiss(activePopup.id)}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {activeToast && toastTone && !activePopup && (
        <div
          role="region"
          aria-label="Notificação da plataforma"
          className="fixed bottom-5 left-5 z-40 max-w-sm bg-white border border-slate-200 rounded-xl shadow-lg p-4 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${toastTone.badge}`}
              >
                <BroadcastTypeIcon type={activeToast.type} className="w-3.5 h-3.5" />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {getTypeLabel(activeToast.type)}
                </p>
                <p className="text-xs font-bold text-slate-950">{activeToast.title}</p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Fechar notificação"
              onClick={() => onDismiss(activeToast.id)}
              className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">{activeToast.message}</p>
          {activeToast.ctaLabel && activeToast.ctaUrl && (
            <div className="pt-0.5">
              <BroadcastCtaButton
                broadcast={activeToast}
                buttonClass={toastTone.button}
                onInternalNavigate={onNavigateAction}
                onDismiss={() => onDismiss(activeToast.id)}
              />
            </div>
          )}
        </div>
      )}
    </>
  );
};
