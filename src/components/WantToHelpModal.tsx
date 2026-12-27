import React from 'react';
import {
  X,
  MapPin,
  Heart,
  Users,
  Building2,
  ArrowRight,
  HeartHandshake,
} from 'lucide-react';

interface WantToHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGoToMapRequests: () => void;
  onOpenDonation: () => void;
  onGoToCampaignsAndGroups: () => void;
  onGoToVolunteers: () => void;
  onOpenAuthRegister: () => void;
}

export const WantToHelpModal: React.FC<WantToHelpModalProps> = ({
  isOpen,
  onClose,
  onGoToMapRequests,
  onOpenDonation,
  onGoToCampaignsAndGroups,
  onGoToVolunteers,
  onOpenAuthRegister,
}) => {
  if (!isOpen) return null;

  const actions = [
    {
      title: '1. Ajudar uma família diretamente no Mapa',
      desc: 'Veja quem precisa de comida, água, medicamentos ou abrigo perto do seu bairro e combine a entrega.',
      cta: 'Abrir casos no mapa',
      icon: MapPin,
      accent: 'bg-blue-50 text-blue-700',
      onClick: () => {
        onClose();
        onGoToMapRequests();
      },
    },
    {
      title: '2. Fazer uma Doação (Multicaixa Express ou Bens)',
      desc: 'Apoie campanhas verificadas em Luanda, Benguela, Huambo e outras províncias de forma rápida.',
      cta: 'Doar agora',
      icon: Heart,
      accent: 'bg-red-50 text-red-700',
      onClick: () => {
        onClose();
        onOpenDonation();
      },
    },
    {
      title: '3. Criar ou Entrar num Grupo de Recolha',
      desc: 'Junte-se a vizinhos para recolher alimentos, roupas e material escolar e partilhe no WhatsApp.',
      cta: 'Ver grupos e campanhas',
      icon: Users,
      accent: 'bg-sky-50 text-sky-700',
      onClick: () => {
        onClose();
        onGoToCampaignsAndGroups();
      },
    },
    {
      title: '4. Ser Voluntário ou Registar ONG / Empresa / Governo',
      desc: 'Inscreva-se para missões presenciais ou registe a sua organização para lançar campanhas oficiais.',
      cta: 'Inscrever-me como voluntário',
      icon: HeartHandshake,
      accent: 'bg-amber-50 text-amber-700',
      onClick: () => {
        onClose();
        onGoToVolunteers();
      },
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-xl my-6 overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-950">Como quer ajudar hoje?</h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Pode ajudar de forma 100% anónima e sem criar conta, ou identificar-se como entidade verificada — você é quem escolhe.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-3">
          {actions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={item.onClick}
                className="w-full text-left p-4 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-slate-50/80 transition-colors cursor-pointer flex items-start gap-3.5 group"
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.accent}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-bold text-slate-950 leading-snug">{item.title}</h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{item.desc}</p>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 mt-2 group-hover:translate-x-0.5 transition-transform">
                    <span>{item.cta}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            );
          })}

          <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
              <span>Representa uma ONG, Empresa ou Administração Pública?</span>
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuthRegister();
              }}
              className="font-semibold text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap text-left sm:text-right"
            >
              Registar Entidade →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
