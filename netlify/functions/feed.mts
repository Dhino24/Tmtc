// Flux public des publications : /api/feed (liste) et /api/bandeau (message du haut de page).
// Mis en cache par le CDN ; chaque modification dans l'espace publication purge le tag « feed ».
import type { Config } from '@netlify/functions';
import { allPosts, isLive, json, publicPost } from '../shared/core.mts';

const CACHE = {
  'cache-control': 'public, max-age=30',
  // 5 minutes au plus : une promotion arrivée à sa date de fin disparaît d'elle-même.
  'netlify-cdn-cache-control': 'public, durable, s-maxage=300, stale-while-revalidate=300',
  'netlify-cache-tag': 'feed',
};

export default async (req: Request) => {
  const live = (await allPosts()).filter((p) => isLive(p));

  if (new URL(req.url).pathname.startsWith('/api/bandeau')) {
    const b = live.find((p) => p.banner);
    return json({ banner: b ? { id: b.id, title: b.title, badge: b.badge ?? null } : null }, 200, CACHE);
  }
  return json({ posts: live.slice(0, 60).map(publicPost) }, 200, CACHE);
};

export const config: Config = {
  path: ['/api/feed', '/api/bandeau'],
  method: ['GET', 'HEAD'],
};
