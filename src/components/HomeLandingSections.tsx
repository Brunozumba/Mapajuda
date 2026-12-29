import React, { useEffect, useState } from 'react';
import {
  HeartHandshake,
  MapPin,
  Building2,
  ShieldAlert,
  ArrowRight,
  ShieldCheck,
  Phone,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Zap,
  Heart,
  Users,
  Globe2,
  EyeOff,
  UserCheck,
  Server,
} from 'lucide-react';
import type { ImpactMetrics, PageTextsConfig, SocialCategory } from '../types';
import { SOCIAL_CATEGORIES } from '../services/categories';
import { UN_SDGS_ANGOLA } from '../services/sdgs';
import heroSocialAidImg from '../assets/images/mapajuda_hero_angola_1798320751230.jpg';
import heroPublicSafetyImg from '../assets/images/angola_public_safety_community_1798322260152.jpg';
import heroWaterEnergyImg from '../assets/images/angola_water_energy_utilities_1798322259953.jpg';
import heroCampaignsImg from '../assets/images/angola_food_water_aid_1798319720068.jpg';
import heroPartnersImg from '../assets/images/angola_orgs_partners_aid_1798324431906.jpg';

export type ReportChannel = 'seguranca' | 'agua' | 'energia';

interface HomeHeroProps {
  metrics: ImpactMetrics;
  activeRequestsCount: number;
  supportPointsCount: number;
  pageTexts?: Partial<PageTextsConfig>;
  onOpenHelpWizard: () => void;
  onOpenWantToHelpModal: () => void;
  onOpenReportModal: (channel: ReportChannel) => void;
  onScrollToMap: (scope?: 'all' | 'requests' | 'points', category?: SocialCategory | 'all') => void;
  onOpenPointsTab: () => void;
  onOpenDonationModal: () => void;
  onOpenPlatformSupportModal: () => void;
  onOpenSafetyTab: (channel?: ReportChannel) => void;
  onOpenCampaignsTab: () => void;
  onOpenVolunteersTab: () => void;
  onOpenAuthModal: () => void;
}

interface HeroSlide {
  id: string;
  kicker: string;
  kickerColor: string;
  headline: string;
  summary: string;
  howToStep: string;
  imageUrl: string;
  imageAlt: string;
  imageCaption: string;
  primaryCta: { label: string; colorClass: string; onClick: () => void; icon: React.ComponentType<{ className?: string }> };
  secondaryCta: { label: string; colorClass: string; onClick: () => void; icon: React.ComponentType<{ className?: string }> };
  tertiaryCta?: { label: string; colorClass: string; onClick: () => void; icon: React.ComponentType<{ className?: string }> };
}

