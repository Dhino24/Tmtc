// Photos et vidéos publiées depuis l'espace publication : /medias/<id>.
// Les fichiers sont stockés par morceaux de 3 Mo ; chaque réponse en renvoie au plus un
// (requêtes « Range », comme le font les lecteurs vidéo des navigateurs).
import type { Config, Context } from '@netlify/functions';
import { CHUNK, isId, media, type MediaMeta } from '../shared/core.mts';

export default async (req: Request, context: Context) => {
  const id = context.params.id;
  const notFound = () => new Response('Fichier introuvable', { status: 404, headers: { 'cache-control': 'no-store' } });
  if (!isId(id)) return notFound();

  const store = media();
  const meta = (await store.get(`${id}/meta`, { type: 'json' })) as MediaMeta | null;
  if (!meta?.complete) return notFound();

  const size = meta.size;
  let start = 0;
  let end = size - 1;
  const range = req.headers.get('range');
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!m || (m[1] === '' && m[2] === '')) {
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    }
    if (m[1] === '') {
      start = Math.max(0, size - Number(m[2])); // « bytes=-500 » : les 500 derniers octets
    } else {
      start = Number(m[1]);
      if (m[2] !== '') end = Math.min(size - 1, Number(m[2]));
    }
    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    }
  }

  // Un seul morceau par réponse.
  const n = Math.floor(start / CHUNK);
  end = Math.min(end, (n + 1) * CHUNK - 1, size - 1);
  const partial = start > 0 || end < size - 1 || !!range;

  const chunk = (await store.get(`${id}/${n}`, { type: 'arrayBuffer' })) as ArrayBuffer | null;
  if (!chunk) return notFound();
  const body = chunk.slice(start - n * CHUNK, end - n * CHUNK + 1);

  const headers: Record<string, string> = {
    'content-type': meta.mime,
    'content-length': String(body.byteLength),
    'accept-ranges': 'bytes',
    'content-disposition': 'inline',
    'x-content-type-options': 'nosniff',
  };
  if (partial) {
    headers['content-range'] = `bytes ${start}-${end}/${size}`;
    // Les réponses partielles ne sont pas mises en cache par le CDN.
    headers['cache-control'] = 'public, max-age=86400';
    headers['netlify-cdn-cache-control'] = 'no-store';
  } else {
    // Un identifiant ne désigne jamais qu'un seul fichier : cache long.
    headers['cache-control'] = 'public, max-age=31536000, immutable';
    headers['netlify-cdn-cache-control'] = 'public, durable, s-maxage=31536000';
    headers['netlify-cache-tag'] = `m-${id}`;
  }
  return new Response(body, { status: partial ? 206 : 200, headers });
};

export const config: Config = {
  path: '/medias/:id',
  method: ['GET', 'HEAD'],
};
