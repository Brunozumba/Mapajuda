export type Language = 'pt' | 'en' | 'fr' | 'sw';

export interface TranslationDictionary {
  appName: string;
  tagline: string;
  nav: {
    home: string;
    map: string;
    needHelp: string;
    wantToHelp: string;
    surplus: string;
    organizations: string;
    campaigns: string;
    distributionPoints: string;
    volunteers: string;
    impact: string;
    about: string;
    login: string;
    register: string;
    dashboard: string;
    logout: string;
  };
  hero: {
    title: string;
    subtitle: string;
    ctaNeedHelp: string;
    ctaWantHelp: string;
    ctaSurplus: string;
    verifiedSubtitle: string;
  };
  stats: {
    peopleHelped: string;
    mealsDistributed: string;
    activeOrgs: string;
    volunteers: string;
    provincesCovered: string;
    surplusRecovered: string;
  };
  filters: {
    all: string;
    country: string;
    province: string;
    municipality: string;
    urgency: string;
    foodCategory: string;
    entityType: string;
    searchArea: string;
    useMyLocation: string;
    radius: string;
    clearFilters: string;
  };
  requestWizard: {
    stepTitle: string;
    step1: string;
    step2: string;
    step3: string;
    step4: string;
    step5: string;
    step6: string;
    step7: string;
    whoNeeds: string;
    whoMyself: string;
    whoFamily: string;
    whoOther: string;
    householdSize: string;
    childrenCount: string;
    elderlyCount: string;
    needsCategories: string;
    urgencyLevel: string;
    locationInfo: string;
    contactInfo: string;
    privacyConsent: string;
    submitRequest: string;
    privacyNotice: string;
    successTitle: string;
    successMessage: string;
  };
  surplusSection: {
    title: string;
    subtitle: string;
    publishSurplus: string;
    reserveFood: string;
    expiresIn: string;
    storage: string;
  };
  distributionSection: {
    title: string;
    subtitle: string;
    openToday: string;
    openNow: string;
    operatingHours: string;
    directions: string;
  };
  campaignsSection: {
    title: string;
    subtitle: string;
    donateNow: string;
    goal: string;
    raised: string;
    beneficiaries: string;
  };
  orgSection: {
    title: string;
    subtitle: string;
    verifiedBadge: string;
    viewProfile: string;
    joinAsPartner: string;
  };
  volunteerSection: {
    title: string;
    subtitle: string;
    joinVolunteers: string;
    activeTasks: string;
    applyTask: string;
  };
  impactSection: {
    title: string;
    subtitle: string;
    geographicalImpact: string;
    downloadReport: string;
  };
  common: {
    close: string;
    back: string;
    next: string;
    confirm: string;
    cancel: string;
    search: string;
    loading: string;
    anonymous: string;
    verified: string;
    urgent: string;
    viewDetails: string;
    actions: string;
    status: string;
  };
}

