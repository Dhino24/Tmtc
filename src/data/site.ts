/**
 * Source unique des informations de l'entreprise : coordonnées, réseaux sociaux, livraison.
 * Toute modification ici se répercute sur l'en-tête, le pied de page, les pages Contact
 * et Réseaux sociaux, le bouton WhatsApp et les données SEO (JSON-LD « sameAs »).
 */

export type SocialKey = 'facebook' | 'instagram' | 'tiktok' | 'whatsapp' | 'youtube' | 'snapchat' | 'linkedin';

export interface Social {
  key: SocialKey;
  label: string;
  handle: string;
  url: string;
  cta: string;
  pitch: string;
  /** Couleur de marque de la plateforme (accents des cartes). */
  color: string;
}

export const site = {
  name: 'TMTC',
  legalName: 'Taahir Mondial Trading Corporation',
  tagline: 'Parfumerie, thiouraye & bien-être au Sénégal',
  description:
    'TMTC, parfumerie sénégalaise : parfums, thiouraye, encens, huiles de corps, soins et articles religieux. Livraison à domicile partout au Sénégal, paiement à la livraison (Wave, Orange Money, espèces).',
  url: 'https://tmtc.sn',
  groupUrl: 'https://groupe.tmtc.sn',
  email: 'contact@tmtc.sn',
  address: {
    street: 'Tilène, Rue 19 angle Blaise Diagne',
    city: 'Dakar',
    country: 'Sénégal',
    countryCode: 'SN',
    note: 'Siège social et showroom',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Rue+19+angle+Blaise+Diagne+Til%C3%A8ne+Dakar',
    mapsEmbed: 'https://www.google.com/maps?q=Rue%2019%20angle%20Blaise%20Diagne%2C%20Til%C3%A8ne%2C%20Dakar&output=embed',
  },
  phones: [
    { label: 'Service client', display: '+221 33 829 03 79', tel: '+221338290379' },
    { label: 'Mobile', display: '+221 78 365 77 77', tel: '+221783657777' },
    { label: 'Mobile', display: '+221 77 689 77 77', tel: '+221776897777' },
    { label: 'Mobile & WhatsApp', display: '+221 77 425 87 87', tel: '+221774258787' },
  ],
  whatsapp: { number: '221774258787', display: '+221 77 425 87 87' },
  hours: 'Lundi – Dimanche : 8h – 20h',
  delivery: {
    fee: 2000,
    note: 'Livraison à domicile dans tout le Sénégal. Frais affichés par la boutique actuelle : 2.000 CFA ; ils peuvent varier selon la région.',
  },
  payment: {
    summary: 'Paiement à la livraison : Wave, Orange Money ou espèces.',
    methods: ['Wave', 'Orange Money', 'Espèces à la livraison'],
  },
  stats: [
    { value: '988', label: 'produits en ligne' },
    { value: '120', label: 'collaborateurs' },
    { value: '2', label: 'usines au Sénégal' },
    { value: '2028', label: 'objectif 100 % made in Sénégal' },
  ],
  brands: ['Lattafa', 'Eyfel', 'Dehn Al Oud Ghalib', 'Naseem', 'Choco Musk', 'Gilca', 'Laverne Riad', 'DRY', 'Zoom'],
} as const;

/**
 * Réseaux sociaux officiels, tels que communiqués par TMTC (décembre 2026).
 * Pour ajouter YouTube, Snapchat ou LinkedIn : ajouter une entrée ici, le site l'affiche partout.
 */
export const socials: Social[] = [
  {
    key: 'tiktok',
    label: 'TikTok',
    handle: '@tmtc010',
    url: 'https://www.tiktok.com/@tmtc010',
    cta: "S'abonner",
    pitch: 'Nouveautés, tests de parfums et coulisses en vidéo.',
    color: '#111111',
  },
  {
    key: 'instagram',
    label: 'Instagram',
    handle: '@tmtcparfumerie',
    url: 'https://www.instagram.com/tmtcparfumerie/',
    cta: 'Suivre',
    pitch: 'Arrivages, coffrets et inspirations senteurs.',
    color: '#E1306C',
  },
  {
    key: 'facebook',
    label: 'Facebook',
    handle: 'Page officielle TMTC',
    // Lien de partage Facebook : il redirige vers la page. Remplacer par l'adresse
    // de la page (facebook.com/<nom-de-la-page>) pour activer l'aperçu intégré.
    url: 'https://www.facebook.com/share/1JboJzjmv8/',
    cta: "J'aime la page",
    pitch: 'Promotions, lives et actualités de la boutique.',
    color: '#1877F2',
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    handle: '+221 77 425 87 87',
    url: 'https://wa.me/221774258787',
    cta: 'Écrire',
    pitch: 'Conseil personnalisé et commande en direct.',
    color: '#25D366',
  },
];

/** Profils publics à déclarer aux moteurs de recherche (WhatsApp exclu). */
export const sameAs = socials.filter((s) => s.key !== 'whatsapp').map((s) => s.url);

export function whatsappLink(message?: string) {
  const base = `https://wa.me/${site.whatsapp.number}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
