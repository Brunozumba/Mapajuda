/**
 * Dynamic Route-Aware SEO Manager for MapaJuda Angola.
 * Synchronizes <title>, meta description, canonical URL, Open Graph, Twitter Card,
 * and robots directives (`noindex, nofollow` for private/admin routes) on every view change.
 */

export interface RouteSeoMeta {
  path: string;
  title: string;
  description: string;
  noindex?: boolean;
}

const ROUTE_SEO_MAP: Record<string, RouteSeoMeta> = {
  map: {
    path: '/',
    title: 'MapaJuda Angola — Mapa de Ajuda Social e Solidariedade',
    description:
      'Peça apoio anónimo ou ajude famílias em Angola. Mapa em tempo real de alimentação, água, saúde, habitação, educação e apoio comunitário nas 18 províncias.',
  },
  points: {
    path: '/pontos',
    title: 'Pontos de Apoio Comunitário em Angola | MapaJuda',
    description:
      'Encontre cozinhas comunitárias, chafarizes, postos de saúde e centros verificados de apoio social perto de si em todas as províncias de Angola.',
  },
  campaigns: {
    path: '/campanhas',
    title: 'Campanhas Solidárias e Recolha de Donativos | MapaJuda',
    description:
      'Participe em campanhas solidárias verificadas e grupos locais de recolha de alimentos, medicamentos e bens essenciais em Angola.',
  },
  volunteers: {
    path: '/voluntarios',
    title: 'Voluntariado e Missões Comunitárias | MapaJuda Angola',
    description:
      'Inscreva-se como voluntário no MapaJuda Angola e apoie missões de distribuição de alimentos, água, saúde e solidariedade no seu município.',
  },
  impact: {
    path: '/impacto',
    title: 'Impacto Social e Alinhamento ODS da ONU | MapaJuda',
    description:
      'Acompanhe indicadores transparentes de famílias apoiadas, organizações verificadas e alinhamento com os Objetivos de Desenvolvimento Sustentável em Angola.',
  },
  privacy: {
    path: '/privacidade',
    title: 'Política de Privacidade e Anonimato (Lei n.º 22/11) | MapaJuda',
    description:
      'Conheça como o MapaJuda protege a privacidade dos cidadãos, localização aproximada (~600m) e dados pessoais em conformidade com a Lei n.º 22/11 de Angola.',
  },
  terms: {
    path: '/termos-de-uso',
    title: 'Termos de Uso | MapaJuda Angola',
    description:
      'Termos e condições de utilização da plataforma cívica gratuita MapaJuda Angola para cidadãos, voluntários e organizações parceiras.',
  },
  'org-panel': {
    path: '/painel-organizacao',
    title: 'Painel Institucional de Organizações | MapaJuda',
    description: 'Área reservada a ONG, empresas e instituições parceiras verificadas no MapaJuda.',
    noindex: true,
  },
  admin: {
    path: '/admin',
    title: 'Consola de Gestão | MapaJuda',
    description: 'Área administrativa restrita do MapaJuda Angola.',
    noindex: true,
  },
};

function upsertMetaTag(
  selector: string,
  attrName: 'name' | 'property',
  attrValue: string,
  content: string
): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLinkTag(rel: string, href: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function getRouteSeoMeta(routeKey: string): RouteSeoMeta {
  return ROUTE_SEO_MAP[routeKey] || ROUTE_SEO_MAP.map;
}

export function syncDocumentSeo(routeKey: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const meta = getRouteSeoMeta(routeKey);
  const canonicalUrl = `${window.location.origin}${meta.path}`;

  document.title = meta.title;
  upsertMetaTag('meta[name="description"]', 'name', 'description', meta.description);
  upsertMetaTag(
    'meta[name="robots"]',
    'name',
    'robots',
    meta.noindex
      ? 'noindex, nofollow, noarchive'
      : 'index, follow, max-image-preview:large, max-snippet:-1'
  );
  upsertLinkTag('canonical', canonicalUrl);

  upsertMetaTag('meta[property="og:title"]', 'property', 'og:title', meta.title);
  upsertMetaTag('meta[property="og:description"]', 'property', 'og:description', meta.description);
  upsertMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  upsertMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
  upsertMetaTag(
    'meta[name="twitter:description"]',
    'name',
    'twitter:description',
    meta.description
  );
}
