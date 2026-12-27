import React from 'react';
import { X, ShieldCheck, FileText, ExternalLink, Scale } from 'lucide-react';
import type { SiteConfig } from '../types';
import {
  DEFAULT_LEGAL_UPDATED,
  DEFAULT_PRIVACY_POLICY_TEXT,
  DEFAULT_TERMS_OF_USE_TEXT,
} from '../services/legalDefaults';

export type LegalDocType = 'privacy' | 'terms';

interface LegalDocumentModalProps {
  docType: LegalDocType | null;
  siteConfig: SiteConfig;
  onClose: () => void;
  onSwitchDoc: (next: LegalDocType) => void;
}

export const LegalDocumentModal: React.FC<LegalDocumentModalProps> = ({
  docType,
  siteConfig,
  onClose,
  onSwitchDoc,
}) => {
  if (!docType) return null;

  const isPrivacy = docType === 'privacy';
  const rawText = isPrivacy
    ? siteConfig.privacyPolicyText || DEFAULT_PRIVACY_POLICY_TEXT
    : siteConfig.termsOfUseText || DEFAULT_TERMS_OF_USE_TEXT;

  const lastUpdated = siteConfig.legalLastUpdated || DEFAULT_LEGAL_UPDATED;
  const paragraphs = rawText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-3xl my-6 overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-950 text-white flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {isPrivacy ? (
                <ShieldCheck className="w-5 h-5 text-blue-400 shrink-0" />
              ) : (
                <Scale className="w-5 h-5 text-sky-400 shrink-0" />
              )}
              <h2 className="text-lg sm:text-xl font-bold">
                {isPrivacy
                  ? 'Política de Privacidade e Anonimato (Lei n.º 22/11)'
                  : 'Termos e Condições de Uso — MapaJuda'}
              </h2>
            </div>
            <p className="text-xs text-slate-300">
              Última atualização: {lastUpdated} · República de Angola · Conformidade APD
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar documento legal"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Document Switcher */}
        <div className="px-6 pt-3 pb-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSwitchDoc('privacy')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                isPrivacy
                  ? 'bg-slate-950 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Privacidade e Anonimato (Lei 22/11)</span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchDoc('terms')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                !isPrivacy
                  ? 'bg-slate-950 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Termos e Condições de Uso</span>
            </button>
          </div>

          <a
            href="https://apd.ao/ao/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
          >
            <span>Portal APD Angola</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Clean Readable Legal Text */}
        <div className="p-6 overflow-y-auto space-y-3 text-sm text-slate-700 leading-relaxed">
          {paragraphs.map((line, index) => {
            const isHeading =
              /^\d+\.\s/.test(line) ||
              line.startsWith('POLÍTICA DE PRIVACIDADE') ||
              line.startsWith('TERMOS E CONDIÇÕES');
            const isBullet = line.startsWith('•') || /^\d+\)\s/.test(line);

            if (isHeading) {
              return (
                <h3
                  key={index}
                  className="text-base font-bold text-slate-950 pt-3 first:pt-0 border-t first:border-t-0 border-slate-100"
                >
                  {line}
                </h3>
              );
            }
            if (isBullet) {
              return (
                <p key={index} className="pl-3 text-slate-700">
                  {line}
                </p>
              );
            }
            return <p key={index}>{line}</p>;
          })}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 shrink-0">
          <span>
            Contacto de Privacidade: <strong className="text-slate-900">{siteConfig.supportEmail}</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-950 text-white hover:bg-slate-800 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
