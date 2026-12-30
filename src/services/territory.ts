import type { Country, Region, Municipality } from '../types/index.ts';

export const COUNTRIES: Country[] = [
  {
    id: 'ao',
    code: 'AO',
    name: 'Angola',
    phoneCode: '+244',
    currencyCode: 'AOA',
    currencySymbol: 'Kz',
    isActive: true,
  },
];

export const REGIONS_ANGOLA: Region[] = [
  { id: 'ao-lda', countryId: 'ao', name: 'Luanda', code: 'LDA', centerLat: -8.8383, centerLng: 13.2344 },
  { id: 'ao-bng', countryId: 'ao', name: 'Benguela', code: 'BNG', centerLat: -12.5763, centerLng: 13.4055 },
  { id: 'ao-hua', countryId: 'ao', name: 'Huambo', code: 'HUA', centerLat: -12.7761, centerLng: 15.7392 },
  { id: 'ao-hui', countryId: 'ao', name: 'Huíla', code: 'HUI', centerLat: -14.9172, centerLng: 13.5456 },
  { id: 'ao-cab', countryId: 'ao', name: 'Cabinda', code: 'CAB', centerLat: -5.5568, centerLng: 12.1974 },
  { id: 'ao-cun', countryId: 'ao', name: 'Cunene', code: 'CUN', centerLat: -17.0667, centerLng: 15.7333 },
  { id: 'ao-nam', countryId: 'ao', name: 'Namibe', code: 'NAM', centerLat: -15.1961, centerLng: 12.1522 },
  { id: 'ao-uig', countryId: 'ao', name: 'Uíge', code: 'UIG', centerLat: -7.6086, centerLng: 15.0614 },
  { id: 'ao-mal', countryId: 'ao', name: 'Malanje', code: 'MAL', centerLat: -9.5402, centerLng: 16.3410 },
  { id: 'ao-kzs', countryId: 'ao', name: 'Cuanza Sul', code: 'KZS', centerLat: -11.2061, centerLng: 13.8437 },
  { id: 'ao-kzn', countryId: 'ao', name: 'Cuanza Norte', code: 'KZN', centerLat: -9.2978, centerLng: 14.9116 },
  { id: 'ao-bie', countryId: 'ao', name: 'Bié', code: 'BIE', centerLat: -12.3833, centerLng: 16.9333 },
  { id: 'ao-mox', countryId: 'ao', name: 'Moxico', code: 'MOX', centerLat: -11.7833, centerLng: 19.9167 },
  { id: 'ao-lno', countryId: 'ao', name: 'Lunda Norte', code: 'LNO', centerLat: -7.3667, centerLng: 20.8333 },
  { id: 'ao-lsu', countryId: 'ao', name: 'Lunda Sul', code: 'LSU', centerLat: -9.6500, centerLng: 20.3833 },
  { id: 'ao-zai', countryId: 'ao', name: 'Zaire', code: 'ZAI', centerLat: -6.2670, centerLng: 14.2401 },
  { id: 'ao-ccu', countryId: 'ao', name: 'Cuando Cubango', code: 'CCU', centerLat: -14.6585, centerLng: 17.6910 },
  { id: 'ao-bgo', countryId: 'ao', name: 'Bengo', code: 'BGO', centerLat: -8.5785, centerLng: 13.6643 },
];

export const ALL_REGIONS: Region[] = REGIONS_ANGOLA;

