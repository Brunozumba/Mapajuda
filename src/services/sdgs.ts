import type { SocialCategory } from '../types';

export interface UnSdgItem {
  number: number;
  code: string;
  title: string;
  color: string;
  angolaImpact: string;
  linkedCategory?: SocialCategory;
}

/**
 * Objetivos de Desenvolvimento Sustentável (ODS da ONU — Agenda 2030)
 * diretamente apoiados pelo MapaJuda nas 18 províncias de Angola.
 */
export const UN_SDGS_ANGOLA: UnSdgItem[] = [
  {
    number: 1,
    code: 'ODS 1',
    title: 'Erradicação da Pobreza',
    color: '#E5243B',
    angolaImpact: 'Ligação direta entre famílias vulneráveis, doadores locais e redes de proteção comunitária.',
    linkedCategory: 'vulneraveis',
  },
  {
    number: 2,
    code: 'ODS 2',
    title: 'Fome Zero e Agricultura Sustentável',
    color: '#DDA63A',
    angolaImpact: 'Mapeamento de pedidos de alimentação, cozinhas comunitárias e aproveitamento de excedentes.',
    linkedCategory: 'alimentacao',
  },
  {
    number: 3,
    code: 'ODS 3',
    title: 'Saúde e Bem-Estar',
    color: '#E11D48',
    angolaImpact: 'Apoio em medicamentos essenciais, combate à malária, clínicas móveis e cuidado materno-infantil.',
    linkedCategory: 'saude',
  },
  {
    number: 4,
    code: 'ODS 4',
    title: 'Educação de Qualidade',
    color: '#C5192D',
    angolaImpact: 'Campanhas de recolha de mochilas, cadernos, livros e explicações gratuitas para crianças.',
    linkedCategory: 'educacao',
  },
  {
    number: 6,
    code: 'ODS 6',
    title: 'Água Potável e Saneamento',
    color: '#26BDE2',
    angolaImpact: 'Painel dedicado de denúncias de água, roturas, chafarizes avariados e apoio por cisternas.',
    linkedCategory: 'agua',
  },
  {
    number: 7,
    code: 'ODS 7',
    title: 'Energia Limpa e Acessível',
    color: '#FCC30B',
    angolaImpact: 'Canal separado de denúncias de luz, cortes elétricos, postes apagados e segurança da rede.',
    linkedCategory: 'energia',
  },
  {
    number: 8,
    code: 'ODS 8',
    title: 'Trabalho Decente e Crescimento Económico',
    color: '#A21942',
    angolaImpact: 'Apoio com ferramentas de trabalho, formação prática e oportunidades de emprego nos bairros.',
    linkedCategory: 'emprego',
  },
  {
    number: 11,
    code: 'ODS 11',
    title: 'Cidades e Comunidades Sustentáveis',
    color: '#FD9D24',
    angolaImpact: 'Resposta rápida a chuvas, ravinas, habitação de emergência e bairros mais seguros e iluminados.',
    linkedCategory: 'habitacao',
  },
  {
    number: 16,
    code: 'ODS 16',
    title: 'Paz, Justiça e Instituições Eficazes',
    color: '#00689D',
    angolaImpact: 'Denúncias anónimas de segurança pública, integração com o CISP 111 e proteção de vítimas.',
    linkedCategory: 'seguranca',
  },
  {
    number: 17,
    code: 'ODS 17',
    title: 'Parcerias e Meios de Implementação',
    color: '#19486A',
    angolaImpact: 'União transparente entre ONGs, Empresas, Governo, Voluntários e Cidadãos em todo o país.',
  },
];
