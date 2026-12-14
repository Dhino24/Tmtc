# Audit de tmtc.sn — décembre 2026

Ce document rassemble ce qui a été relevé sur le site actuel avant la refonte. On y trouve le contenu repris, les problèmes à corriger et les points à faire confirmer par TMTC.

Sources consultées : `https://tmtc.sn` (pages publiques et API WooCommerce Store), `https://groupe.tmtc.sn` (site du groupe) et des recherches publiques sur les comptes de réseaux sociaux.

## 1. Plateforme actuelle

| Élément | Valeur relevée |
| --- | --- |
| CMS | WordPress 7.2 |
| Boutique | WooCommerce 11.3.2 |
| Constructeur de pages | Elementor 4.4.2 |
| Thème | Bacola |
| Titre du site | « TMTC - Vente Produits Parfumerie, Cosmétiques & Bien-être au Sénégal » |
| Catalogue public | 988 produits, 40 catégories (dont « Uncategorized ») |
| Fourchette de prix | 500 à 250.000 FCFA (médiane : 3.000 FCFA) |
| Promotions actives | aucune |
| Produits en rupture | aucun |

## 2. Informations de l'entreprise

- **Raison sociale :** Taahir Mondial Trading Corporation (TMTC).
- **Siège et showroom :** Tilène, Rue 19 angle Blaise Diagne, Dakar.
- **Téléphones :**
  - +221 33 829 03 79 (service client, ligne fixe)
  - +221 78 365 77 77
  - +221 77 689 77 77
  - +221 77 425 87 87 (mobile et WhatsApp)
- **E-mail :** contact@tmtc.sn
- **Horaires :** du lundi au dimanche, de 8h à 20h. Le site du groupe indique aussi : ligne fixe du lundi au vendredi, de 9h à 18h.
- **Paiement :** uniquement à la livraison, par Wave, Orange Money ou en espèces.
- **Livraison :** forfait de 2.000 FCFA (seul tarif configuré au checkout WooCommerce).
- **Groupe (groupe.tmtc.sn) :**
  - fondateur M. El Hadj Ibra Fall ;
  - 120 collaborateurs et 2 usines ;
  - « Vision 2028 » ;
  - marques distribuées : Lattafa, Eyfel, Dehn Al Oud Ghalib, Naseem, Choco Musk, Gilca, Laverne Riad, DRY et Zoom.

## 3. Réseaux sociaux associés à TMTC

Comptes officiels communiqués par TMTC (décembre 2026), utilisés sur le nouveau site :

| Réseau | Compte | Lien |
| --- | --- | --- |
| TikTok | @tmtc010 | https://www.tiktok.com/@tmtc010 |
| Instagram | @tmtcparfumerie | https://www.instagram.com/tmtcparfumerie/ |
| Facebook | page officielle TMTC | https://www.facebook.com/share/1JboJzjmv8/ (lien de partage) |
| WhatsApp | +221 77 425 87 87 | https://wa.me/221774258787 |

Les paramètres de suivi ajoutés par les applications lors du partage (`?hvrq=…`, `?mibextid=…`) ont été retirés des liens.

**Comptes liés depuis l'ancien site, à mettre à jour sur tmtc.sn et groupe.tmtc.sn :**

