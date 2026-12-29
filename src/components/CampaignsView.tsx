import React, { useState } from 'react';
import {
  Heart,
  MapPin,
  Users,
  Plus,
  LogIn,
  LogOut,
  CheckCircle2,
  Package,
  MessageCircle,
} from 'lucide-react';
import type { AccountRole, AccountUser, Campaign, HelpGroup } from '../types';
import { formatCurrency } from '../services/territory';
import { getCategoryMeta } from '../services/categories';
import { SocialShareBar } from './SocialShareBar';

interface CampaignsViewProps {
  campaigns: Campaign[];
  helpGroups: HelpGroup[];
  currentUser: AccountUser | null;
  sectionTitle?: string;
  sectionSubtitle?: string;
  onOpenDonationModal: (campaignId: string) => void;
  onOpenVolunteerArea: () => void;
  onOpenAuthModal: () => void;
  onLogout: () => void;
  onOpenCreatorModal: (tab: 'campaign' | 'group') => void;
  onJoinHelpGroup: (groupId: string) => void;
  currentCurrency: string;
}

const ROLE_LABELS: Record<AccountRole, string> = {
  cidadao: 'Cidadão / Voluntário',
  ong: 'ONG / Associação',
  empresa: 'Empresa Parceira',
  governo: 'Governo / Administração',
  admin: 'Administrador',
};

export const CampaignsView: React.FC<CampaignsViewProps> = ({
  campaigns = [],
  helpGroups = [],
  currentUser,
  sectionTitle,
  sectionSubtitle,
  onOpenDonationModal,
  onOpenVolunteerArea,
  onOpenAuthModal,
  onLogout,
  onOpenCreatorModal,
  onJoinHelpGroup,
  currentCurrency,
}) => {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [joinedGroupIds, setJoinedGroupIds] = useState<Record<string, boolean>>({});

  const activeCampaigns = campaigns.filter((c) => c.status !== 'paused');

  const handleJoin = (groupId: string) => {
    if (joinedGroupIds[groupId]) return;
    setJoinedGroupIds((prev) => ({ ...prev, [groupId]: true }));
    onJoinHelpGroup(groupId);
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
      {/* Header + Account Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-950">
            {sectionTitle?.trim() || 'Campanhas de Doação & Grupos de Recolha'}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            {sectionSubtitle?.trim() ||
              'Apoie campanhas locais, crie grupos de ajuda e recolha de donativos no seu bairro ou partilhe nas redes sociais. Aberto a ONGs, Empresas, Governo e Cidadãos.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {currentUser ? (
            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950">
              <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0" />
              <span className="font-semibold">
                {currentUser.organizationName || currentUser.name}
              </span>
              <span className="text-blue-700 hidden sm:inline">
                ({ROLE_LABELS[currentUser.role]})
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="ml-1 inline-flex items-center gap-1 text-slate-600 hover:text-slate-950 cursor-pointer"
                aria-label="Sair da conta"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Entrar / Registar Entidade</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenCreatorModal('campaign')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-700 text-white hover:bg-blue-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Criar Campanha</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenCreatorModal('group')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
          >
            <Users className="w-4 h-4" />
            <span>Criar Grupo de Recolha</span>
          </button>
        </div>
      </div>

      {/* SECTION 1: DONATION CAMPAIGNS */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-slate-950">
            Campanhas de Doação Ativas ({activeCampaigns.length})
          </h2>
          <button
            type="button"
            onClick={onOpenVolunteerArea}
            className="text-xs sm:text-sm font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
          >
            Ver missões de voluntariado →
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {activeCampaigns.map((camp) => {
            const meta = getCategoryMeta(camp.category);
            const percent = Math.min(
              100,
              Math.round((camp.financialRaised / (camp.financialGoal || 1)) * 100)
            );
            const imgFailed = failedImages[camp.id];

            return (
              <article
                key={camp.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[4/3] w-full bg-slate-100 overflow-hidden">
                    {!imgFailed && camp.imageUrl ? (
                      <img
                        src={camp.imageUrl}
                        alt={camp.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [camp.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-100 text-slate-600">
                        <Heart className="w-8 h-8 text-blue-700 mb-2" />
                        <span className="text-sm font-semibold text-slate-800">{camp.title}</span>
                      </div>
                    )}
                  </div>

                  <div className="p-5 space-y-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 mb-1">
                        <span className={`font-semibold ${meta.textColor}`}>{meta.shortLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {camp.municipality}, {camp.province}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-950 leading-snug">
                        {camp.title}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">{camp.organizationName}</p>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">{camp.description}</p>

                    {/* Progress */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatCurrency(camp.financialRaised, currentCurrency)}
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          Meta: {formatCurrency(camp.financialGoal, currentCurrency)} ({percent}%)
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums pt-0.5">
                        <span>
                          {camp.foodRaisedUnits} de {camp.foodGoalUnits} {camp.foodUnitLabel}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {camp.expectedBeneficiaries} beneficiários
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-2 space-y-3">
                  <button
                    type="button"
                    onClick={() => onOpenDonationModal(camp.id)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer"
                  >
                    <Heart className="w-4 h-4" />
                    <span>Apoiar Campanha</span>
                  </button>

                  <div className="pt-2 border-t border-slate-100">
                    <SocialShareBar
                      title={camp.title}
                      text={`Apoie esta campanha em ${camp.municipality}, ${camp.province} no MapaJuda Angola`}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: COMMUNITY HELP & DONATION COLLECTION GROUPS */}
      <section className="space-y-4 pt-4 border-t border-slate-200">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-950">
              Grupos de Ajuda e Recolha de Donativos ({helpGroups.length})
            </h2>
            <p className="text-sm text-slate-600">
              Junte-se a vizinhos, ONGs e empresas que recolhem alimentos, roupas, material escolar e apoio comunitário perto de si.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenCreatorModal('group')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Grupo no Meu Bairro</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {helpGroups.map((group) => {
            const meta = getCategoryMeta(group.category);
            const joined = Boolean(joinedGroupIds[group.id]);

            return (
              <article
                key={group.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span className={`font-semibold ${meta.textColor}`}>{meta.shortLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {group.municipality}, {group.province}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-700 tabular-nums">
                        {group.membersCount} membros
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-950 mt-1 leading-snug">
                      {group.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Organizado por {group.organizerName} ({ROLE_LABELS[group.organizerRole]})
                    </p>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">{group.description}</p>

                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 space-y-1.5 text-xs text-slate-700">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
                      <span>
                        <strong className="font-semibold text-slate-900">Ponto de recolha:</strong>{' '}
                        {group.meetingPoint}
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <Package className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
                      <span>
                        <strong className="font-semibold text-slate-900">A recolher:</strong>{' '}
                        {group.itemsCollecting.join(', ')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleJoin(group.id)}
                      disabled={joined}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        joined
                          ? 'bg-blue-50 text-blue-800 border border-blue-200'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {joined ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Já faz parte do grupo</span>
                        </>
                      ) : (
                        <>
                          <Users className="w-4 h-4" />
                          <span>Entrar no Grupo</span>
                        </>
                      )}
                    </button>

                    {group.whatsappLink && (
                      <a
                        href={group.whatsappLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl text-xs font-semibold bg-blue-50 text-blue-800 hover:bg-blue-100 border border-blue-200"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    <SocialShareBar
                      compact
                      title={group.name}
                      text={`Junte-se ao grupo de recolha em ${group.municipality}, ${group.province} no MapaJuda Angola`}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
};
