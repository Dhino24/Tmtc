# Publication automatique sur Facebook, Instagram et TikTok

L'espace publication (`/admin/`) envoie chaque nouvelle publication sur les réseaux d'un seul geste. Tout passe par les API officielles et gratuites de Meta et de TikTok, appelées directement par le site : pas d'abonnement, pas d'outil tiers.

Ce guide s'adresse à la personne qui configure le site, **une seule fois**. Ensuite, l'équipe n'a plus qu'à appuyer sur « Publier ».

## Ce que fait l'outil

| Réseau | Photos | Vidéo | Résultat |
| --- | --- | --- | --- |
| Facebook (page TMTC) | publication avec 1 à 10 photos | Reel (vidéo verticale de 3 à 90 s) | publié directement |
| Instagram (compte pro relié à la page) | photo ou carrousel 4:5 | Reel | publié directement |
| Story Instagram | 1 à 3 visuels 9:16 | (non) | publiée directement |
| TikTok (@tmtc010) | (non, voir plus bas) | vidéo | **brouillon** dans l'application TikTok : il reste à ajouter un son et à appuyer sur « Publier » |

- **Visuels.** Les photos sont mises au format de chaque réseau, avec le cadre TMTC (titre, prix, WhatsApp) si l'option est cochée. Pour TikTok, les images restent sans texte ni logo, comme l'exigent ses règles.
- **Légendes.** Chaque réseau reçoit sa légende, modifiable avant l'envoi dans la partie « Partager à la main ».
- **Suivi.** L'écran affiche l'avancement réseau par réseau, un lien « Voir » vers la publication, et « Réessayer » en cas d'échec. Le partage manuel reste disponible pour WhatsApp et pour tout réseau non connecté.
- **Page fermée en cours de route.** L'envoi reprend à la prochaine ouverture de l'espace publication. Une tâche planifiée termine aussi, toutes les 5 minutes, les étapes qui ne demandent pas d'envoyer de fichier.

## 1. Facebook et Instagram : l'application Meta

Prérequis :

- le compte Instagram de TMTC est un compte **professionnel** (Entreprise ou Créateur) ;
- il est **relié à la page Facebook** TMTC ;
- la personne qui fait la configuration **administre la page**.