- Instagram @tahirmondialtrading (https://www.instagram.com/tahirmondialtrading/) ;
- Facebook « Tahir Mondial Trading Corporation » (https://www.facebook.com/tahirmondialtrading.cooporation/).

**À fournir :** l'adresse définitive de la page Facebook (`facebook.com/<nom-de-la-page>`). Le lien de partage fonctionne pour les visiteurs, mais il ne permet pas d'afficher la page Facebook intégrée sur `/reseaux-sociaux/` et il est moins bien compris par Google. Il suffit ensuite de remplacer l'URL dans `src/data/site.ts`.

Aucun compte officiel **YouTube**, **Snapchat** ni **LinkedIn** n'a été trouvé, ni sur les deux sites ni dans les recherches publiques. S'ils existent, il suffit de les ajouter dans `src/data/site.ts` (voir le README).

## 4. Problèmes de données du catalogue

Ces points viennent de WooCommerce. La synchronisation les reprend tels quels, donc ils sont à corriger **dans l'administration WordPress**.

1. **6 produits sans prix (0 FCFA) :** Only Man Parfum, Lipstick Vibe, Sarwa Buobad Parfum, Oud Bushra Bakhoor Encens, Ande et Thiouraye. Le nouveau site les affiche avec la mention « Prix sur demande » et un bouton WhatsApp.
2. **27 produits sans catégorie** (« Uncategorized »). Ils restent visibles dans la boutique, mais dans aucun univers.
3. **157 noms entièrement en minuscules.** Le nouveau site les met en forme automatiquement (« rose frais » devient « Rose Frais »), mais il vaut mieux corriger la source.
4. **32 noms de produits en double,** ce qui crée de la confusion en recherche.
5. **Noms qui ne correspondent pas à l'URL,** par exemple :
   - le slug `imperial` porte le nom « mdm opulent gold » ;
   - `prive-noir` porte le nom « star de saphir » ;
   - `nom-xx` porte le nom « hotel ».
6. **150 produits sans description.** D'autres ont des descriptions copiées depuis Google, avec du balisage parasite. Le nouveau site nettoie le HTML, mais le texte reste à réécrire.
7. **Catégories à revoir :**
   - deux catégories « Lotion » distinctes ;
   - fautes dans les noms : « Sans Alcol », « Huile Consomable », « Gèle de Douche », « Cole » ;
   - la catégorie « Secret De Femme » regroupe des produits intimes et mérite d'être placée moins en avant.
8. **Catégories vides présentes dans l'ancien menu :** Ihram, Babouche, Date, Bonnet. Elles ne sont pas reprises dans la navigation.
9. **Images de la page d'accueil** encore chargées depuis l'ancien domaine de préproduction `tmtc.galsenwebdesign.sn`. Si ce domaine disparaît, ces images ne s'afficheront plus.

## 5. Problèmes du site actuel

- La page Contact affiche encore un numéro factice « +221 XX XX XXX ».
- Les bannières d'accueil annoncent « -20 % / -30 % / -40 % » alors qu'aucun produit n'est en promotion. Ces bannières ne sont pas reprises.
- Le blog ne contient qu'un article (une vidéo interne). Il n'est pas repris ; `/blog/` redirige vers l'accueil.
- Les réseaux sociaux ne figurent qu'en pied de page, sous forme de petites icônes, sans page dédiée ni bouton de partage sur les produits.

## 6. Points à faire confirmer par TMTC

- [ ] **Frais de livraison hors Dakar.** Seul le forfait de 2.000 FCFA est configuré. Le nouveau panier affiche « À confirmer » pour les autres régions.
- [ ] **Remboursement sous 30 jours,** annoncé sur groupe.tmtc.sn. Cette promesse n'a pas été reprise sans validation.
- [ ] **Témoignages clients** du site du groupe : ils semblent génériques et n'ont pas été repris.
- [ ] **Adresse de la page Facebook** (`facebook.com/<nom-de-la-page>`), à la place du lien de partage.
- [ ] **Comptes YouTube, Snapchat ou LinkedIn :** à communiquer s'ils existent.
- [ ] **Numéro WhatsApp de commande :** les commandes partent vers le +221 77 425 87 87. À confirmer.
- [ ] **Chiffres du groupe** (120 collaborateurs, 2 usines, objectif 2028) : à valider avant publication.

## 7. Redirections

Les anciennes adresses restent valides grâce au fichier `dist/_redirects`, généré à chaque build (64 règles) :

- les fiches produits gardent la même URL : `/produit/<slug>/` ;
- `/product-category/…` renvoie vers `/categorie/<slug>/` ;
- `/shop/` renvoie vers `/boutique/` ;
- `/paiement/` et `/compte/` renvoient vers `/panier/` ;
- `/order-tracking/` renvoie vers `/contact/`.