export const HomeHero: React.FC<HomeHeroProps> = ({
  metrics,
  activeRequestsCount,
  supportPointsCount,
  pageTexts,
  onOpenHelpWizard,
  onOpenWantToHelpModal,
  onOpenReportModal,
  onScrollToMap,
  onOpenPointsTab,
  onOpenDonationModal,
  onOpenPlatformSupportModal,
  onOpenSafetyTab,
  onOpenCampaignsTab,
  onOpenVolunteersTab,
  onOpenAuthModal,
}) => {
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  const slides: HeroSlide[] = [
    {
      id: 'social-aid',
      kicker:
        pageTexts?.homeHeroBadge?.trim() ||
        'Angola · 18 províncias · Anónimo ou identificado — a escolha é sua',
      kickerColor: 'text-blue-800',
      headline:
        pageTexts?.homeHeroTitle?.trim() ||
        'Precisa de ajuda ou quer ajudar uma família perto de si?',
      summary:
        pageTexts?.homeHeroSubtitle?.trim() ||
        'Peça apoio de comida, água, saúde, habitação ou escola em 2 minutos. Tudo pode ser 100% anónimo (sem login e sem dar o seu nome) ou identificado — quem decide é você.',
      howToStep:
        'Privacidade livre: cidadãos não precisam de conta nem cadastro. Recebe um PIN local para acompanhar o seu pedido se quiser.',
      imageUrl: heroSocialAidImg,
      imageAlt: 'Vizinhos e voluntários angolanos a partilhar cestas básicas e água potável em comunidade',
      imageCaption: 'Rede solidária comunitária ativa nas 18 províncias · Uso 100% gratuito',
      primaryCta: {
        label: pageTexts?.homePrimaryCta?.trim() || 'Preciso de Ajuda',
        colorClass: 'bg-red-600 hover:bg-red-700 text-white',
        onClick: onOpenHelpWizard,
        icon: HeartHandshake,
      },
      secondaryCta: {
        label: pageTexts?.homeSecondaryCta?.trim() || 'Quero Ajudar',
        colorClass: 'bg-blue-700 hover:bg-blue-800 text-white',
        onClick: onOpenWantToHelpModal,
        icon: Heart,
      },
      tertiaryCta: {
        label: 'Ver Casos no Mapa',
        colorClass: 'bg-slate-100 hover:bg-slate-200 text-slate-900',
        onClick: () => onScrollToMap('requests', 'all'),
        icon: MapPin,
      },
    },
    {
      id: 'public-safety',
      kicker: 'Segurança Pública · CISP 111 · Anónimo ou identificado',
      kickerColor: 'text-blue-900',
      headline: 'Denuncie zonas de risco ou peça proteção com sigilo total',
      summary:
        'Sinalize assaltos, violência doméstica ou emergências sem criar conta. Pode manter sigilo absoluto ou deixar um contacto opcional — você escolhe — e ligar direto ao 111 (CISP).',
      howToStep:
        'Como fazer: em perigo imediato ligue 111 (CISP) ou 113; para alertar o bairro use "Denúncia de Segurança".',
      imageUrl: heroPublicSafetyImg,
      imageAlt: 'Avenida iluminada e segura em Luanda ao entardecer com famílias a caminhar em comunidade',
      imageCaption: 'Alertas vermelhos de segurança separados de água e luz · Apoio ao CISP 111',
      primaryCta: {
        label: 'Fazer Denúncia de Segurança',
        colorClass: 'bg-blue-900 hover:bg-blue-950 text-white',
        onClick: () => onOpenReportModal('seguranca'),
        icon: ShieldAlert,
      },
      secondaryCta: {
        label: 'Painel de Segurança (111)',
        colorClass: 'bg-slate-900 hover:bg-slate-800 text-white',
        onClick: () => onOpenSafetyTab('seguranca'),
        icon: Phone,
      },
      tertiaryCta: {
        label: 'Quero Ajudar',
        colorClass: 'bg-blue-700 hover:bg-blue-800 text-white',
        onClick: onOpenWantToHelpModal,
        icon: Heart,
      },
    },
    {
      id: 'water-energy',
      kicker: 'Água & Luz · Canais independentes · Sem precisar de login',
      kickerColor: 'text-sky-800',
      headline: 'Falta água ou luz no seu bairro? Denuncie no canal certo',
      summary:
        'Canais separados para Água Potável (roturas, chafarizes, cisternas) e Luz/Energia (postes apagados, cortes elétricos). Pode reportar de forma anónima ou com o seu nome.',
      howToStep:
        'Como fazer: escolha Água ou Luz abaixo, marque a zona no mapa e receba um código local para acompanhar.',
      imageUrl: heroWaterEnergyImg,
      imageAlt: 'Chafariz comunitário de água potável e postes de energia solar em bairro angolano',
      imageCaption: 'Denúncias públicas de Água (ODS 6) e Energia/Luz (ODS 7) separadas',
      primaryCta: {
        label: 'Denunciar Água',
        colorClass: 'bg-sky-700 hover:bg-sky-800 text-white',
        onClick: () => onOpenReportModal('agua'),
        icon: Droplets,
      },
      secondaryCta: {
        label: 'Denunciar Luz / Energia',
        colorClass: 'bg-orange-600 hover:bg-orange-700 text-white',
        onClick: () => onOpenReportModal('energia'),
        icon: Zap,
      },
      tertiaryCta: {
        label: 'Abrir Painéis Separados',
        colorClass: 'bg-slate-100 hover:bg-slate-200 text-slate-900',
        onClick: () => onOpenSafetyTab('agua'),
        icon: ArrowRight,
      },
    },
    {
      id: 'campaigns-groups',
      kicker: 'Campanhas Ativas · Doações · Grupos de Recolha',
      kickerColor: 'text-blue-800',
      headline: 'Apoie ou crie campanhas de doação e grupos no seu bairro',
      summary:
        'Doe anonimamente ou com o seu nome via Multicaixa Express, participe em grupos de recolha de alimentos e partilhe no WhatsApp para mobilizar a sua comunidade.',
      howToStep:
        'Como fazer: cidadãos podem doar ou ajudar já sem criar conta; organizações podem lançar campanhas verificadas.',
      imageUrl: heroCampaignsImg,
      imageAlt: 'Equipa solidária a entregar água limpa e cestas básicas a famílias em Angola',
      imageCaption: 'Campanhas verificadas e grupos locais de recolha em todo o país',
      primaryCta: {
        label: 'Quero Ajudar',
        colorClass: 'bg-blue-700 hover:bg-blue-800 text-white',
        onClick: onOpenWantToHelpModal,
        icon: Heart,
      },
      secondaryCta: {
        label: 'Ver Campanhas e Grupos',
        colorClass: 'bg-slate-900 hover:bg-slate-800 text-white',
        onClick: onOpenCampaignsTab,
        icon: Users,
      },
      tertiaryCta: {
        label: 'Fazer Doação',
        colorClass: 'bg-slate-100 hover:bg-slate-200 text-slate-900',
        onClick: onOpenDonationModal,
        icon: HeartHandshake,
      },
    },
    {
      id: 'partners-volunteers',
      kicker: 'ONGs, Igrejas, Cooperativas, Empresas & Governo · Selo Verificado',
      kickerColor: 'text-blue-900',
      headline: 'Organizações verificadas resolvem casos e ganham marcador azul',
      summary:
        'ONGs, Associações, Cooperativas, Igrejas, Empresas e Administrações Municipais podem criar conta institucional para assumir casos em lote, lançar campanhas e publicar relatórios de resolução.',
      howToStep:
        'Acesso híbrido: cidadãos usam livremente sem login; instituições registam-se e recebem selo Verificado ✓ após aprovação.',
      imageUrl: heroPartnersImg,
      imageAlt: 'Voluntários de ONGs, igrejas e associações angolanas a preparar cestas básicas e kits escolares',
      imageCaption: 'Parcerias institucionais (ODS 17) com transparência e auditoria',
      primaryCta: {
        label: 'Registar Organização / Entidade',
        colorClass: 'bg-slate-950 hover:bg-slate-800 text-white',
        onClick: onOpenAuthModal,
        icon: Building2,
      },
      secondaryCta: {
        label: 'Quero Ajudar',
        colorClass: 'bg-blue-700 hover:bg-blue-800 text-white',
        onClick: onOpenWantToHelpModal,
        icon: Heart,
      },
      tertiaryCta: {
        label: 'Ser Voluntário',
        colorClass: 'bg-slate-100 hover:bg-slate-200 text-slate-900',
        onClick: onOpenVolunteersTab,
        icon: Users,
      },
    },
  ];

  useEffect(() => {
    if (isPaused) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(() => {
      setActiveSlideIndex((prev) => (prev + 1) % slides.length);
    }, 7500);

    return () => window.clearInterval(timer);
  }, [isPaused, slides.length]);

  const goPrev = () => {
    setIsPaused(true);
    setActiveSlideIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const goNext = () => {
    setIsPaused(true);
    setActiveSlideIndex((prev) => (prev + 1) % slides.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0]?.clientX ?? null);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX;
    const delta = endX - touchStartX;
    setTouchStartX(null);
    if (Math.abs(delta) < 40) return;
    if (delta < 0) {
      goNext();
    } else {
      goPrev();
    }
  };

  return (
    <section
      className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4 space-y-5"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Smooth Horizontal Sliding Hero Carousel (All slides stay mounted and slide smoothly) */}
      <div
        className="overflow-hidden rounded-2xl"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="flex transition-transform duration-500 ease-out will-change-transform"
          style={{ transform: `translateX(-${activeSlideIndex * 100}%)` }}
        >
          {slides.map((slide, slideIdx) => {
            const PrimaryIcon = slide.primaryCta.icon;
            const SecondaryIcon = slide.secondaryCta.icon;
            const TertiaryIcon = slide.tertiaryCta?.icon;
            const HeadingTag = slideIdx === 0 ? 'h1' : 'h2';

            return (
              <div
                key={slide.id}
                aria-hidden={slideIdx !== activeSlideIndex}
                className="w-full shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
              >
                {/* Left: Slide Explanation, Plain "Como fazer" & Clear CTA Buttons */}
                <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className={`text-xs sm:text-sm font-semibold ${slide.kickerColor}`}>
                        {slide.kicker}
                      </p>

                      {/* Minimal Slide Arrows */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={goPrev}
                          aria-label="Slide anterior"
                          className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={goNext}
                          aria-label="Próximo slide"
                          className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <HeadingTag className="text-3xl sm:text-4xl lg:text-[2.6rem] font-extrabold tracking-tight text-slate-950 leading-[1.12] [text-wrap:balance]">
                      {slide.headline}
                    </HeadingTag>

                    <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                      {slide.summary}
                    </p>

                    <p className="text-xs sm:text-sm font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                      {slide.howToStep}
                    </p>
                  </div>

                  <div className="space-y-4">
                    {/* Primary Clear Action Buttons for Active Slide */}
                    <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
                      <button
                        type="button"
                        onClick={slide.primaryCta.onClick}
                        className={`inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm sm:text-base font-bold active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap ${slide.primaryCta.colorClass}`}
                      >
                        <PrimaryIcon className="w-5 h-5 shrink-0" />
                        <span>{slide.primaryCta.label}</span>
                      </button>

                      <button
                        type="button"
                        onClick={slide.secondaryCta.onClick}
                        className={`inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm sm:text-base font-bold active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap ${slide.secondaryCta.colorClass}`}
                      >
                        <SecondaryIcon className="w-5 h-5 shrink-0" />
                        <span>{slide.secondaryCta.label}</span>
                      </button>

                      {slide.tertiaryCta && TertiaryIcon && (
                        <button
                          type="button"
                          onClick={slide.tertiaryCta.onClick}
                          className={`inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm sm:text-base font-semibold active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap ${slide.tertiaryCta.colorClass}`}
                        >
                          <TertiaryIcon className="w-4 h-4 shrink-0" />
                          <span>{slide.tertiaryCta.label}</span>
                        </button>
                      )}
                    </div>

                    {/* Trust, Emergency Hotline (CISP 111) & Subtle Slide Progress */}
                    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs sm:text-sm text-slate-600 pt-1">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        <span className="inline-flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                          <span>Anónimo ou com nome — você escolhe</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-semibold text-blue-900 tabular-nums">
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <a href="tel:111" className="hover:underline font-bold">
                            111 CISP
                          </a>
                          <span aria-hidden="true">·</span>
                          <a href="tel:113" className="hover:underline">
                            113 Polícia
                          </a>
                          <span aria-hidden="true">·</span>
                          <a href="tel:115" className="hover:underline">
                            115 Bombeiros
                          </a>
                          <span aria-hidden="true">·</span>
                          <a href="tel:15015" className="hover:underline">
                            15015 SOS Criança
                          </a>
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5" aria-label="Indicador de slide">
                        {slides.map((s, idx) => (
                          <button
                            key={s.id}
                            type="button"
                            aria-label={`Ir para slide ${idx + 1}`}
                            onClick={() => {
                              setIsPaused(true);
                              setActiveSlideIndex(idx);
                            }}
                            className={`h-1.5 rounded-full transition-all cursor-pointer ${
                              idx === activeSlideIndex
                                ? 'w-6 bg-blue-700'
                                : 'w-2 bg-slate-300 hover:bg-slate-400'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right: Slide Documentary Photograph (Preloaded, Never Disappears) */}
                <div className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 min-h-[290px] lg:min-h-[420px]">
                  <img
                    src={slide.imageUrl}
                    alt={slide.imageAlt}
                    loading="eager"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-5 sm:p-6 text-white space-y-2">
                    <p className="text-xs font-medium text-blue-300">{slide.imageCaption}</p>
                    <div className="grid grid-cols-3 gap-3 pt-1">
                      <div>
                        <p className="text-xl sm:text-2xl font-bold tabular-nums">
                          {metrics.peopleHelped.toLocaleString('pt-AO')}
                        </p>
                        <p className="text-xs text-slate-200">pessoas apoiadas</p>
                      </div>
                      <div>
                        <p className="text-xl sm:text-2xl font-bold tabular-nums">
                          {activeRequestsCount}
                        </p>
                        <p className="text-xs text-slate-200">casos no mapa</p>
                      </div>
                      <div>
                        <p className="text-xl sm:text-2xl font-bold tabular-nums">
                          {supportPointsCount}
                        </p>
                        <p className="text-xs text-slate-200">pontos gratuitos</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Prominent Privacy-by-Design Choice Callout: "Anónimo ou Identificado — A Pessoa é Que Sabe" */}
      <div className="bg-slate-950 text-white rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start gap-3.5 max-w-2xl">
          <div className="w-10 h-10 rounded-xl bg-blue-600/20 text-blue-300 flex items-center justify-center shrink-0 mt-0.5">
            <EyeOff className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-white">
              Tudo pode ser 100% anónimo ou identificado — você é quem escolhe
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Cidadãos não precisam de criar conta nem fazer login para pedir ajuda, denunciar problemas de segurança, água ou luz, ou ajudar um vizinho. Se quiser manter total anonimato, o sistema gera apenas um PIN local. Se representar uma ONG, Igreja, Empresa ou Governo, pode criar conta verificada.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenHelpWizard}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-red-600 hover:bg-red-700 text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <EyeOff className="w-4 h-4 shrink-0" />
            <span>Pedir Ajuda (Anónimo ou não)</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenReportModal('seguranca')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Denunciar Sem Conta</span>
          </button>
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <UserCheck className="w-4 h-4 shrink-0" />
            <span>Entidade Verificada</span>
          </button>
        </div>
      </div>

      {/* 4-Column Quick-Path Action Strip ("Escolha o que precisa agora") */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={onOpenHelpWizard}
          className="text-left bg-white hover:bg-red-50/40 rounded-2xl border border-slate-200 hover:border-red-300 p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer group"
        >
          <div className="space-y-1.5">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 flex items-center justify-center">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-slate-950 pt-1">1. Pedir Ajuda Social</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Falta comida, remédios, abrigo ou escola? Pode pedir sem dar nome nem telefone — você decide.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-700 group-hover:translate-x-0.5 transition-transform">
            <span>Pedir grátis (sem login)</span>
            <ArrowRight className="w-4 h-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenWantToHelpModal}
          className="text-left bg-white hover:bg-blue-50/40 rounded-2xl border border-slate-200 hover:border-blue-300 p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer group"
        >
          <div className="space-y-1.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
              <Heart className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-slate-950 pt-1">2. Quero Ajudar</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Ajude uma família anonimamente no mapa, faça uma doação ou registe a sua organização.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 group-hover:translate-x-0.5 transition-transform">
            <span>Escolher como ajudar</span>
            <ArrowRight className="w-4 h-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenSafetyTab('seguranca')}
          className="text-left bg-white hover:bg-blue-50/40 rounded-2xl border border-slate-200 hover:border-blue-300 p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer group"
        >
          <div className="space-y-1.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-800 flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-slate-950 pt-1">
              3. Denúncias: Segurança, Água e Luz
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Painéis separados para Segurança (CISP 111), Água e Luz. Anónimo ou identificado, como preferir.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-800 group-hover:translate-x-0.5 transition-transform">
            <span>Abrir painéis separados</span>
            <ArrowRight className="w-4 h-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenPlatformSupportModal}
          className="text-left bg-white hover:bg-teal-50/40 rounded-2xl border border-slate-200 hover:border-teal-300 p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer group"
        >
          <div className="space-y-1.5">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
              <Server className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-slate-950 pt-1">4. Manter o Site no Ar</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Projeto gratuito e independente. Apoie os custos de servidores e mapas por IBAN ou Multicaixa Express.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 group-hover:translate-x-0.5 transition-transform">
            <span>Apoiar a plataforma</span>
            <ArrowRight className="w-4 h-4" />
          </span>
        </button>
      </div>
    </section>
  );
};

interface HomeGuideSectionsProps {
  sdgCounts?: Record<number, number>;
  onSelectCategoryAndScroll: (category: SocialCategory) => void;
  onOpenHelpWizard: () => void;
  onOpenWantToHelpModal: () => void;
  onOpenDonationModal: () => void;
  onOpenPlatformSupportModal: () => void;
  onOpenVolunteersTab: () => void;
  onOpenAuthModal: () => void;
}

export const HomeGuideSections: React.FC<HomeGuideSectionsProps> = ({
  sdgCounts = {},
  onSelectCategoryAndScroll,
  onOpenHelpWizard,
  onOpenWantToHelpModal,
  onOpenDonationModal,
  onOpenPlatformSupportModal,
  onOpenVolunteersTab,
  onOpenAuthModal,
}) => {
  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
      {/* Section 1: How It Works in 3 Plain Steps (Hybrid Access Explained) */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 lg:p-10 space-y-6">
        <div className="max-w-2xl space-y-1.5">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-950">
            Como funciona o MapaJuda em 3 passos simples
          </h2>
          <p className="text-sm sm:text-base text-slate-600">
            Qualquer cidadão usa sem criar conta — anónimo ou identificado, como preferir. Organizações criam conta verificada para resolver casos em lote.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
          <div className="space-y-2 border-t border-slate-200 pt-4">
            <p className="text-sm font-bold text-red-700 tabular-nums">01. Sem barreiras (Anónimo ou não)</p>
            <h3 className="text-lg font-bold text-slate-950">Peça ajuda ou denuncie sem login</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Registe pedidos sociais ou denúncias de Segurança (CISP 111), Água e Luz em menos de 2 minutos. Pode ficar 100% anónimo (com PIN local) ou identificar-se — você decide.
            </p>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-4">
            <p className="text-sm font-bold text-blue-700 tabular-nums">02. Privacidade automática</p>
            <h3 className="text-lg font-bold text-slate-950">A sua casa nunca fica exposta</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              O mapa aplica um raio aproximado (~600 metros), oculta contactos pessoais e remove automaticamente metadados EXIF/GPS de qualquer foto de resolução.
            </p>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-4">
            <p className="text-sm font-bold text-blue-800 tabular-nums">03. Entidades Verificadas no terreno</p>
            <h3 className="text-lg font-bold text-slate-950">Voluntários e ONGs resolvem</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Vizinhos anónimos, ONGs, Igrejas, Cooperativas, Empresas e Administrações Municipais assumem casos (Laranja) e comprovam a conclusão (Azul Claro) com transparência.
            </p>
          </div>
        </div>
      </section>

      {/* Section 2: All Angolan Social & Public Service Areas */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-950">
              Todas as áreas sociais e serviços públicos num só lugar
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Clique numa área abaixo para filtrar imediatamente o mapa (Água, Luz e Segurança Pública têm canais separados).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {SOCIAL_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategoryAndScroll(cat.id)}
              className="text-left bg-white rounded-2xl border border-slate-200 hover:border-slate-400 p-5 space-y-2 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-base font-bold text-slate-950">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: cat.pinColor }}
                    aria-hidden="true"
                  />
                  <span>{cat.label}</span>
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-slate-900 transition-colors shrink-0" />
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {cat.description}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Section 3: UN Sustainable Development Goals (ODS da ONU) Covered in Angola */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 lg:p-10 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="space-y-1.5 max-w-3xl">
            <p className="text-xs font-semibold text-sky-800 inline-flex items-center gap-1.5">
              <Globe2 className="w-4 h-4 shrink-0" />
              <span>Agenda 2030 das Nações Unidas em Angola</span>
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-950">
              Objetivos de Desenvolvimento Sustentável (ODS da ONU) que o MapaJuda cobre
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Cada pedido de ajuda, denúncia de água ou luz, campanha solidária e alerta ao CISP 111 contribui diretamente para 10 ODS prioritários da ONU em Angola.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
            10 de 17 ODS cobertos diretamente
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {UN_SDGS_ANGOLA.map((sdg) => {
            const clickable = Boolean(sdg.linkedCategory);
            const registeredCount = sdgCounts[sdg.number] ?? 0;
            return (
              <div
                key={sdg.number}
                className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3 bg-slate-50/40"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-9 h-9 rounded-lg text-white font-extrabold text-sm flex items-center justify-center shrink-0 tabular-nums"
                      style={{ backgroundColor: sdg.color }}
                    >
                      {sdg.number}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-slate-500 tabular-nums">
                        {sdg.code}
                      </div>
                      <h3 className="text-xs font-bold text-slate-950 leading-snug">
                        {sdg.title}
                      </h3>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{sdg.angolaImpact}</p>
                </div>

                <div className="pt-2 border-t border-slate-200/80 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-base font-extrabold text-slate-950 tabular-nums">
                      {registeredCount}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">
                      {registeredCount === 1 ? 'registo no sistema' : 'registos no sistema'}
                    </span>
                  </div>

                  {clickable && sdg.linkedCategory ? (
                    <button
                      type="button"
                      onClick={() => onSelectCategoryAndScroll(sdg.linkedCategory!)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800 hover:text-blue-700 cursor-pointer"
                    >
                      <span>Ver no mapa</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenAuthModal}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800 hover:text-blue-700 cursor-pointer"
                    >
                      <span>Juntar parceria</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 4: Clear Final Conversion Callout */}
      <section className="bg-slate-950 text-white rounded-2xl p-6 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-bold text-white">
            Juntos respondemos mais rápido em cada bairro de Angola
          </h2>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Use de forma 100% anónima ou identificada — a pessoa é que decide. Pode pedir apoio, ajudar vizinhos, registar a sua instituição ou ajudar a manter o MapaJuda no ar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenHelpWizard}
            className="px-5 py-3.5 rounded-xl text-sm font-bold bg-red-600 text-white hover:bg-red-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            Preciso de Ajuda
          </button>
          <button
            type="button"
            onClick={onOpenWantToHelpModal}
            className="px-5 py-3.5 rounded-xl text-sm font-bold bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            Quero Ajudar
          </button>
          <button
            type="button"
            onClick={onOpenDonationModal}
            className="px-5 py-3.5 rounded-xl text-sm font-bold bg-white/10 text-white hover:bg-white/20 border border-white/15 transition-colors cursor-pointer whitespace-nowrap"
          >
            Doar a Campanhas
          </button>
          <button
            type="button"
            onClick={onOpenPlatformSupportModal}
            className="px-5 py-3.5 rounded-xl text-sm font-bold bg-white/10 text-white hover:bg-white/20 border border-white/15 transition-colors cursor-pointer whitespace-nowrap"
          >
            Manter o Site no Ar
          </button>
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="px-5 py-3.5 rounded-xl text-sm font-bold bg-white text-slate-950 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            Registar Entidade
          </button>
        </div>
      </section>
    </div>
  );
};
