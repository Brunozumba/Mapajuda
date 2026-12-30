import type { PageTextsConfig, StaffAccessLevel, StaffPermission } from '../types/index.ts';

export const DEFAULT_PAGE_TEXTS: PageTextsConfig = {
  homeHeroBadge: 'Plataforma de Ajuda Social · 18 Províncias de Angola',
  homeHeroTitle: 'Unir quem precisa de ajuda a quem pode estender a mão',
  homeHeroSubtitle:
    'Mapeie pedidos de ajuda social — alimentação, água, saúde, habitação, educação e emprego — e conecte-se com ONGs, igrejas, empresas e voluntários verificados em tempo real.',
  homePrimaryCta: 'Pedir Ajuda Social',
  homeSecondaryCta: 'Explorar Mapa Solidário',
  mapSectionTitle: 'Mapa Solidário de Angola',
  mapSectionSubtitle:
    'Visualize pedidos de ajuda social ativos, campanhas e pontos de apoio verificados em todas as províncias.',
  pointsSectionTitle: 'Pontos Oficiais de Apoio e Recolha',
  pointsSectionSubtitle:
    'Encontre igrejas, associações, bancos alimentares e centros comunitários abertos perto de si.',
  campaignsSectionTitle: 'Campanhas Solidárias e Grupos de Ajuda',
  campaignsSectionSubtitle:
    'Apoie campanhas transparentes ou junte-se a grupos locais de recolha de bens essenciais.',
  volunteersSectionTitle: 'Rede de Voluntariado Comunitário',
  volunteersSectionSubtitle:
    'Registe a sua disponibilidade ou participe em missões práticas de entrega e apoio social.',
  impactSectionTitle: 'Transparência e Impacto Social Real',
  impactSectionSubtitle:
    'Acompanhe indicadores públicos, casos resolvidos e o alinhamento com os Objetivos de Desenvolvimento Sustentável (ODS).',
  footerTagline:
    'Rede aberta de ajuda social, solidariedade comunitária e transparência para Angola.',
  footerDisclaimer:
    'O MapaJuda é uma plataforma colaborativa independente dedicada exclusivamente à ajuda social e solidariedade comunitária em Angola.',
};

export const ALL_STAFF_PERMISSIONS: StaffPermission[] = [
  'dashboard',
  'requests',
  'accounts',
  'campaigns',
  'broadcasts',
  'cms',
  'analytics',
  'logs',
  'staff',
  'settings',
];

export const STAFF_PERMISSION_LABELS: Record<StaffPermission, { label: string; description: string }> = {
  dashboard: { label: 'Dashboard Executivo', description: 'KPIs globais, gráficos e resumo operacional' },
  requests: { label: 'Pedidos de Ajuda', description: 'Criar, editar, aprovar, moderar e eliminar pedidos sociais' },
  accounts: { label: 'Contas & Entidades', description: 'Aprovar, suspender, bloquear, banir e eliminar contas' },
  campaigns: { label: 'Campanhas, Grupos & Pontos', description: 'CRUD completo de campanhas, grupos e pontos de apoio' },
  broadcasts: { label: 'Notificações, Popups & CTAs', description: 'Criar e ativar anúncios, popups, alertas e publicidades' },
  cms: { label: 'Textos das Páginas (CMS)', description: 'Editar títulos, subtítulos e CTAs de todas as páginas' },
  analytics: { label: 'Visitas & Analítica', description: 'Visualizar visitas totais, sessões e páginas mais vistas' },
  logs: { label: 'Logs & Eventos', description: 'Consultar auditoria completa de ações e eventos do sistema' },
  staff: { label: 'Funcionários & Acessos', description: 'Gerir equipa interna e níveis de permissão RBAC' },
  settings: { label: 'Definições & Legal', description: 'Configurações globais, apoio ao servidor e termos legais' },
};

export const ACCESS_LEVEL_PRESETS: Record<
  StaffAccessLevel,
  { label: string; description: string; defaultPermissions: StaffPermission[] }
> = {
  super_admin: {
    label: 'Super Administrador',
    description: 'Acesso irrestrito a todos os módulos, equipa e definições críticas.',
    defaultPermissions: [...ALL_STAFF_PERMISSIONS],
  },
  moderator: {
    label: 'Moderador de Operações',
    description: 'Modera pedidos, aprova/suspende/bane contas e gere campanhas e pontos.',
    defaultPermissions: ['dashboard', 'requests', 'accounts', 'campaigns', 'logs'],
  },
  content_editor: {
    label: 'Editor de Conteúdo & Comunicação',
    description: 'Gere textos das páginas, notificações, popups, anúncios e CTAs.',
    defaultPermissions: ['dashboard', 'broadcasts', 'cms', 'campaigns'],
  },
  support_agent: {
    label: 'Agente de Suporte & Verificação',
    description: 'Acompanha pedidos comunitários, entidades parceiras e pontos de apoio.',
    defaultPermissions: ['dashboard', 'requests', 'accounts'],
  },
  analyst: {
    label: 'Analista de Dados & Auditoria',
    description: 'Consulta dashboards, visitas do sistema e registos de auditoria.',
    defaultPermissions: ['dashboard', 'analytics', 'logs'],
  },
};
