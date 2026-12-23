# TMTC — nouveau site e-commerce

Refonte de [tmtc.sn](https://tmtc.sn), parfumerie sénégalaise : parfums, thiouraye, encens, huiles, soins du corps et articles religieux. L'objectif est double : une boutique rapide sur mobile, et des réseaux sociaux de TMTC (TikTok, Instagram, Facebook, WhatsApp) mis en avant sur tout le site.

L'audit de l'ancien site et les points à faire confirmer sont dans [`docs/AUDIT.md`](docs/AUDIT.md).

## Architecture

- **[Astro](https://astro.build), site statique.** Il génère 1 046 pages : 988 fiches produits, les univers et catégories, et les pages institutionnelles. Pas de framework client : seulement quelques scripts TypeScript. Seul l'espace publication utilise des fonctions Netlify (voir plus bas).
- **WooCommerce reste la source du catalogue.** `npm run sync` lit l'API publique WooCommerce Store et écrit `src/data/catalog.json`. Les images sont servies par tmtc.sn.
- **Panier dans le navigateur** (localStorage). La commande part **par WhatsApp** au +221 77 425 87 87, sous forme d'un message prérempli : articles, total, livraison, coordonnées, moyen de paiement. Le paiement se fait à la livraison (Wave, Orange Money ou espèces), comme sur le site actuel.
- **SEO :**
  - URL canoniques, balises Open Graph et Twitter ;
  - données structurées JSON-LD : `Store` (avec `sameAs` vers les réseaux), `Product` et `BreadcrumbList` ;
  - `sitemap.xml` et `robots.txt` ;
  - redirections des anciennes adresses WooCommerce.

### Où apparaissent les réseaux sociaux

| Emplacement | Contenu |
| --- | --- |
| Bandeau du haut | icônes « Suivez-nous » |
| Menu | lien « Nos réseaux », mis en avant |
| Accueil | icônes dans la bannière et grande section « Communauté TMTC » |
| Fiches produits | boutons de partage (WhatsApp, Facebook, copie du lien) et bloc « Retrouvez-nous » |
| Toutes les pages | bandeau sombre en pied de page et bouton WhatsApp flottant |
| `/actualites/` | publications de l'espace publication, avec lien vers la vidéo TikTok ou Instagram d'origine |
| `/reseaux-sociaux/` | vidéos TikTok et page Facebook intégrées (chargées seulement au clic, par respect des cookies), carte Instagram, partage, QR codes imprimables pour le showroom |

## Design

Direction « maison de parfum » : noir, or champagne et bordeaux du logo, sur fond porcelaine.

- **Typographies :** Bodoni Moda pour les titres, Jost pour le texte (paquets `@fontsource-variable`, servis par le site).
- **Cartes produit :** photo plein cadre, nom en Bodoni, ligne « concentration · contenance », bouton « Ajouter au panier » qui apparaît au survol (bouton rond sur mobile).
- **Accueil :** neuf flacons présentés trois par trois en arches (`public/images/hero/`, cadrage réglé dans `src/pages/index.astro`), sélection « Signatures » avec pyramide olfactive, exploration par note (ambre, musc, oud, rose…).
- **Fiche produit :** galerie sur fond noir et section « Pyramide olfactive ».
- **Fiche olfactive :** `src/lib/fragrance.ts` lit dans les descriptions WooCommerce les notes de tête, de cœur et de fond, la contenance et la concentration. Rien n'est inventé : un champ absent du texte n'est pas affiché. Le même module retire les citations collées depuis Google (« makeup.fr +3 »).
- **Bandeaux sombres :** la classe `section--noir` (ou `on-noir`) inverse les couleurs du texte pour tous les composants qu'elle contient.
- **Mouvement (`src/scripts/motion.ts`) :** apparitions en cascade au défilement, parallaxe des photos, en-tête qui s'efface en descendant et revient en remontant, barre de lecture dorée, compteurs animés, arches du hero qui font défiler trois parfums chacune, carrousels produits automatiques (flèches, barre de progression, bouton pause), bandeaux défilants accélérés par le défilement, loupe sur la photo des fiches et transition de page où la photo du produit glisse jusqu'à sa fiche. Tout est coupé si le visiteur a activé « réduire les animations » sur son téléphone ou son ordinateur, et le contenu reste visible sans JavaScript.

## Studio TikTok

`/studio/tiktok/` est une page interne. Elle porte `noindex` et aucun menu n'y mène : l'équipe la garde en favori sur son téléphone. Elle prépare une publication TikTok à partir de n'importe quel produit du catalogue, sans logiciel de montage.

1. **Choisir un produit :** recherche, ou filtres « Nouveautés », « Avec pyramide », « Promos » et « Tout ». L'adresse `/studio/tiktok/?p=<slug>` ouvre directement un produit.
2. **Régler :** phrase d'accroche (modèles proposés ou texte libre), cadrage de la photo et choix de la photo quand le produit en a plusieurs.
3. **Carrousel photo :** deux ou trois images 1080 × 1920.
   - Couverture : accroche, flacon en arche, nom et prix.
   - Pyramide olfactive : seulement si la fiche contient des notes.
   - Appel à commander : prix, numéro WhatsApp, livraison et paiement.
4. **Vidéo de 10 s :** les mêmes écrans, animés. Elle est enregistrée dans le navigateur, en MP4 quand le téléphone le permet, sinon en WebM. Elle est muette : on ajoute un son tendance dans TikTok.
5. **Légende :** texte prêt à coller, avec le prix, le numéro WhatsApp et des hashtags. Ces hashtags combinent des tags fixes, la marque et les notes principales.

Sur téléphone, le bouton « Partager sur TikTok » copie la légende, puis ouvre le menu de partage avec les fichiers : il suffit de choisir TikTok. Sur ordinateur, les fichiers sont téléchargés.

Fonctionnement :

- **Images.** Elles transitent par `/media/*`, un relais Netlify vers `https://tmtc.sn/wp-content/uploads/*`. Il est généré par `scripts/write-redirects.mjs`. Sans ce relais, le navigateur refuserait d'exporter un canevas qui contient des photos d'un autre domaine.
- **Données.** `src/pages/data/studio.json.ts` produit `/data/studio.json` au build : nom, prix, photos, notes et marque de chaque produit.
- **Provenance des visiteurs.** Le lien à mettre dans la bio TikTok est `https://tmtc.sn/?utm_source=tiktok`. Un visiteur arrivé par ce lien est mémorisé 30 jours (`src/scripts/source.ts`). Ses commandes et messages WhatsApp se terminent alors par « (Vu sur TikTok) ». La même chose fonctionne avec `instagram` et `facebook`.

## Espace publication

`/admin/` est l'outil de l'équipe pour alimenter le site et les réseaux depuis un téléphone : nouveautés, promotions, vidéos et annonces. La page porte `noindex`, est exclue de `robots.txt` et est protégée par un mot de passe. Elle s'installe sur l'écran d'accueil comme une application (`public/admin.webmanifest`).

1. **Nouvelle publication.** Choisir le type (nouveauté, promo, vidéo, annonce), ajouter jusqu'à 10 photos ou une vidéo (300 Mo au plus), un titre et un texte. En option :
   - produits du catalogue liés ;
   - badge (« -20 % », « Nouveau »…) ;
   - date de fin, après laquelle la publication disparaît du site ;
   - lien vers la publication TikTok, Instagram ou Facebook.
2. **En ligne tout de suite, sans nouveau build.** La publication apparaît sur `/actualites/` et, si « À la une » est coché, sur l'accueil. Si « Bandeau » est coché, elle remplace aussi le message du bandeau du haut de toutes les pages.
3. **Publier partout.** Une fois les comptes connectés (« Réseaux connectés »), les réseaux cochés dans le formulaire partent dès l'enregistrement :
   - Facebook : photos ou Reel ;
   - Instagram : photo, carrousel ou Reel, plus la story ;
   - TikTok : vidéo en brouillon dans l'application.

   L'écran suit l'avancement réseau par réseau, avec « Voir » et « Réessayer ». Configuration unique (applications Meta et TikTok, clés sur Netlify) : voir [docs/PUBLICATION-AUTOMATIQUE.md](docs/PUBLICATION-AUTOMATIQUE.md).
4. **Partage à la main**, pour WhatsApp ou un réseau non connecté. Kit par réseau (TikTok, Instagram, Facebook, statut WhatsApp) :
   - visuels encadrés aux couleurs de TMTC, en 1080 × 1920 ou 1080 × 1350, ou photos d'origine ;
   - vidéo d'origine ;
   - légende adaptée au réseau.

   Sur téléphone, « Partager » copie la légende et ouvre le menu de partage avec les fichiers. La case « Publié » garde la trace des réseaux déjà servis.

Les photos sont redimensionnées dans le navigateur avant l'envoi (2 048 px au plus).

**Français ou arabe.** Le bouton « عربي / Français » en haut de l'écran bascule toute l'interface, de droite à gauche en arabe ; le choix est retenu sur le téléphone. Les textes publiés (site, visuels, légendes) restent en français. Les traductions sont dans `src/scripts/admin-i18n.ts`.

### Fonctionnement

- **Fonctions Netlify** (`netlify/functions/`) :

  | Adresse | Rôle |
  | --- | --- |
  | `/api/admin/*` | connexion, publications, envoi des fichiers, comptes connectés, publication sur les réseaux ; jeton requis |
  | `/api/social/:net/callback` | retour de Facebook ou de TikTok après la connexion d'un compte |
  | `publish-cron` (planifiée) | termine les publications en cours toutes les 5 minutes |
  | `/api/feed` | publications visibles |
  | `/api/bandeau` | message du bandeau |
  | `/medias/:id` | photos et vidéos, avec prise en charge des requêtes `Range` |

  Le code partagé est dans `netlify/shared/` : `core.mts` (publications, fichiers, session), `social.mts` (API Meta et TikTok) et `publish.mts` (moteur de publication).
- **Stockage : Netlify Blobs.**
  - Le magasin `tmtc-posts` contient une entrée JSON par publication.
  - Le magasin `tmtc-media` contient les fichiers, découpés en morceaux de 3 Mio. C'est ce découpage qui permet d'envoyer une vidéo malgré la limite de 6 Mo par requête des fonctions.
  - Le magasin `tmtc-social` contient les autorisations des comptes TMTC ; elles ne sont jamais renvoyées au navigateur.
  - Le magasin `tmtc-jobs` contient l'état des envois vers les réseaux.
- **Cache.** Le CDN garde le flux 5 minutes et le vide dès qu'une publication change. Les fichiers sont immuables.
- **Mot de passe.** Il est lu dans la variable d'environnement `ADMIN_PASSWORD` (8 caractères au moins, portée « Functions »). Pour le changer :
  1. Netlify → *Project configuration* → *Environment variables* ;
  2. modifier `ADMIN_PASSWORD` ;
  3. redéployer.

  Le changement déconnecte tous les téléphones. Une session dure 30 jours.
- **En local.** `ADMIN_PASSWORD=… npm run dev` : le module `@netlify/vite-plugin` émule les fonctions et Blobs (données dans `.netlify/`). L'émulateur abîme les envois binaires ; le navigateur le détecte (erreur `chunk-size`) et renvoie alors les morceaux en base64. `npm run preview` ne sert pas les fonctions.

## Commandes

```bash
npm install
npm run dev       # serveur local : http://localhost:4321
npm run build     # build dans dist/ + génération de dist/_redirects
npm run preview   # prévisualiser le build
npm run sync      # re-télécharger le catalogue depuis tmtc.sn
```

`npm run sync` accepte la variable `WC_URL` pour pointer vers une autre installation WooCommerce. Derrière un proxy HTTP, lancez-le avec `NODE_USE_ENV_PROXY=1 npm run sync` (Node 22 ou plus).

## Modifier le contenu

- **Coordonnées, horaires, frais de livraison, marques, chiffres clés :** `src/data/site.ts`.
- **Réseaux sociaux :** le tableau `socials` dans `src/data/site.ts`. Pour ajouter un réseau (YouTube par exemple) :
  1. ajoutez une entrée `{ key: 'youtube', label: 'YouTube', handle: '@…', url: 'https://…', cta: "S'abonner", pitch: '…', color: '#FF0000' }` ;
  2. vérifiez que l'icône existe dans `src/lib/icons.ts` (`youtube`, `linkedin` et `snapchat` y sont déjà, et figurent dans le type `SocialKey`).

  Le nouveau réseau apparaît alors partout : en-tête, pied de page, page Réseaux sociaux et données structurées.
- **Univers de la boutique** (regroupement des catégories) : `src/data/universes.ts`.
- **Produits, prix, photos :** dans WooCommerce, puis `npm run sync` et un nouveau build.

## Mise en ligne (Netlify)

Site de test : **https://tmtc-refonte.netlify.app** (projet Netlify « tmtc-refonte »).

Sur ce projet, la variable d'environnement `NOINDEX=1` ajoute une balise `noindex` à chaque page, pour que Google n'indexe pas l'adresse de test. **Supprimez-la avant de passer le domaine tmtc.sn sur ce site.**

`netlify.toml` est prêt : commande `npm run build`, dossier publié `dist`, Node 22, en-têtes de cache. Pour mettre à jour le catalogue chaque jour, deux options :

- un « build hook » Netlify déclenché par WooCommerce ;
- une tâche planifiée qui lance `npm run sync && npm run build`.

## Pistes pour une phase 2

- Commande enregistrée directement dans WooCommerce, via l'API Store `cart` et `checkout`. Il faudra autoriser le domaine du nouveau site dans WordPress (en-têtes CORS) et gérer le nonce de l'API Store.
- Paiement en ligne Wave et Orange Money, par leurs API marchandes.
- Suivi de commande et comptes clients.
- Publication TikTok automatique (Content Posting API). TMTC doit d'abord créer une application développeur TikTok, et TikTok doit l'auditer. Sans cet audit, les vidéos publiées restent privées.
- Publication automatique sur Facebook et Instagram depuis l'espace publication, via l'API Graph de Meta. Il faut un compte Instagram professionnel relié à la page Facebook, une application Meta et l'accès Business de TMTC.

## Aperçu

| Accueil | Réseaux sociaux | Fiche produit |
| --- | --- | --- |
| ![Accueil](docs/captures/accueil-desktop.jpg) | ![Réseaux sociaux](docs/captures/reseaux-sociaux-desktop.jpg) | ![Fiche produit](docs/captures/fiche-produit-desktop.jpg) |
