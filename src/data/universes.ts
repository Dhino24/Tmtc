/**
 * Regroupement des 39 catégories WooCommerce en 6 univers clairs pour la navigation.
 * Un produit appartient à un univers si l'une de ses catégories figure dans la liste.
 */
export interface Universe {
  slug: string;
  name: string;
  short: string;
  description: string;
  image: string;
  categories: string[];
}

export const universes: Universe[] = [
  {
    slug: 'parfums',
    name: 'Parfums',
    short: 'Parfums de corps, de classe, eaux de toilette, colognes, brumes et coffrets.',
    description:
      'Des fragrances orientales et occidentales sélectionnées par TMTC : parfums de corps, parfums de classe, eaux de toilette, colognes, brumes et coffrets cadeaux.',
    image: '/images/univers-parfums.webp',
    categories: ['parfum', 'parfum-de-corps', 'parfums-de-classe', 'eau-de-toilette', 'cologne', 'brume', 'lotion-parfum', 'coffret', 'clive-and-keira', 'eau-de-roche'],
  },
  {
    slug: 'thiouraye-encens',
    name: 'Thiouraye & Encens',
    short: 'Thiouraye signé TMTC, bakhour, encens au poids et brûleurs.',
    description:
      "L'art sénégalais de parfumer la maison : thiouraye TMTC, bakhour, encens au kilo, andé (brûleurs) et accessoires.",
    image: '/images/univers-thiouraye.webp',
    categories: ['encens', 'thiouraye', 'pesage', 'ande'],
  },
  {
    slug: 'maison',
    name: 'Parfums de maison',
    short: "Parfums de chambre, room sprays et diffuseurs d'ambiance.",
    description: "Parfums de chambre, room sprays et diffuseurs pour une maison qui sent bon du matin au soir.",
    image: '/images/ambiance-produits.webp',
    categories: ['parfum-de-chambre', 'diffuseur-de-parfum'],
  },
  {
    slug: 'huiles',
    name: 'Huiles',
    short: 'Huiles parfumées concentrées, sans alcool, de massage et consommables.',
    description:
      'Huiles de parfum concentrées, huiles de corps, huiles sans alcool, huiles de massage et huiles consommables.',
    image: '/images/univers-huiles.webp',
    categories: ['huile', 'huile-de-corps', 'sans-alcol', 'huile-de-massage', 'huile-consomable'],
  },
  {
    slug: 'soins-corps',
    name: 'Soins du corps',
    short: 'Crèmes, laits, lotions, déodorants, gels douche et savons.',
    description:
      'Crèmes et laits de corps, lotions, déodorants, gels douche, savons et produits de soin intime pour une peau douce et parfumée.',
    image: '/images/univers-soins.webp',
    categories: ['creme-de-corps', 'lotion', 'deodorant-de-corps', 'gele-de-douche', 'savon', 'gel-frotter', 'secret-de-femme'],
  },
  {
    slug: 'spiritualite',
    name: 'Articles religieux',
    short: 'Chapelets, krouss, tapis de prière, Zamzam, jallabas et produits Mara.',
    description:
      'Chapelets et krouss, tapis de prière (sidiata), eau de Zamzam, jallabas et produits Mara.',
    image: 'https://tmtc.sn/wp-content/uploads/2026/03/sidiata-a-600x335.webp',
    categories: ['article-religieux', 'chapelet', 'krouss', 'tapis-de-priere', 'sidiata', 'zamzam', 'produit-mara', 'jallaba'],
  },
  {
    slug: 'accessoires',
    name: 'Accessoires',
    short: 'Ceintures de perles, bocaux vides et accessoires.',
    description: 'Ceintures de perles (bine-bine), bocaux vides pour vos mélanges et accessoires.',
    image: 'https://tmtc.sn/wp-content/uploads/2026/03/image_6821e789-5517-49ac-a1ad-d21b29b1a62c_1772125111469-600x413.png',
    categories: ['ceinture-de-perle', 'bocal-vide', 'cole'],
  },
];
