// API de l'espace publication (/admin/). Toutes les routes, sauf la connexion, exigent un jeton.
import type { Config, Context } from '@netlify/functions';
import {
  CHUNK, IMAGE_TYPES, MAX_IMAGE, MAX_VIDEO, VIDEO_TYPES,
  allPosts, checkPassword, cleanPost, deleteMedia, fail, isAuthorized, isId, issueToken, json, media, newId,
  passwordConfigured, posts, purge, type MediaMeta, type Post,
} from '../shared/core.mts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default async (req: Request, _context: Context) => {
  const parts = new URL(req.url).pathname.replace(/^\/api\/admin\/?/, '').split('/').filter(Boolean);
  const [route, id, extra] = parts;
  const method = req.method;

  if (route === 'login' && method === 'POST') {
    if (!passwordConfigured()) return fail(503, 'Le mot de passe de l’espace publication n’est pas encore configuré sur Netlify (variable ADMIN_PASSWORD).');
    const body = await req.json().catch(() => ({}));
    if (!checkPassword(body?.password)) {
      await wait(900);
      return fail(401, 'Mot de passe incorrect.');
    }
    return json({ token: issueToken() });
  }

  if (!isAuthorized(req)) return fail(401, 'Session expirée : reconnectez-vous.');

  /* ----- Publications ----- */
  if (route === 'posts') {
    const store = posts();
    if (method === 'GET' && !id) return json({ posts: await allPosts() });

    if (method === 'POST' && !id) {
      const post = await cleanPost(await req.json().catch(() => null));
      if (typeof post === 'string') return fail(400, post);
      await store.setJSON(post.id, post);
      await purge(['feed']);
      return json({ post }, 201);
    }

    if (!isId(id)) return fail(404, 'Publication introuvable.');
    const previous = (await store.get(id, { type: 'json' })) as Post | null;
    if (!previous) return fail(404, 'Publication introuvable.');

    if (method === 'PUT') {
      const post = await cleanPost(await req.json().catch(() => null), previous);
      if (typeof post === 'string') return fail(400, post);
      await store.setJSON(id, post);
      // Fichiers retirés de la publication : supprimés du stockage.
      const kept = new Set(post.media.flatMap((m) => [m.id, m.poster]));
      await deleteMedia(previous.media.flatMap((m) => [m.id, m.poster]).filter((m): m is string => !!m && !kept.has(m)));
      await purge(['feed']);
      return json({ post });
    }

    if (method === 'DELETE') {
      await store.delete(id);
      await deleteMedia(previous.media.flatMap((m) => [m.id, m.poster]).filter((m): m is string => !!m));
      await purge(['feed']);
      return json({ ok: true });
    }
  }

  /* ----- Envoi des fichiers, par morceaux de 3 Mo ----- */
  if (route === 'media') {
    const store = media();

    if (method === 'POST' && !id) {
      const body = await req.json().catch(() => ({}));
      const mime = String(body?.mime || '').toLowerCase();
      const size = Number(body?.size);
      const isImage = IMAGE_TYPES.includes(mime);
      if (!isImage && !VIDEO_TYPES.includes(mime)) return fail(415, 'Format non pris en charge : photos JPEG, PNG ou WebP, vidéos MP4, MOV ou WebM.');
      if (!(size > 0) || size > (isImage ? MAX_IMAGE : MAX_VIDEO)) {
        return fail(413, isImage ? 'Photo trop lourde (15 Mo au plus).' : 'Vidéo trop lourde (300 Mo au plus).');
      }
      const mediaId = newId();
      const meta: MediaMeta = { mime, size, parts: Math.ceil(size / CHUNK), complete: false, createdAt: new Date().toISOString() };
      await store.setJSON(`${mediaId}/meta`, meta);
      return json({ id: mediaId, chunk: CHUNK, parts: meta.parts }, 201);
    }

    if (!isId(id)) return fail(404, 'Fichier introuvable.');
    const meta = (await store.get(`${id}/meta`, { type: 'json' })) as MediaMeta | null;
    if (!meta) return fail(404, 'Fichier introuvable.');

    if (method === 'PUT' && extra !== undefined) {
      const n = Number(extra);
      if (!Number.isInteger(n) || n < 0 || n >= meta.parts) return fail(400, 'Morceau invalide.');
      // Envoi binaire normalement ; repli en base64 (texte) si un intermédiaire abîme le binaire.
      const base64 = req.headers.get('x-chunk-encoding') === 'base64';
      const bytes = base64 ? Buffer.from(await req.text(), 'base64') : new Uint8Array(await req.arrayBuffer());
      const expected = n === meta.parts - 1 ? meta.size - n * CHUNK : CHUNK;
      if (bytes.byteLength !== expected) {
        return json({ error: `Morceau ${n} incomplet (${bytes.byteLength} octets au lieu de ${expected}).`, code: 'chunk-size' }, 400);
      }
      await store.set(`${id}/${n}`, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
      return json({ ok: true });
    }

    if (method === 'POST' && extra === 'done') {
      const { blobs } = await store.list({ prefix: `${id}/` });
      const have = new Set(blobs.map((b) => b.key));
      const missing = Array.from({ length: meta.parts }, (_, i) => i).filter((i) => !have.has(`${id}/${i}`));
      if (missing.length) return fail(409, `Morceaux manquants : ${missing.join(', ')}.`);
      await store.setJSON(`${id}/meta`, { ...meta, complete: true });
      return json({ id, url: `/medias/${id}` });
    }
  }

  if (route === 'check' && method === 'GET') return json({ ok: true });

  return fail(404, 'Route inconnue.');
};

export const config: Config = {
  path: '/api/admin/*',
};
