import React, { useEffect, useState } from 'react';
import { Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import {
  readStoredConsent,
  savePrivacyConsent,
  type PrivacyConsentState,
} from '../services/marketingAnalytics';

interface CookieConsentBannerProps {
  externalOpen?: boolean;
  onExternalClose?: () => void;
  onOpenPrivacyPolicy?: () => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({
  externalOpen = false,
  onExternalClose,
  onOpenPrivacyPolicy,
}) => {
  const [consent, setConsent] = useState<PrivacyConsentState | null>(null);
  const [checked, setChecked] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(true);
  const [marketingEnabled, setMarketingEnabled] = useState(false);

  useEffect(() => {
    const existing = readStoredConsent();
    setConsent(existing);
    if (existing) {
      setAnalyticsEnabled(existing.analytics);
      setMarketingEnabled(existing.marketing);
    }
    setChecked(true);
  }, []);

  useEffect(() => {
    if (externalOpen) {
      setShowCustomize(true);
    }
  }, [externalOpen]);

  const closeCustomize = () => {
    setShowCustomize(false);
    onExternalClose?.();
  };

  const handleSave = (analytics: boolean, marketing: boolean) => {
    const saved = savePrivacyConsent({ analytics, marketing });
    setConsent(saved);
    setAnalyticsEnabled(saved.analytics);
    setMarketingEnabled(saved.marketing);
    closeCustomize();
  };

  if (!checked) return null;

  return (
    <>
      {!consent && !showCustomize && (
        <aside
          aria-label="Preferências de privacidade e cookies"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-md z-40 rounded-2xl bg-white border border-slate-200 shadow-2xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Cookie className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-slate-950">Privacidade e Cookies</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Usamos cookies essenciais para segurança e sessão. Cookies de analítica ou
                campanhas só são ativados com o seu consentimento (Lei n.º 22/11).{' '}
                {onOpenPrivacyPolicy && (
                  <button
                    type="button"
                    onClick={onOpenPrivacyPolicy}
                    className="font-semibold text-blue-700 underline hover:text-blue-900 cursor-pointer"
                  >
                    Ler política
                  </button>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCustomize(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Personalizar</span>
            </button>
            <button
              type="button"
              onClick={() => handleSave(false, false)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
            >
              Apenas Essenciais
            </button>
            <button
              type="button"
              onClick={() => handleSave(true, true)}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer"
            >
              Aceitar Tudo
            </button>
          </div>
        </aside>
      )}

      {showCustomize && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cookie-preferences-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-blue-700" aria-hidden="true" />
                <h2 id="cookie-preferences-title" className="text-base font-bold text-slate-950">
                  Preferências de Privacidade
                </h2>
              </div>
              <button
                type="button"
                aria-label="Fechar preferências de cookies"
                onClick={closeCustomize}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900">Essenciais e Segurança</p>
                  <p className="text-slate-600 mt-0.5">
                    Necessários para autenticação Better Auth, proteção contra abuso e funcionamento básico.
                  </p>
                </div>
                <span className="text-[11px] font-bold text-blue-700 shrink-0">Sempre ativo</span>
              </div>

              <label className="p-3 rounded-xl bg-white border border-slate-200 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-bold text-slate-900">Analítica de Utilização</p>
                  <p className="text-slate-600 mt-0.5">
                    Ajuda a medir impacto e melhorar o acesso em dispositivos móveis, sem dados pessoais identificáveis.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={analyticsEnabled}
                  onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
              </label>

              <label className="p-3 rounded-xl bg-white border border-slate-200 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-bold text-slate-900">Campanhas e Atribuição</p>
                  <p className="text-slate-600 mt-0.5">
                    Mede eficácia de campanhas solidárias externas (ex.: Meta Pixel / Google Ads) quando configuradas.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={marketingEnabled}
                  onChange={(e) => setMarketingEnabled(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleSave(false, false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 cursor-pointer"
              >
                Rejeitar Opcionais
              </button>
              <button
                type="button"
                onClick={() => handleSave(analyticsEnabled, marketingEnabled)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer"
              >
                Guardar Preferências
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
