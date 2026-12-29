import { internalMutation } from './lib/server';

const OFFICIAL_CATEGORIES = [
  { slug: 'alimentacao' as const, labelPt: 'Alimentação & Água', labelEn: 'Food & Water', colorHex: '#EA580C', sdgNumbers: [1, 2, 12], sortOrder: 1 },
  { slug: 'agua' as const, labelPt: 'Água Potável', labelEn: 'Clean Water', colorHex: '#0284C7', sdgNumbers: [6, 11], sortOrder: 2 },
  { slug: 'energia' as const, labelPt: 'Energia & Iluminação', labelEn: 'Energy & Power', colorHex: '#D97706', sdgNumbers: [7, 9, 11], sortOrder: 3 },
  { slug: 'saude' as const, labelPt: 'Saúde & Medicamentos', labelEn: 'Health & Medicine', colorHex: '#DC2626', sdgNumbers: [3], sortOrder: 4 },
  { slug: 'habitacao' as const, labelPt: 'Habitação & Abrigo', labelEn: 'Housing & Shelter', colorHex: '#7C3AED', sdgNumbers: [1, 11], sortOrder: 5 },
  { slug: 'educacao' as const, labelPt: 'Educação & Material', labelEn: 'Education', colorHex: '#2563EB', sdgNumbers: [4, 10], sortOrder: 6 },
  { slug: 'emprego' as const, labelPt: 'Emprego & Formação', labelEn: 'Jobs & Skills', colorHex: '#0F766E', sdgNumbers: [8, 10], sortOrder: 7 },
  { slug: 'vulneraveis' as const, labelPt: 'Apoio a Vulneráveis', labelEn: 'Vulnerable Support', colorHex: '#BE185D', sdgNumbers: [1, 5, 10], sortOrder: 8 },
  { slug: 'seguranca' as const, labelPt: 'Segurança Pública', labelEn: 'Public Safety', colorHex: '#B91C1C', sdgNumbers: [11, 16], sortOrder: 9 },
];

const ANGOLA_PROVINCES = [
  { province: 'Luanda', municipality: 'Luanda', centerLat: -8.8383, centerLng: 13.2344 },
  { province: 'Benguela', municipality: 'Benguela', centerLat: -12.5763, centerLng: 13.4055 },
  { province: 'Huambo', municipality: 'Huambo', centerLat: -12.7761, centerLng: 15.7392 },
  { province: 'Huíla', municipality: 'Lubango', centerLat: -14.9172, centerLng: 13.4925 },
  { province: 'Cabinda', municipality: 'Cabinda', centerLat: -5.55, centerLng: 12.2 },
  { province: 'Cuanza Norte', municipality: 'Ndalatando', centerLat: -9.2978, centerLng: 14.9116 },
  { province: 'Cuanza Sul', municipality: 'Sumbe', centerLat: -11.2061, centerLng: 13.8437 },
  { province: 'Bié', municipality: 'Cuito', centerLat: -12.3833, centerLng: 16.9333 },
  { province: 'Malanje', municipality: 'Malanje', centerLat: -9.5402, centerLng: 16.341 },
  { province: 'Uíge', municipality: 'Uíge', centerLat: -7.6087, centerLng: 15.0613 },
  { province: 'Zaire', municipality: 'Mbanza Congo', centerLat: -6.267, centerLng: 14.2401 },
  { province: 'Lunda Norte', municipality: 'Dundo', centerLat: -7.38, centerLng: 20.83 },
  { province: 'Lunda Sul', municipality: 'Saurimo', centerLat: -9.6608, centerLng: 20.3916 },
  { province: 'Moxico', municipality: 'Luena', centerLat: -11.7833, centerLng: 19.9167 },
  { province: 'Cuando Cubango', municipality: 'Menongue', centerLat: -14.6585, centerLng: 17.691 },
  { province: 'Cunene', municipality: 'Ondjiva', centerLat: -17.0667, centerLng: 15.7333 },
  { province: 'Namibe', municipality: 'Moçâmedes', centerLat: -15.1961, centerLng: 12.1522 },
  { province: 'Bengo', municipality: 'Caxito', centerLat: -8.5785, centerLng: 13.6643 },
];

/**
 * Idempotent seed for core reference data (categories, 18 provinces, default siteSettings).
 * Safe to re-run without overwriting existing customised records.
 */
export const seedReferenceData = internalMutation({
  args: {},
  handler: async (ctx) => {
    let insertedCategories = 0;
    for (const cat of OFFICIAL_CATEGORIES) {
      const exists = await ctx.db
        .query('categories')
        .withIndex('by_slug', (q) => q.eq('slug', cat.slug))
        .unique();
      if (!exists) {
        await ctx.db.insert('categories', { ...cat, active: true });
        insertedCategories += 1;
      }
    }

    let insertedLocations = 0;
    for (const loc of ANGOLA_PROVINCES) {
      const exists = await ctx.db
        .query('locations')
        .withIndex('by_province_municipality', (q) =>
          q.eq('province', loc.province).eq('municipality', loc.municipality)
        )
        .unique();
      if (!exists) {
        await ctx.db.insert('locations', { ...loc, active: true });
        insertedLocations += 1;
      }
    }

    let settingsCreated = false;
    const existingSettings = await ctx.db
      .query('siteSettings')
      .withIndex('by_key', (q) => q.eq('key', 'primary'))
      .unique();
    if (!existingSettings) {
      await ctx.db.insert('siteSettings', {
        key: 'primary',
        platformTagline:
          'Rede solidária de coordenação humanitária, apoio social e alerta comunitário em Angola.',
        supportPhone: '+244 923 410 220',
        supportEmail: 'suporte@mapajuda.ao',
        announcementBanner: '',
        autoApproveRequests: true,
        allowAnonymousSafetyReports: true,
        enableSafetyAlerts: true,
        maxReportsPerHour: 20,
        legalLastUpdated: new Date().toISOString().slice(0, 10),
        privacyPolicyText:
          'O MapaJuda cumpre a Lei n.º 22/11 de Protecção de Dados Pessoais de Angola. Pedidos anónimos aplicam ofuscação geográfica e remoção de metadados EXIF.',
        termsOfUseText:
          'A plataforma é gratuita para cidadãos e organizações verificadas. É proibida a publicação de dados falsos ou exposição indevida de terceiros.',
        pageTexts: {},
        platformSupport: {
          enabled: true,
          headline: 'Apoie a manutenção gratuita do MapaJuda Angola',
          explanation:
            'A plataforma não cobra taxas sobre pedidos de ajuda nem sobre campanhas verificadas.',
          bankName: 'Banco BAI',
          accountHolder: 'MapaJuda Angola — Iniciativa Cívica',
          ibanAngola: 'AO06 0040 0000 0000 0000 0000 0',
          multicaixaPhone: '+244 923 410 220',
          internationalNote: 'Relatórios de transparência publicados trimestralmente.',
          transparencyReports: [],
        },
        updatedAt: Date.now(),
      });
      settingsCreated = true;
    }

    return { insertedCategories, insertedLocations, settingsCreated };
  },
});