Étapes sur [developers.facebook.com](https://developers.facebook.com/) (les intitulés peuvent varier légèrement) :

1. **Créer l'application.** *My Apps* → *Create app*. Choisir les cas d'usage :
   - « Gérer tout sur votre Page » (*Manage everything on your Page*) ;
   - « Instagram API » avec **connexion Facebook** (*API setup with Facebook login*).
2. **Autorisations.** Dans ces cas d'usage, ajouter :
   - pour la page : `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `business_management` (les Reels Facebook n'en demandent pas d'autre) ;
   - pour Instagram : `instagram_basic`, `instagram_content_publish`.
3. **Adresse de retour.** *Facebook Login for Business* → *Settings* → *Valid OAuth Redirect URIs* :
   - `https://tmtc-refonte.netlify.app/api/social/meta/callback`
   - et, le jour de la bascule, `https://tmtc.sn/api/social/meta/callback`.
4. **Fiche de l'application.** *App settings* → *Basic* :
   - icône (de 512 à 1024 px) et catégorie ;
   - *Privacy Policy URL* : `https://tmtc-refonte.netlify.app/politique-de-confidentialite/` ;
   - *User data deletion* : `https://tmtc-refonte.netlify.app/politique-de-confidentialite/#suppression-des-donnees`.
5. **Rôles.** *App roles* : la personne qui gère la page TMTC doit être **administrateur** de l'application. Ainsi l'accès « standard » aux autorisations suffit et aucune vérification par Meta (*App Review*) n'est nécessaire.
6. **Mettre l'application en ligne** (*Live*). Indispensable : en mode développement, les publications ne sont visibles que des membres de l'application.
7. **Clés.** Noter l'*App ID* et l'*App Secret* (même page *Basic*).

## 2. TikTok : l'application TikTok for Developers

Sur [developers.tiktok.com](https://developers.tiktok.com/) :

1. **Créer l'application.** *Manage apps* → *Connect an app*. Remplir :
   - nom, icône, catégorie, description ;
   - *Privacy Policy* : `https://tmtc-refonte.netlify.app/politique-de-confidentialite/` ;
   - *Terms of Service* : `https://tmtc-refonte.netlify.app/livraison-paiement/` ;
   - plateforme *Web*, avec l'adresse du site.
2. **Produits.**
   - Ajouter **Login Kit**, avec l'adresse de retour `https://tmtc-refonte.netlify.app/api/social/tiktok/callback`.
   - Ajouter **Content Posting API**. Inutile d'activer *Direct Post*.
3. **Autorisations** (*scopes*) : `user.info.basic` et `video.upload`.
4. **Bac à sable** (*Sandbox*) :
   - créer un bac à sable ;
   - dans *Target users*, ajouter le compte **@tmtc010** en vous connectant avec lui ;
   - noter la *Client key* et le *Client secret* **du bac à sable**.

> **Pourquoi un brouillon, et pourquoi rester en bac à sable.** TikTok ne publie directement que pour les applications qu'il a auditées, et ses règles refusent les outils qui servent à publier sur ses propres comptes. Le bac à sable autorise l'envoi en brouillon vers le compte TMTC, sans audit. La vidéo arrive alors dans la boîte de réception de l'application TikTok : il reste à ajouter un son tendance et à publier, ce qui est de toute façon recommandé pour la portée. Ce mode est à confirmer lors du premier essai réel.

**Photos sur TikTok (plus tard, facultatif).** TikTok n'accepte des photos que depuis un domaine vérifié chez lui, par un enregistrement DNS. Cette vérification sera possible une fois le site passé sur `tmtc.sn`. Ensuite, ajouter la variable `TIKTOK_PHOTOS=1`. D'ici là, les photos se partagent sur TikTok avec le partage manuel.

## 3. Enregistrer les clés sur Netlify

Netlify → projet du site → *Project configuration* → *Environment variables*. Ajouter :

| Variable | Valeur |
| --- | --- |
| `META_APP_ID` | App ID Meta |
| `META_APP_SECRET` | App Secret Meta |
| `TIKTOK_CLIENT_KEY` | Client key TikTok (bac à sable) |
| `TIKTOK_CLIENT_SECRET` | Client secret TikTok (bac à sable) |

Puis **redéployer**. Les clés restent sur Netlify : elles ne doivent circuler ni par e-mail ni par message.

## 4. Connecter les comptes (dans l'espace publication)

1. Ouvrir `/admin/` → **Réseaux connectés**.
2. **Connecter Facebook et Instagram.** Se connecter avec le compte qui gère la page, cocher la page TMTC et son compte Instagram, puis accepter toutes les autorisations.
3. **Connecter TikTok.** Se connecter avec @tmtc010 et accepter.
4. **Faire un essai.** Créer une publication de test masquée du site, puis la publier sur un réseau.

La connexion Facebook ne s'arrête pas d'elle-même. Elle cesse seulement si le mot de passe Facebook change ou si l'accès est retiré. TikTok peut demander de se reconnecter, au plus tard tous les 6 mois ; la date limite est affichée dans « Réseaux connectés ».

## Limites à connaître

- **Facebook.** Les vidéos partent en Reel, donc verticales et de 3 à 90 secondes. Une vidéo horizontale ou plus longue se partage à la main.
- **Instagram.**
  - 100 publications automatiques par 24 heures au plus ;
  - Reels de 3 secondes à 15 minutes ;
  - les stories automatiques se font à partir de photos.
- **TikTok.**
  - 5 brouillons en attente par 24 heures au plus : publiez ou supprimez les anciens ;
  - le lien d'envoi expire au bout d'une heure, et l'outil le renouvelle tout seul.
- **Vidéos.** Elles sont envoyées depuis le serveur du site, pendant que l'espace publication est ouvert. Laissez la page ouverte jusqu'à la fin de l'envoi.

## Pour les développeurs

- **Code.**

  | Fichier | Rôle |
  | --- | --- |
  | `netlify/shared/social.mts` | appels aux API, connexions (OAuth), renouvellement des jetons TikTok, envoi des vidéos en flux |
  | `netlify/shared/publish.mts` | moteur de publication par étapes, verrou, reprise |
  | `netlify/functions/social.mts` | retour OAuth (`/api/social/:net/callback`) |
  | `netlify/functions/publish-cron.mts` | tâche planifiée toutes les 5 minutes |

  Routes d'administration : `/api/admin/social` et `/api/admin/publish`.
- **Stockage (Netlify Blobs).**
  - `tmtc-social` : jetons des comptes TMTC, jamais renvoyés au navigateur ;
  - `tmtc-jobs` : état des envois.
- **Reprise.** Une vidéo Meta part en un seul envoi continu. En cas de coupure, l'outil lit le nombre d'octets reçus par Meta et reprend à cet endroit. Une vidéo TikTok part en morceaux de 10 Mio, ou en un seul morceau jusqu'à 20 Mio.
- **Tests locaux sans vrais comptes.** La variable `SOCIAL_MOCK_BASE=http://localhost:4400` redirige tous les appels vers de faux serveurs Meta et TikTok. Ne jamais la définir sur Netlify.
