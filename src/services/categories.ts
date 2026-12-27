import { SocialCategory } from '../types';

export interface SocialCategoryMeta {
  id: SocialCategory;
  label: string;
  shortLabel: string;
  description: string;
  pinColor: string;
  textColor: string;
  bgSubtle: string;
  sampleNeeds: string[];
}

export const SOCIAL_CATEGORIES: SocialCategoryMeta[] = [
  {
    id: 'alimentacao',
    label: 'Alimentação e Fome',
    shortLabel: 'Alimentação',
    description: 'Cestas básicas, refeições quentes, leite infantil e apoio nutricional.',
    pinColor: '#DC2626',
    textColor: 'text-red-700',
    bgSubtle: 'bg-red-50',
    sampleNeeds: ['Cesta básica', 'Arroz e feijão', 'Fuba de milho / bombó', 'Leite infantil', 'Refeição pronta'],
  },
  {
    id: 'agua',
    label: 'Água Potável e Saneamento',
    shortLabel: 'Água',
    description: 'Denúncias de falta de água, rotura de condutas, chafarizes avariados e cisternas comunitárias.',
    pinColor: '#0284C7',
    textColor: 'text-sky-700',
    bgSubtle: 'bg-sky-50',
    sampleNeeds: [
      'Falta de abastecimento de água',
      'Rotura de conduta / fuga de água',
      'Chafariz comunitário avariado',
      'Abastecimento por cisterna / bidões',
      'Saneamento ou esgoto entupido',
    ],
  },
  {
    id: 'energia',
    label: 'Energia e Luz Elétrica',
    shortLabel: 'Luz / Energia',
    description: 'Denúncias de postes apagados, cortes de energia elétrica, transformadores avariados e cabos caídos.',
    pinColor: '#EA580C',
    textColor: 'text-orange-700',
    bgSubtle: 'bg-orange-50',
    sampleNeeds: [
      'Corte prolongado de energia elétrica',
      'Postes de iluminação pública apagados',
      'Transformador ou PT avariado',
      'Fios elétricos caídos / risco de choque',
      'Oscilação grave de tensão na rede',
    ],
  },
  {
    id: 'saude',
    label: 'Saúde e Medicamentos',
    shortLabel: 'Saúde',
    description: 'Medicamentos essenciais, malária, consultas, exames e apoio materno.',
    pinColor: '#E11D48',
    textColor: 'text-rose-700',
    bgSubtle: 'bg-rose-50',
    sampleNeeds: ['Medicamentos básicos', 'Tratamento de malária', 'Consulta pediátrica', 'Fraldas e kit maternidade', 'Doação de sangue'],
  },
  {
    id: 'habitacao',
    label: 'Habitação e Emergências',
    shortLabel: 'Habitação',
    description: 'Abrigo após chuvas ou ravinas, telhado, colchões, cobertores e reconstrução.',
    pinColor: '#D97706',
    textColor: 'text-amber-700',
    bgSubtle: 'bg-amber-50',
    sampleNeeds: ['Abrigo temporário', 'Chapas de zinco', 'Colchões e cobertores', 'Apoio pós-chuvas / inundação'],
  },
  {
    id: 'educacao',
    label: 'Educação e Material Escolar',
    shortLabel: 'Educação',
    description: 'Cadernos, livros, mochilas, uniformes, explicações e apoio a estudantes.',
    pinColor: '#4F46E5',
    textColor: 'text-indigo-700',
    bgSubtle: 'bg-indigo-50',
    sampleNeeds: ['Cadernos e lápis', 'Mochila e uniforme', 'Livros escolares', 'Explicações gratuitas'],
  },
  {
    id: 'emprego',
    label: 'Emprego e Formação',
    shortLabel: 'Emprego',
    description: 'Oportunidades de trabalho, cursos práticos e ferramentas para gerar renda.',
    pinColor: '#7C3AED',
    textColor: 'text-violet-700',
    bgSubtle: 'bg-violet-50',
    sampleNeeds: ['Vaga de trabalho', 'Curso profissional', 'Kit de trabalho / ferramentas', 'Micro-apoio para comércio'],
  },
  {
    id: 'vulneraveis',
    label: 'Idosos, Crianças e Deficiência',
    shortLabel: 'Proteção Social',
    description: 'Cadeiras de rodas, muletas, óculos, apoio a órfãos e acompanhamento a idosos.',
    pinColor: '#BE185D',
    textColor: 'text-pink-700',
    bgSubtle: 'bg-pink-50',
    sampleNeeds: ['Cadeira de rodas / muletas', 'Acompanhamento a idoso', 'Roupas e calçado infantil', 'Óculos ou próteses'],
  },
  {
    id: 'seguranca',
    label: 'Segurança Pública (CISP 111)',
    shortLabel: 'Segurança',
    description: 'Denúncias anónimas de assaltos, zonas de risco, violência doméstica e proteção urgente (CISP 111).',
    pinColor: '#1E40AF',
    textColor: 'text-blue-800',
    bgSubtle: 'bg-blue-50',
    sampleNeeds: [
      'Alerta de assaltos / zona perigosa',
      'Violência doméstica / proteção familiar',
      'Proteção de crianças (SOS 15015)',
      'Burla, extorsão ou vandalismo',
      'Pedido de patrulhamento / CISP 111',
    ],
  },
];

export const SOCIAL_CATEGORY_MAP: Record<SocialCategory, SocialCategoryMeta> = SOCIAL_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<SocialCategory, SocialCategoryMeta>
);

export function getCategoryMeta(category?: string): SocialCategoryMeta {
  if (category && category in SOCIAL_CATEGORY_MAP) {
    return SOCIAL_CATEGORY_MAP[category as SocialCategory];
  }
  return SOCIAL_CATEGORY_MAP.alimentacao;
}