export const MUNICIPALITIES_MAP: Record<string, Municipality[]> = {
  'ao-lda': [
    { id: 'm-cazenga', regionId: 'ao-lda', name: 'Cazenga' },
    { id: 'm-viana', regionId: 'ao-lda', name: 'Viana' },
    { id: 'm-luanda', regionId: 'ao-lda', name: 'Luanda (Maianga / Ingombota)' },
    { id: 'm-sambizanga', regionId: 'ao-lda', name: 'Sambizanga' },
    { id: 'm-kilamba', regionId: 'ao-lda', name: 'Kilamba Kiaxi' },
    { id: 'm-cacuaco', regionId: 'ao-lda', name: 'Cacuaco' },
    { id: 'm-belas', regionId: 'ao-lda', name: 'Belas' },
    { id: 'm-talatona', regionId: 'ao-lda', name: 'Talatona' },
    { id: 'm-icolo', regionId: 'ao-lda', name: 'Icolo e Bengo' },
    { id: 'm-quissama', regionId: 'ao-lda', name: 'Quiçama' },
  ],
  'ao-bng': [
    { id: 'm-benguela', regionId: 'ao-bng', name: 'Benguela' },
    { id: 'm-lobito', regionId: 'ao-bng', name: 'Lobito' },
    { id: 'm-catumbela', regionId: 'ao-bng', name: 'Catumbela' },
    { id: 'm-baiafarta', regionId: 'ao-bng', name: 'Baía Farta' },
    { id: 'm-cubal', regionId: 'ao-bng', name: 'Cubal' },
  ],
  'ao-hua': [
    { id: 'm-huambo', regionId: 'ao-hua', name: 'Huambo' },
    { id: 'm-caala', regionId: 'ao-hua', name: 'Caála' },
    { id: 'm-bailundo', regionId: 'ao-hua', name: 'Bailundo' },
    { id: 'm-longonjo', regionId: 'ao-hua', name: 'Longonjo' },
  ],
  'ao-hui': [
    { id: 'm-lubango', regionId: 'ao-hui', name: 'Lubango' },
    { id: 'm-matala', regionId: 'ao-hui', name: 'Matala' },
    { id: 'm-chibia', regionId: 'ao-hui', name: 'Chibia' },
    { id: 'm-humpata', regionId: 'ao-hui', name: 'Humpata' },
  ],
  'ao-cab': [
    { id: 'm-cabinda', regionId: 'ao-cab', name: 'Cabinda' },
    { id: 'm-cacongo', regionId: 'ao-cab', name: 'Cacongo' },
    { id: 'm-buco-zau', regionId: 'ao-cab', name: 'Buco-Zau' },
  ],
  'ao-cun': [
    { id: 'm-ondjiva', regionId: 'ao-cun', name: 'Cuanhama (Ondjiva)' },
    { id: 'm-cahama', regionId: 'ao-cun', name: 'Cahama' },
    { id: 'm-ombadja', regionId: 'ao-cun', name: 'Ombadja' },
  ],
  'ao-nam': [
    { id: 'm-mocamedes', regionId: 'ao-nam', name: 'Moçâmedes' },
    { id: 'm-tombwa', regionId: 'ao-nam', name: 'Tômbwa' },
    { id: 'm-bibala', regionId: 'ao-nam', name: 'Bibala' },
  ],
  'ao-uig': [
    { id: 'm-uige', regionId: 'ao-uig', name: 'Uíge' },
    { id: 'm-negage', regionId: 'ao-uig', name: 'Negage' },
    { id: 'm-maquela', regionId: 'ao-uig', name: 'Maquela do Zombo' },
  ],
  'ao-mal': [
    { id: 'm-malanje', regionId: 'ao-mal', name: 'Malanje' },
    { id: 'm-cacuso', regionId: 'ao-mal', name: 'Cacuso' },
    { id: 'm-calandula', regionId: 'ao-mal', name: 'Calandula' },
  ],
  'ao-kzs': [
    { id: 'm-sumbe', regionId: 'ao-kzs', name: 'Sumbe' },
    { id: 'm-porto-amboim', regionId: 'ao-kzs', name: 'Porto Amboim' },
    { id: 'm-gabela', regionId: 'ao-kzs', name: 'Amboim (Gabela)' },
  ],
  'ao-bie': [
    { id: 'm-cuito', regionId: 'ao-bie', name: 'Cuito' },
    { id: 'm-andulo', regionId: 'ao-bie', name: 'Andulo' },
  ],
  'ao-mox': [
    { id: 'm-luena', regionId: 'ao-mox', name: 'Moxico (Luena)' },
    { id: 'm-luau', regionId: 'ao-mox', name: 'Luau' },
  ],
  'ao-bgo': [
    { id: 'm-caxito', regionId: 'ao-bgo', name: 'Dande (Caxito)' },
    { id: 'm-ambriz', regionId: 'ao-bgo', name: 'Ambriz' },
  ],
};

export function getMunicipalitiesForProvince(provinceName: string): string[] {
  const region = REGIONS_ANGOLA.find(
    (r) => r.name.toLowerCase() === provinceName.toLowerCase() || r.id === provinceName
  );
  if (!region) return ['Centro Urbano'];
  const list = MUNICIPALITIES_MAP[region.id];
  if (!list || list.length === 0) return [region.name];
  return list.map((m) => m.name);
}

export const CURRENCY_RATES_TO_AOA: Record<string, number> = {
  AOA: 1,
  USD: 915,
  EUR: 990,
};

export function formatCurrency(amount: number, currencyCode = 'AOA'): string {
  const symbols: Record<string, string> = {
    AOA: 'Kz',
    USD: '$',
    EUR: '€',
  };
  const symbol = symbols[currencyCode] || currencyCode;
  return `${new Intl.NumberFormat('pt-AO').format(Math.round(amount))} ${symbol}`;
}
