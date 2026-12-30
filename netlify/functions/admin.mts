// API de l'espace publication (/admin/). Toutes les routes, sauf la connexion, exigent un jeton.
import type { Config, Context } from '@netlify/functions';
import {
  CHUNK, IMAGE_TYPES, MAX_IMAGE, MAX_VIDEO, VIDEO_TYPES,
  allPosts, checkPassword, cleanPost, deleteMedia, fail, isAuthorized, isId, issueToken, json, media, newId,
  passwordConfigured, posts, purge, type MediaMeta, type Post,
} from '../shared/core.mts';
import { NET_KEYS, advance, allJobs, createJob, deleteJob, jobs, retryNet, summary, type Job, type NetKey } from '../shared/publish.mts';
import { authUrl, checkMetaKeys, checkTiktokKeys, disconnect, metaKeys, selectMetaPage, socialStatus, tiktokKeys } from '../shared/social.mts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const KEYS_INVALID = 'Facebook refuse les clés enregistrées sur Netlify : vérifiez META_APP_ID et META_APP_SECRET (clé principale de l’application, ni Threads ni Instagram), puis redéployez.';
const TIKTOK_KEYS_INVALID = 'TikTok refuse les clés enregistrées sur Netlify : vérifiez TIKTOK_CLIENT_KEY et TIKTOK_CLIENT_SECRET (clés du bac à sable, copiées depuis la même application), puis redéployez.';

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
      await deleteJob(id);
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

  /* ----- Réseaux connectés ----- */
  if (route === 'social') {
    if (method === 'GET' && !id) return json(await socialStatus());
    const net = id === 'meta' || id === 'tiktok' ? id : null;
    if (!net) return fail(404, 'Réseau inconnu.');
    if (method === 'POST' && extra === 'start') {
      const ready = net === 'meta' ? metaKeys().id && metaKeys().secret : tiktokKeys().key && tiktokKeys().secret;
      if (!ready) return json({ error: 'Les clés de l’application ne sont pas encore enregistrées sur Netlify (voir le guide).', code: 'keys_missing' }, 503);
      if (net === 'meta' && !(await checkMetaKeys()).ok) return json({ error: KEYS_INVALID, code: 'keys_invalid' }, 503);
      if (net === 'tiktok' && !(await checkTiktokKeys()).ok) return json({ error: TIKTOK_KEYS_INVALID, code: 'tiktok_keys_invalid' }, 503);
      return json({ url: authUrl(net, new URL(req.url).origin) });
    }
    if (method === 'GET' && extra === 'check') return json(net === 'meta' ? await checkMetaKeys() : await checkTiktokKeys());
    if (method === 'PUT' && net === 'meta') {
      const body = await req.json().catch(() => ({}));
      if (!(await selectMetaPage(String(body?.pageId || '')))) return fail(400, 'Page inconnue.');
      return json(await socialStatus());
    }
    if (method === 'DELETE') {
      await disconnect(net);
      return json(await socialStatus());
    }
  }

  /* ----- Publication automatique sur les réseaux ----- */
  if (route === 'publish') {
    if (method === 'GET' && !id) return json({ jobs: (await allJobs()).map(summary) });
    if (!isId(id)) return fail(404, 'Publication introuvable.');
    if (method === 'GET') return json({ job: summary((await jobs().get(id, { type: 'json' })) as Job | null) });
    if (method === 'DELETE') { await deleteJob(id); return json({ ok: true }); }
    if (method === 'POST' && !extra) {
      const post = (await posts().get(id, { type: 'json' })) as Post | null;
      if (!post) return fail(404, 'Publication introuvable.');
      const job = await createJob(post, await req.json().catch(() => ({})), new URL(req.url).origin);
      return json({ job: summary(job) }, 201);
    }
    if (method === 'POST' && extra === 'step') {
      const job = await advance(id, 20000);
      if (!job) return json({ job: summary((await jobs().get(id, { type: 'json' })) as Job | null), busy: true });
      return json({ job: summary(job) });
    }
    if (method === 'POST' && extra === 'retry') {
      const body = await req.json().catch(() => ({}));
      const net = NET_KEYS.includes(body?.net) ? (body.net as NetKey) : null;
      if (!net) return fail(400, 'Réseau inconnu.');
      return json({ job: summary(await retryNet(id, net)) });
    }
  }

  if (route === 'check' && method === 'GET') return json({ ok: true });

  return fail(404, 'Route inconnue.');
};

export const config: Config = {
  path: '/api/admin/*',
};
