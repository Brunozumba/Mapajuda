import React, { useState } from 'react';
import { Check, Link2, MessageCircle, Share2 } from 'lucide-react';

interface SocialShareBarProps {
  title: string;
  text: string;
  compact?: boolean;
}

export const SocialShareBar: React.FC<SocialShareBarProps> = ({
  title,
  text,
  compact = false,
}) => {
  const [copied, setCopied] = useState(false);

  const shareUrl = typeof window !== 'undefined' ? window.location.href : 'https://mapajuda.ao';
  const fullMessage = `${title} — ${text} ${shareUrl}`;
  const encodedText = encodeURIComponent(fullMessage);
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(`${title} | MapaJuda Angola`);

  const handleCopy = () => {
    navigator.clipboard?.writeText(fullMessage).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!compact && (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1">
          <Share2 className="w-3.5 h-3.5" />
          Partilhar:
        </span>
      )}

      <a
        href={`https://wa.me/?text=${encodedText}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-800 hover:bg-blue-100 border border-blue-200 transition-colors"
        aria-label="Partilhar no WhatsApp"
      >
        <MessageCircle className="w-3.5 h-3.5" />
        <span>WhatsApp</span>
      </a>

      <a
        href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedTitle}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
        aria-label="Partilhar no Facebook"
      >
        <span>Facebook</span>
      </a>

      <a
        href={`https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
        aria-label="Partilhar no X"
      >
        <span>X</span>
      </a>

      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
        aria-label="Copiar link"
      >
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5 text-blue-700" />
            <span className="text-blue-700">Copiado</span>
          </>
        ) : (
          <>
            <Link2 className="w-3.5 h-3.5" />
            <span>Link</span>
          </>
        )}
      </button>
    </div>
  );
};
