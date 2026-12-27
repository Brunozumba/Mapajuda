import React, { useState } from 'react';
import {
  X,
  Heart,
  Copy,
  Check,
  Building2,
  Smartphone,
  Globe,
  FileText,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import type { PlatformSupportConfig } from '../types';
import { formatCurrency } from '../services/territory';

interface PlatformSupportModalProps {
  isOpen: boolean;
  config: PlatformSupportConfig;
  onClose: () => void;
}

function isSafeHttpsUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const PlatformSupportModal: React.FC<PlatformSupportModalProps> = ({
  isOpen,
  config,
  onClose,
}) => {
  const [copiedField, setCopiedField] = useState<'iban' | 'mcx' | null>(null);

  if (!isOpen) return null;

  const copyText = async (value: string, field: 'iban' | 'mcx') => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2500);
    } catch {
      setCopiedField(field);
    }
  };

  const goalPercent =
    config.monthlyServerGoalAoa > 0
      ? Math.min(100, Math.round((config.monthlyServerRaisedAoa / config.monthlyServerGoalAoa) * 100))
      : 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl my-6 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 bg-slate-950 text-white flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400">
              <Heart className="w-4 h-4" />
              <span>Sustentabilidade 100% Independente</span>
            </div>
            <h2 className="text-xl font-bold">{config.headline}</h2>
            <p className="text-xs text-slate-300 leading-relaxed max-w-xl">
              {config.explanation}
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[76vh] overflow-y-auto">
          {/* Optional Monthly Server Goal Bar */}
          {config.showServerGoalBar && (
            <div className="rounded-2xl bg-blue-50 border border-blue-200 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-blue-950">
                  Meta mensal de servidores, mapas e domínio
                </span>
                <span className="font-bold text-blue-800 tabular-nums">
                  {formatCurrency(config.monthlyServerRaisedAoa, 'AOA')} /{' '}
                  {formatCurrency(config.monthlyServerGoalAoa, 'AOA')} ({goalPercent}%)
                </span>
              </div>
              <div className="h-2.5 w-full bg-blue-200/70 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-700 rounded-full transition-all"
                  style={{ width: `${goalPercent}%` }}
                />
              </div>
              <p className="text-[11px] text-blue-900">
                100% dos recursos vão para manter o servidor online 24h, mapa interativo e proteção anti-spam gratuita para toda Angola.
              </p>
            </div>
          )}

          {/* Direct Donation Methods */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Angola IBAN */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Transferência Bancária (Angola — IBAN)</span>
              </div>
              <div className="text-xs text-slate-600 space-y-0.5">
                <div>
                  Banco: <strong className="text-slate-900">{config.bankName}</strong>
                </div>
                <div>
                  Titular: <strong className="text-slate-900">{config.accountHolder}</strong>
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <code className="text-xs font-bold text-slate-900 break-all tabular-nums">
                  {config.ibanAngola}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(config.ibanAngola, 'iban')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                >
                  {copiedField === 'iban' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-blue-400" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Multicaixa Express */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Smartphone className="w-4 h-4 text-orange-600 shrink-0" />
                <span>Multicaixa Express / Transferência Móvel</span>
              </div>
              <p className="text-xs text-slate-600">{config.multicaixaReference}</p>
              <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <code className="text-xs font-bold text-slate-900 tabular-nums">
                  {config.multicaixaPhone}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(config.multicaixaPhone, 'mcx')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-orange-600 text-white hover:bg-orange-700 shrink-0 cursor-pointer"
                >
                  {copiedField === 'mcx' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* International Support (Diaspora) */}
          {isSafeHttpsUrl(config.internationalDonationUrl) && (
            <div className="rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Globe className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Apoio Internacional & Diáspora Angolana
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Está fora de Angola? Pode apoiar a manutenção do servidor com cartão internacional ou PayPal.
                  </p>
                </div>
              </div>
              <a
                href={config.internationalDonationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 shrink-0"
              >
                <span>{config.internationalLabel || 'Apoiar Internacionalmente'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          {/* Public Financial Transparency Reports */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <FileText className="w-4 h-4 text-blue-700" />
              <span>Prestação de Contas e Transparência Financeira</span>
            </div>
            {config.transparencyReports.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4">
                Os relatórios mensais de custos de servidor serão publicados aqui pela equipa gestora.
              </p>
            ) : (
              <div className="space-y-2">
                {config.transparencyReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-xl border border-slate-200 p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900">{rep.monthLabel}</div>
                      <p className="text-xs text-slate-600 mt-0.5">{rep.summary}</p>
                    </div>
                    <div className="text-right text-[11px] shrink-0 tabular-nums space-y-0.5">
                      <div className="text-blue-700 font-semibold">
                        Recebido: {formatCurrency(rep.donationsReceivedAoa, 'AOA')}
                      </div>
                      <div className="text-slate-600">
                        Custos: {formatCurrency(rep.serverCostsAoa, 'AOA')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              Sem fins lucrativos · Acesso gratuito e anónimo para cidadãos
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