export const translations: Record<Language, TranslationDictionary> = {
  pt: {
    appName: 'Mapa Solidário África',
    tagline: 'Quem precisa encontra. Quem pode ajudar chega mais perto.',
    nav: {
      home: 'Início',
      map: 'Mapa Interativo',
      needHelp: 'Preciso de Ajuda',
      wantToHelp: 'Quero Ajudar',
      surplus: 'Excedente Alimentar',
      organizations: 'Organizações',
      campaigns: 'Campanhas',
      distributionPoints: 'Onde Encontrar Alimentos',
      volunteers: 'Voluntariado',
      impact: 'Impacto',
      about: 'Sobre Nós',
      login: 'Entrar',
      register: 'Criar Conta',
      dashboard: 'Painel',
      logout: 'Terminar Sessão',
    },
    hero: {
      title: 'Encontre ajuda. Partilhe alimentos. Transforme comunidades.',
      subtitle:
        'Uma infraestrutura digital africana que liga famílias em vulnerabilidade a doadores, cozinhas comunitárias, empresas com excedentes e voluntários com segurança e privacidade.',
      ctaNeedHelp: 'Preciso de Ajuda Alimentar',
      ctaWantHelp: 'Quero Ajudar Agora',
      ctaSurplus: 'Doar Excedente Comercial',
      verifiedSubtitle: 'Iniciativa colaborativa com cobertura georreferenciada ativa em Angola e expansão para toda a África.',
    },
    stats: {
      peopleHelped: 'Pessoas Apoiadas',
      mealsDistributed: 'Refeições Distribuídas',
      activeOrgs: 'Organizações Verificadas',
      volunteers: 'Voluntários Ativos',
      provincesCovered: 'Províncias Abrangidas',
      surplusRecovered: 'Alimentos Salvos (Kg)',
    },
    filters: {
      all: 'Todos',
      country: 'País',
      province: 'Província',
      municipality: 'Município',
      urgency: 'Nível de Urgência',
      foodCategory: 'Necessidade / Género',
      entityType: 'Tipo no Mapa',
      searchArea: 'Pesquisar nesta área',
      useMyLocation: 'Usar Minha Localização',
      radius: 'Raio de Alcance',
      clearFilters: 'Limpar Filtros',
    },
    requestWizard: {
      stepTitle: 'Pedido de Apoio Alimentar',
      step1: 'Beneficiário',
      step2: 'Agregado Familiar',
      step3: 'Necessidades',
      step4: 'Urgência',
      step5: 'Localização Aproximada',
      step6: 'Contacto Seguro',
      step7: 'Consentimento',
      whoNeeds: 'Quem está a precisar de apoio alimentar?',
      whoMyself: 'Eu próprio(a)',
      whoFamily: 'Minha família / Agregado',
      whoOther: 'Estou a registar para outra pessoa vulnerável',
      householdSize: 'Total de pessoas no agregado',
      childrenCount: 'Quantas crianças (0 a 14 anos)?',
      elderlyCount: 'Quantos idosos (60+ anos)?',
      needsCategories: 'De que alimentos ou itens essenciais precisam com urgência?',
      urgencyLevel: 'Qual é o grau de urgência?',
      locationInfo: 'Onde se encontram? (A sua morada exata NUNCA será tornada pública)',
      contactInfo: 'Contacto de confiança para coordenação com a organização verificada',
      privacyConsent: 'Consentimento de Privacidade e Proteção de Dados',
      submitRequest: 'Publicar Pedido com Proteção',
      privacyNotice:
        'A sua segurança é prioritária: as coordenadas no mapa público são aproximadas num raio de 1 km e o seu telefone só é disponibilizado à organização social certificada após aceitação do pedido.',
      successTitle: 'Pedido Submetido com Sucesso',
      successMessage:
        'O seu pedido foi recebido e entrou na fila de revisão e matching prioritário com parceiros e centros próximos da sua localidade.',
    },
    surplusSection: {
      title: 'Resgate de Excedentes Alimentares',
      subtitle: 'Supermercados, restaurantes, padarias e produtores disponibilizam refeições e bens em bom estado para evitar o desperdício.',
      publishSurplus: 'Publicar Excedente Comercial',
      reserveFood: 'Reservar para Distribuição',
      expiresIn: 'Válido até',
      storage: 'Conservação',
    },
    distributionSection: {
      title: 'Onde Encontrar Alimentos Gratuitos',
      subtitle: 'Pontos fixos, cozinhas solidárias, igrejas e centros comunitários com dias e horários de apoio direto.',
      openToday: 'Aberto Hoje',
      openNow: 'Aberto Agora',
      operatingHours: 'Horário de Atendimento',
      directions: 'Como Chegar',
    },
    campaignsSection: {
      title: 'Campanhas em Destaque',
      subtitle: 'Iniciativas ativas de organizações sociais para angariação de cabazes de alimentos e refeições comunitárias.',
      donateNow: 'Apoiar esta Campanha',
      goal: 'Meta',
      raised: 'Arrecadado',
      beneficiaries: 'Beneficiários Estimados',
    },
    orgSection: {
      title: 'Organizações & Parceiros Verificados',
      subtitle: 'Entidades auditadas com verificação documental (KYC) que operam no terreno com total transparência.',
      verifiedBadge: 'Entidade Verificada',
      viewProfile: 'Ver Perfil e Atividades',
      joinAsPartner: 'Registar Organização',
    },
    volunteerSection: {
      title: 'Voluntariado Solidário',
      subtitle: 'Junte-se a missões de recolha em supermercados, triagem em armazéns e entrega a famílias necessitadas.',
      joinVolunteers: 'Tornar-me Voluntário',
      activeTasks: 'Missões Disponíveis',
      applyTask: 'Aceitar Missão',
    },
    impactSection: {
      title: 'Impacto Social Transparente',
      subtitle: 'Dados georreferenciados sobre famílias atendidas, alimentos recuperados e eficiência de resposta humanitária.',
      geographicalImpact: 'Impacto Territorial',
      downloadReport: 'Exportar Relatório Oficial',
    },
    common: {
      close: 'Fechar',
      back: 'Voltar',
      next: 'Continuar',
      confirm: 'Confirmar',
      cancel: 'Cancelar',
      search: 'Pesquisar...',
      loading: 'A carregar...',
      anonymous: 'Beneficiário Protegido',
      verified: 'Verificado',
      urgent: 'Urgente',
      viewDetails: 'Ver Detalhes',
      actions: 'Ações',
      status: 'Estado',
    },
  },
  en: {
    appName: 'Mapa Solidário África',
    tagline: 'Those who need find. Those who can help get closer.',
    nav: {
      home: 'Home',
      map: 'Interactive Map',
      needHelp: 'Need Food Help',
      wantToHelp: 'Want to Help',
      surplus: 'Food Surplus',
      organizations: 'Organizations',
      campaigns: 'Campaigns',
      distributionPoints: 'Food Distribution Points',
      volunteers: 'Volunteering',
      impact: 'Impact',
      about: 'About Us',
      login: 'Sign In',
      register: 'Register',
      dashboard: 'Dashboard',
      logout: 'Sign Out',
    },
    hero: {
      title: 'Find help. Share food. Transform communities.',
      subtitle:
        'An African digital humanitarian infrastructure connecting vulnerable households to donors, community kitchens, commercial food surplus, and certified volunteers with privacy by design.',
      ctaNeedHelp: 'I Need Food Assistance',
      ctaWantHelp: 'I Want to Help',
      ctaSurplus: 'Donate Food Surplus',
      verifiedSubtitle: 'Collaborative initiative actively georeferencing Angola and ready for pan-African expansion.',
    },
    stats: {
      peopleHelped: 'People Supported',
      mealsDistributed: 'Meals Distributed',
      activeOrgs: 'Verified Organizations',
      volunteers: 'Active Volunteers',
      provincesCovered: 'Provinces Covered',
      surplusRecovered: 'Food Rescued (Kg)',
    },
    filters: {
      all: 'All',
      country: 'Country',
      province: 'Province',
      municipality: 'Municipality',
      urgency: 'Urgency Level',
      foodCategory: 'Food Category',
      entityType: 'Map Category',
      searchArea: 'Search in this area',
      useMyLocation: 'Use My Location',
      radius: 'Radius',
      clearFilters: 'Clear Filters',
    },
    requestWizard: {
      stepTitle: 'Food Support Request',
      step1: 'Beneficiary',
      step2: 'Household',
      step3: 'Needs',
      step4: 'Urgency',
      step5: 'Approximate Location',
      step6: 'Protected Contact',
      step7: 'Consent',
      whoNeeds: 'Who needs food support?',
      whoMyself: 'Myself',
      whoFamily: 'My household / family',
      whoOther: 'Registering on behalf of someone vulnerable',
      householdSize: 'Total household members',
      childrenCount: 'How many children (0 to 14 yrs)?',
      elderlyCount: 'How many elderly (60+ yrs)?',
      needsCategories: 'Which essential food items are most urgently needed?',
      urgencyLevel: 'What is the level of urgency?',
      locationInfo: 'Where are you located? (Your exact address is NEVER publicly shown)',
      contactInfo: 'Safe contact phone for verified organization coordination',
      privacyConsent: 'Privacy & Data Protection Consent',
      submitRequest: 'Publish Safe Request',
      privacyNotice:
        'Your safety is our priority: public map coordinates are approximated within 1 km, and phone contact is only shared with verified social orgs upon case match.',
      successTitle: 'Request Submitted Successfully',
      successMessage:
        'Your request has been received and prioritized for matching with nearby verified organizations and distribution centers.',
    },
    surplusSection: {
      title: 'Commercial Food Surplus Rescue',
      subtitle: 'Supermarkets, restaurants, and bakeries make fresh surplus meals and staples available to prevent waste.',
      publishSurplus: 'Post Commercial Surplus',
      reserveFood: 'Reserve for Distribution',
      expiresIn: 'Best before',
      storage: 'Storage',
    },
    distributionSection: {
      title: 'Where to Find Free Food',
      subtitle: 'Community kitchens, churches, and fixed distribution points with open schedules for direct assistance.',
      openToday: 'Open Today',
      openNow: 'Open Now',
      operatingHours: 'Hours of Operation',
      directions: 'Get Directions',
    },
    campaignsSection: {
      title: 'Featured Campaigns',
      subtitle: 'Active solidarity initiatives by certified NGOs raising food hampers and community meals.',
      donateNow: 'Support Campaign',
      goal: 'Goal',
      raised: 'Raised',
      beneficiaries: 'Target Beneficiaries',
    },
    orgSection: {
      title: 'Verified Partner Organizations',
      subtitle: 'Audited humanitarian entities with documentary verification (KYC) working directly on the ground.',
      verifiedBadge: 'Verified Entity',
      viewProfile: 'View Profile',
      joinAsPartner: 'Register Organization',
    },
    volunteerSection: {
      title: 'Solidarity Volunteering',
      subtitle: 'Join missions for supermarket food pickup, warehouse sorting, and neighborhood delivery.',
      joinVolunteers: 'Become a Volunteer',
      activeTasks: 'Available Missions',
      applyTask: 'Accept Mission',
    },
    impactSection: {
      title: 'Transparent Social Impact',
      subtitle: 'Georeferenced metrics on families assisted, food rescued from waste, and response speed.',
      geographicalImpact: 'Territorial Breakdown',
      downloadReport: 'Export Official Report',
    },
    common: {
      close: 'Close',
      back: 'Back',
      next: 'Continue',
      confirm: 'Confirm',
      cancel: 'Cancel',
      search: 'Search...',
      loading: 'Loading...',
      anonymous: 'Protected Beneficiary',
      verified: 'Verified',
      urgent: 'Urgent',
      viewDetails: 'View Details',
      actions: 'Actions',
      status: 'Status',
    },
  },
  fr: {
    appName: 'Mapa Solidário África',
    tagline: 'Ceux qui ont besoin trouvent. Ceux qui peuvent aider se rapprochent.',
    nav: {
      home: 'Accueil',
      map: 'Carte Interactive',
      needHelp: "J'ai Besoin d'Aide",
      wantToHelp: 'Je Veux Aider',
      surplus: 'Surplus Alimentaire',
      organizations: 'Organisations',
      campaigns: 'Campagnes',
      distributionPoints: 'Points de Distribution',
      volunteers: 'Bénévolat',
      impact: 'Impact',
      about: 'À Propos',
      login: 'Connexion',
      register: 'Créer un Compte',
      dashboard: 'Tableau de Bord',
      logout: 'Déconnexion',
    },
    hero: {
      title: 'Trouvez de l’aide. Partagez la nourriture. Transformez les communautés.',
      subtitle:
        'Une infrastructure numérique africaine reliant les foyers vulnérables aux donateurs, cantines communautaires et bénévoles en toute sécurité.',
      ctaNeedHelp: "J'ai Besoin d'Aide Alimentaire",
      ctaWantHelp: 'Je Veux Aider',
      ctaSurplus: 'Donner Surplus Commercial',
      verifiedSubtitle: 'Initiative collaborative active en Angola avec architecture ouverte pour toute l’Afrique.',
    },
    stats: {
      peopleHelped: 'Personnes Soutenues',
      mealsDistributed: 'Repas Distribués',
      activeOrgs: 'Organisations Vérifiées',
      volunteers: 'Bénévoles Actifs',
      provincesCovered: 'Provinces Couvertes',
      surplusRecovered: 'Aliments Sauvés (Kg)',
    },
    filters: {
      all: 'Tous',
      country: 'Pays',
      province: 'Province',
      municipality: 'Municipalité',
      urgency: 'Urgence',
      foodCategory: 'Type d’Aliment',
      entityType: 'Catégorie Carte',
      searchArea: 'Chercher dans cette zone',
      useMyLocation: 'Ma Position',
      radius: 'Rayon',
      clearFilters: 'Réinitialiser',
    },
    requestWizard: {
      stepTitle: 'Demande d’Aide Alimentaire',
      step1: 'Bénéficiaire',
      step2: 'Foyer',
      step3: 'Besoins',
      step4: 'Urgence',
      step5: 'Localisation Approximative',
      step6: 'Contact Sécurisé',
      step7: 'Consentement',
      whoNeeds: 'Qui a besoin d’aide alimentaire ?',
      whoMyself: 'Moi-même',
      whoFamily: 'Ma famille / foyer',
      whoOther: 'Autre personne vulnérable',
      householdSize: 'Nombre de personnes au foyer',
      childrenCount: 'Enfants (0 à 14 ans) ?',
      elderlyCount: 'Personnes âgées (60+ ans) ?',
      needsCategories: 'Quels aliments sont prioritaires ?',
      urgencyLevel: 'Niveau d’urgence ?',
      locationInfo: 'Où vous situez-vous ? (Votre adresse exacte reste STRICTEMENT privée)',
      contactInfo: 'Numéro de contact pour coordination avec l’ONG vérifiée',
      privacyConsent: 'Consentement de Protection des Données',
      submitRequest: 'Publier la Demande Sécurisée',
      privacyNotice:
        'Votre sécurité est notre priorité : les coordonnées publiques sont floutées à ~1 km et vos coordonnées directes ne sont visibles qu’aux ONG certifiées.',
      successTitle: 'Demande Enregistrée avec Succès',
      successMessage: 'Votre demande a été prise en compte pour mise en relation rapide avec les partenaires locaux.',
    },
    surplusSection: {
      title: 'Sauvetage de Surplus Alimentaire',
      subtitle: 'Les commerces et restaurants mettent à disposition leurs invendus encore frais pour éviter le gaspillage.',
      publishSurplus: 'Publier Surplus Commercial',
      reserveFood: 'Réserver pour Distribution',
      expiresIn: 'À consommer avant',
      storage: 'Conservation',
    },
    distributionSection: {
      title: 'Où Trouver de la Nourriture Gratuite',
      subtitle: 'Cantines solidaires et points de distribution ouverts avec horaires fixes.',
      openToday: 'Ouvert Aujourd’hui',
      openNow: 'Ouvert Maintenant',
      operatingHours: 'Horaires',
      directions: 'Itinéraire',
    },
    campaignsSection: {
      title: 'Campagnes en Cours',
      subtitle: 'Initiatives solidaires menées par les associations locales certifiées.',
      donateNow: 'Soutenir cette Campagne',
      goal: 'Objectif',
      raised: 'Collecté',
      beneficiaries: 'Bénéficiaires Prévus',
    },
    orgSection: {
      title: 'Organisations Partenaires Vérifiées',
      subtitle: 'Entités humanitaires auditées (KYC) actives sur le terrain avec transparence.',
      verifiedBadge: 'Entité Vérifiée',
      viewProfile: 'Voir le Profil',
      joinAsPartner: 'Enregistrer une Organisation',
    },
    volunteerSection: {
      title: 'Bénévolat Solidaire',
      subtitle: 'Participez aux collectes, au tri en entrepôt et à la distribution aux familles.',
      joinVolunteers: 'Devenir Bénévole',
      activeTasks: 'Missions Disponibles',
      applyTask: 'Accepter la Mission',
    },
    impactSection: {
      title: 'Impact Social Transparent',
      subtitle: 'Données vérifiées sur l’aide fournie et la lutte contre le gaspillage.',
      geographicalImpact: 'Répartition Territoriale',
      downloadReport: 'Télécharger le Rapport Officiel',
    },
    common: {
      close: 'Fermer',
      back: 'Retour',
      next: 'Continuer',
      confirm: 'Confirmer',
      cancel: 'Annuler',
      search: 'Rechercher...',
      loading: 'Chargement...',
      anonymous: 'Bénéficiaire Protégé',
      verified: 'Vérifié',
      urgent: 'Urgent',
      viewDetails: 'Détails',
      actions: 'Actions',
      status: 'Statut',
    },
  },
  sw: {
    appName: 'Mapa Solidário África',
    tagline: 'Wanaohitaji wanapata. Wanaoweza kusaidia wanakaribia.',
    nav: {
      home: 'Mwanzo',
      map: 'Ramani ya Msaada',
      needHelp: 'Nahitaji Chakula',
      wantToHelp: 'Nataka Kusaidia',
      surplus: 'Chakula cha Ziada',
      organizations: 'Mashirika',
      campaigns: 'Kampeni',
      distributionPoints: 'Vituo vya Chakula',
      volunteers: 'Kujitolea',
      impact: 'Matokeo',
      about: 'Kuhusu Sisi',
      login: 'Ingia',
      register: 'Jisajili',
      dashboard: 'Dashibodi',
      logout: 'Ondoka',
    },
    hero: {
      title: 'Pata msaada. Shiriki chakula. Badilisha jamii.',
      subtitle:
        'Mfumo wa kidijitali wa kibinadamu wa Afrika unaowaunganisha wenye uhitaji na wafadhili, jikoni za jamii na vyakula vya ziada kwa ulinzi wa faragha.',
      ctaNeedHelp: 'Nahitaji Msaada wa Chakula',
      ctaWantHelp: 'Nataka Kusaidia Sasa',
      ctaSurplus: 'Toa Chakula cha Ziada',
      verifiedSubtitle: 'Mpango shirikishi unaoanza Angola na kupanuka kote barani Afrika.',
    },
    stats: {
      peopleHelped: 'Watu Waliosaidiwa',
      mealsDistributed: 'Milo Iliyogawanywa',
      activeOrgs: 'Mashirika Yaliyothibitishwa',
      volunteers: 'Wanaojitolea',
      provincesCovered: 'Mikoa Iliyofikiwa',
      surplusRecovered: 'Kilo za Chakula Kilichookolewa',
    },
    filters: {
      all: 'Yote',
      country: 'Nchi',
      province: 'Mkoa',
      municipality: 'Wilaya',
      urgency: 'Kiwango cha Dharura',
      foodCategory: 'Aina ya Chakula',
      entityType: 'Aina kwenye Ramani',
      searchArea: 'Tafuta eneo hili',
      useMyLocation: 'Eneo Langu',
      radius: 'Umbali',
      clearFilters: 'Futa Vichujio',
    },
    requestWizard: {
      stepTitle: 'Ombi la Msaada wa Chakula',
      step1: 'Mhusika',
      step2: 'Wanafamilia',
      step3: 'Mahitaji',
      step4: 'Dharura',
      step5: 'Eneo la Makadirio',
      step6: 'Mawasiliano Salama',
      step7: 'Idhini',
      whoNeeds: 'Nani anayehitaji msaada wa chakula?',
      whoMyself: 'Mimi mwenyewe',
      whoFamily: 'Familia yangu',
      whoOther: 'Namwandikisha mtu mwingine',
      householdSize: 'Jumla ya watu kwenye kaya',
      childrenCount: 'Watoto wangapi (0-14 miaka)?',
      elderlyCount: 'Wazee wangapi (60+ miaka)?',
      needsCategories: 'Ni vyakula gani vinavyohitajika zaidi?',
      urgencyLevel: 'Kiwango cha dharura ni kipi?',
      locationInfo: 'Mko wapi? (Anwani yako halisi HAITATANGAZWA kamwe hadharani)',
      contactInfo: 'Nambari ya simu salama ya mawasiliano na shirika lililoidhinishwa',
      privacyConsent: 'Idhini ya Ulinzi wa Taarifa Binafsi',
      submitRequest: 'Tuma Ombi kwa Usalama',
      privacyNotice: 'Usalama wako ni kipaumbele chetu: eneo kwenye ramani linaonyeshwa kwa makadirio ya kilomita 1.',
      successTitle: 'Ombi Limetumwa kwa Mafanikio',
      successMessage: 'Ombi lako limepokelewa na litawasilishwa kwa mashirika yaliyo karibu nawe haraka iwezekanavyo.',
    },
    surplusSection: {
      title: 'Kuokoa Chakula cha Ziada cha Maduka',
      subtitle: 'Maduka makubwa na mikahawa yanatoa vyakula safi vya ziada ili kuzuia upotevu.',
      publishSurplus: 'Tangaza Chakula cha Ziada',
      reserveFood: 'Weka Nafasi kwa Ugawaji',
      expiresIn: 'Mwisho wa matumizi',
      storage: 'Uhifadhi',
    },
    distributionSection: {
      title: 'Vituo vya Chakula cha Bure',
      subtitle: 'Vituo vya jamii, makanisa na maeneo ya ugawaji yenye ratiba wazi.',
      openToday: 'Wazi Leo',
      openNow: 'Wazi Sasa',
      operatingHours: 'Masaa ya Kazi',
      directions: 'Jinsi ya Kufika',
    },
    campaignsSection: {
      title: 'Kampeni Zinazoendelea',
      subtitle: 'Mipango ya kijamii ya kuchangia vifurushi vya chakula na milo ya pamoja.',
      donateNow: 'Changia Kampeni Hii',
      goal: 'Lengo',
      raised: 'Kilichokusanywa',
      beneficiaries: 'Walengwa',
    },
    orgSection: {
      title: 'Mashirika Yaliyothibitishwa',
      subtitle: 'Taasisi za kibinadamu zilizokaguliwa (KYC) zinazofanya kazi moja kwa moja kwa uwazi.',
      verifiedBadge: 'Shirika Lililothibitishwa',
      viewProfile: 'Angalia Wasifu',
      joinAsPartner: 'Sajili Shirika',
    },
    volunteerSection: {
      title: 'Kujitolea kwa Mshikamano',
      subtitle: 'Jiunge na shughuli za kukusanya chakula, kupanga na kusambaza kwa familia.',
      joinVolunteers: 'Kuwa Mjitoleaji',
      activeTasks: 'Kazi Zilizopo',
      applyTask: 'Kubali Kazi',
    },
    impactSection: {
      title: 'Matokeo ya Kijamii kwa Uwazi',
      subtitle: 'Takwimu halisi za familia zilizosaidiwa na vyakula vilivyookolewa.',
      geographicalImpact: 'Mgawanyo wa Kimaeneo',
      downloadReport: 'Pakua Ripoti Rasmi',
    },
    common: {
      close: 'Funga',
      back: 'Nyuma',
      next: 'Endelea',
      confirm: 'Thibitisha',
      cancel: 'Ghairi',
      search: 'Tafuta...',
      loading: 'Inapakia...',
      anonymous: 'Mfaidika Aliyelindwa',
      verified: 'Imethibitishwa',
      urgent: 'Dharura',
      viewDetails: 'Maelezo Zaidi',
      actions: 'Vitendo',
      status: 'Hali',
    },
  },
};

export function t(lang: Language = 'pt', path: string): string {
  const dict = translations[lang] || translations.pt;
  const parts = path.split('.');
  let current: any = dict;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = current[part];
    } else {
      return path;
    }
  }
  return typeof current === 'string' ? current : path;
}

