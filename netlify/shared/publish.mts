// Publication automatique sur Facebook, Instagram (publication + story) et TikTok (brouillon).
// Chaque réseau avance par petites étapes (quelques secondes chacune) : l'espace publication
// appelle /api/admin/publish/<id>/step tant qu'il reste du travail, et une tâche planifiée
// (publish-cron) prend le relais si la page est fermée. Un verrou évite deux envois simultanés.
import { getStore } from '@netlify/blobs';
import { randomUUID } from 'node:crypto';
import { deleteMedia, isId, media, posts, type MediaMeta, type Post } from './core.mts';
import { ApiError, GRAPH_VERSION, graph, hosts, metaConn, metaPage, pushBytes, tiktok, tiktokAccess, tiktokConn, tiktokPhotos } from './social.mts';

export const jobs = () => getStore({ name: 'tmtc-jobs', consistency: 'strong' });

export const NET_KEYS = ['facebook', 'instagram', 'story', 'tiktok'] as const;
export type NetKey = (typeof NET_KEYS)[number];
type State = 'run' | 'wait' | 'done' | 'draft' | 'error';
export interface NetJob {
  state: State;
  step: string;
  data: Record<string, any>;
  next?: number;
  tries: number;
  startedAt: number;
  url?: string;
  error?: string;
  errorCode?: string;
  at: string;
}
export interface JobInput {
  title: string;
  link: string;
  feed: string[];
  story: string[];
  tiktok: string[];
  video?: { id: string; size: number; mime: string; w?: number; h?: number; dur?: number; poster?: string };
  captions: { facebook: string; instagram: string; tiktok: string };
}
export interface Job { postId: string; origin: string; createdAt: string; updatedAt: string; input: JobInput; nets: Partial<Record<NetKey, NetJob>> }

const now = () => Date.now();
const TERMINAL: State[] = ['done', 'draft', 'error'];
export const isActive = (j: Job) => Object.values(j.nets).some((n) => n && !TERMINAL.includes(n.state));

/* ---------- Création ---------- */

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');

async function jpegIds(list: unknown, max: number) {
  const out: string[] = [];
  for (const id of Array.isArray(list) ? list.slice(0, max) : []) {
    if (!isId(id)) continue;
    const meta = (await media().get(`${id}/meta`, { type: 'json' })) as MediaMeta | null;
    if (meta?.complete && meta.mime === 'image/jpeg' && meta.size <= 8 * 1024 * 1024) out.push(id);
  }
  return out;
}

function fresh(step = 'start'): NetJob {
  return { state: 'run', step, data: {}, tries: 0, startedAt: now(), at: new Date().toISOString() };
}
function refused(code: string, error: string): NetJob {
  return { ...fresh('refused'), state: 'error', errorCode: code, error };
}

/** Prépare (ou complète) le travail de publication d'une publication du site. */
export async function createJob(post: Post, body: any, origin: string): Promise<Job> {
  const store = jobs();
  const previous = (await store.get(post.id, { type: 'json' })) as Job | null;
  const wanted: NetKey[] = (Array.isArray(body?.nets) ? body.nets : []).filter((n: any) => NET_KEYS.includes(n));
  const video = post.media.find((m) => m.type === 'video');

  const input: JobInput = {
    title: post.title,
    link: `${origin}/actualites/#p-${post.id}`,
    feed: await jpegIds(body?.renders?.feed, 10),
    story: await jpegIds(body?.renders?.story, 3),
    tiktok: await jpegIds(body?.renders?.tiktok, 10),
    video: video ? { id: video.id, size: video.size, mime: video.mime, w: video.w, h: video.h, dur: video.dur, poster: video.poster } : undefined,
    captions: {
      facebook: str(body?.captions?.facebook, 5000),
      instagram: str(body?.captions?.instagram, 2200),
      tiktok: str(body?.captions?.tiktok, 2200),
    },
  };
  // Visuels d'un envoi précédent qui ne servent plus : supprimés.
  if (previous) {
    const keep = new Set([...input.feed, ...input.story, ...input.tiktok]);
    const old = [...previous.input.feed, ...previous.input.story, ...previous.input.tiktok].filter((id) => !keep.has(id));
    const running = Object.values(previous.nets).some((n) => n && !TERMINAL.includes(n.state));
    if (!running) await deleteMedia(old);
  }

  const [meta, tt] = await Promise.all([metaConn(), tiktokConn()]);
  const page = meta?.pages.find((p) => p.id === meta.pageId) ?? meta?.pages[0];
  const nets: Job['nets'] = { ...(previous?.nets ?? {}) };
  for (const net of wanted) {
    const before = nets[net];
    if (before && before.state !== 'error') continue; // déjà publié ou en cours : jamais deux fois
    if (net === 'facebook') {
      if (!page) nets[net] = refused('not_connected', 'Facebook n’est pas connecté.');
      else if (video && !reelOk(input.video!)) nets[net] = refused('fb_reel_format', 'Facebook publie les vidéos en Reel : vidéo verticale de 3 à 90 secondes.');
      else nets[net] = fresh();
    } else if (net === 'instagram' || net === 'story') {
      if (!page?.ig) nets[net] = refused('no_instagram', 'Aucun compte Instagram professionnel n’est relié à la page Facebook connectée.');
      else if (net === 'story' && (video || !input.story.length)) nets[net] = refused('story_photos', 'La story automatique se fait à partir des photos.');
      else if (net === 'instagram' && !video && !input.feed.length) nets[net] = refused('needs_media', 'Instagram demande au moins une photo ou une vidéo.');
      else if (net === 'instagram' && video && (video.dur ?? 3) < 3) nets[net] = refused('ig_short', 'Instagram refuse les vidéos de moins de 3 secondes.');
      else nets[net] = fresh();
    } else if (net === 'tiktok') {
      if (!tt) nets[net] = refused('not_connected', 'TikTok n’est pas connecté.');
      else if (!video && !(tiktokPhotos() && input.tiktok.length)) nets[net] = refused('tiktok_video_only', 'TikTok reçoit automatiquement les vidéos ; pour des photos, utilisez le partage manuel.');
      else nets[net] = fresh();
    }
  }
  const job: Job = {
    postId: post.id,
    origin,
    createdAt: previous?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    input,
    nets,
  };
  await store.setJSON(post.id, job);
  return job;
}

/** Reels Facebook : vertical, de 3 à 90 secondes (quand le navigateur a pu lire ces informations). */
function reelOk(v: NonNullable<JobInput['video']>) {
  if (v.w && v.h && v.w >= v.h) return false;
  if (v.dur && (v.dur < 3 || v.dur > 90)) return false;
  return true;
}

export async function retryNet(postId: string, net: NetKey) {
  const job = (await jobs().get(postId, { type: 'json' })) as Job | null;
  const nj = job?.nets[net];
  if (!job || !nj || nj.state !== 'error' || nj.step === 'refused') return job;
  job.nets[net] = fresh();
  job.updatedAt = new Date().toISOString();
  await jobs().setJSON(postId, job);
  return job;
}

export async function deleteJob(postId: string) {
  const job = (await jobs().get(postId, { type: 'json' })) as Job | null;
  if (!job) return;
  await jobs().delete(postId);
  await deleteMedia([...job.input.feed, ...job.input.story, ...job.input.tiktok]);
}

/* ---------- Verrou ---------- */

async function lock(postId: string, ms: number): Promise<string | null> {
  const store = jobs();
  const id = randomUUID();
  const value = { id, until: now() + ms };
  if ((await store.setJSON(`lock/${postId}`, value, { onlyIfNew: true })).modified) return id;
  const cur = await store.getWithMetadata(`lock/${postId}`, { type: 'json' });
  if (!cur) return (await store.setJSON(`lock/${postId}`, value, { onlyIfNew: true })).modified ? id : null;
  if ((cur.data as any)?.until > now()) return null;
  return (await store.setJSON(`lock/${postId}`, value, { onlyIfMatch: cur.etag! })).modified ? id : null;
}
async function unlock(postId: string, id: string) {
  const cur = (await jobs().get(`lock/${postId}`, { type: 'json' })) as { id: string } | null;
  if (cur?.id === id) await jobs().delete(`lock/${postId}`);
}

/* ---------- Avancement ---------- */

/** Fait avancer les réseaux d'une publication jusqu'à l'échéance. Renvoie null si un autre envoi est en cours. */
export async function advance(postId: string, budgetMs: number, uploads = true): Promise<Job | null> {
  const lockId = await lock(postId, budgetMs + 40000);
  if (!lockId) return null;
  try {
    const job = (await jobs().get(postId, { type: 'json' })) as Job | null;
    if (!job) return null;
    const deadline = now() + budgetMs;
    const ctx: Ctx = { start: now(), deadline, uploads };
    const finishedBefore = new Set(NET_KEYS.filter((k) => job.nets[k] && TERMINAL.includes(job.nets[k]!.state)));
    // Les attentes échues reprennent ; celles posées pendant cet appel attendent le suivant.
    for (const key of NET_KEYS) {
      const nj = job.nets[key];
      if (nj?.state === 'wait' && (nj.next ?? 0) <= now()) nj.state = 'run';
    }
    let progressed = true;
    while (progressed && now() < deadline) {
      progressed = false;
      for (const key of NET_KEYS) {
        const nj = job.nets[key];
        if (!nj || nj.state !== 'run' || now() >= deadline) continue;
        await runStep(job, key, nj, ctx);
        progressed = true;
      }
    }
    job.updatedAt = new Date().toISOString();
    await jobs().setJSON(postId, job);
    // Réseaux terminés pendant cet appel : notés sur la publication (« Partagée : … »).
    const newly = NET_KEYS.filter((k) => !finishedBefore.has(k) && (job.nets[k]?.state === 'done' || job.nets[k]?.state === 'draft'));
    if (newly.length) await markShared(postId, newly);
    return job;
  } finally {
    await unlock(postId, lockId);
  }
}

async function markShared(postId: string, nets: NetKey[]) {
  const store = posts();
  const post = (await store.get(postId, { type: 'json' })) as Post | null;
  if (!post) return;
  const at = new Date().toISOString();
  const shared = { ...post.shared };
  for (const n of nets) shared[n === 'story' ? 'instagram' : n] = at;
  await store.setJSON(postId, { ...post, shared });
}

const LIMIT_MS = 20 * 60 * 1000;

async function runStep(job: Job, key: NetKey, nj: NetJob, ctx: Ctx) {
  try {
    if (now() - nj.startedAt > LIMIT_MS) throw new ApiError('Le réseau n’a pas terminé le traitement à temps. Réessayez.', 0, false, 'timeout');
    if (key === 'facebook') await facebookStep(job, nj, ctx);
    else if (key === 'instagram') await instagramStep(job, nj, ctx);
    else if (key === 'story') await storyStep(job, nj);
    else await tiktokStep(job, nj, ctx);
    nj.tries = 0;
  } catch (err) {
    const e = err instanceof ApiError ? err : new ApiError((err as Error).message || 'Erreur inconnue.', 0, true);
    console.warn(`publish ${job.postId} ${key} ${nj.step}:`, e.message);
    if (e.retry && nj.tries < 4) {
      nj.tries++;
      nj.state = 'wait';
      nj.next = now() + 4000 * 2 ** nj.tries;
    } else {
      nj.state = 'error';
      nj.error = e.message;
      nj.errorCode = e.code !== undefined ? String(e.code) : undefined;
    }
  }
  nj.at = new Date().toISOString();
}

const wait = (nj: NetJob, ms: number, step?: string) => {
  if (step) nj.step = step;
  nj.state = 'wait';
  nj.next = now() + ms;
};
const finish = (nj: NetJob, url?: string, state: State = 'done') => {
  nj.state = state;
  nj.step = state;
  nj.url = url;
  nj.next = undefined;
};
const mediaLink = (job: Job, id: string) => `${job.origin}/medias/${id}`;
/**
 * Contexte d'un appel. Un envoi de vidéo peut durer jusqu'à ~50 s : il ne démarre qu'en tout début
 * d'appel (la fonction dispose alors de toute sa minute), et jamais depuis la tâche planifiée (30 s).
 */
interface Ctx { start: number; deadline: number; uploads: boolean }
const canUpload = (ctx: Ctx) => ctx.uploads && now() - ctx.start < 4000;
const uploadTimeout = (ctx: Ctx) => Math.max(10000, ctx.start + 54000 - now());

/* ----- Facebook (page) ----- */

async function facebookStep(job: Job, nj: NetJob, ctx: Ctx) {
  const page = await metaPage();
  const { input } = job;
  const cap = input.captions.facebook;
  switch (nj.step) {
    case 'start': {
      if (input.video) { nj.step = 'fb-reel-start'; return; }
      if (!input.feed.length) {
        const r = await graph('POST', `${page.id}/feed`, { message: cap, link: input.link }, page.token);
        return finish(nj, `https://www.facebook.com/${r.id}`);
      }
      if (input.feed.length === 1) {
        const r = await graph('POST', `${page.id}/photos`, { url: mediaLink(job, input.feed[0]), caption: cap }, page.token);
        return finish(nj, `https://www.facebook.com/${r.post_id ?? r.id}`);
      }
      nj.data.ids = [];
      nj.step = 'fb-photos';
      return;
    }
    case 'fb-photos': {
      const ids: string[] = nj.data.ids;
      if (ids.length < input.feed.length) {
        const r = await graph('POST', `${page.id}/photos`, { url: mediaLink(job, input.feed[ids.length]), published: 'false', temporary: 'true' }, page.token);
        ids.push(String(r.id));
        return;
      }
      const r = await graph('POST', `${page.id}/feed`, { message: cap, attached_media: ids.map((id) => ({ media_fbid: id })) }, page.token);
      return finish(nj, `https://www.facebook.com/${r.id}`);
    }
    case 'fb-reel-start': {
      const r = await graph('POST', `${page.id}/video_reels`, { upload_phase: 'start' }, page.token);
      nj.data = { videoId: String(r.video_id), uploadUrl: r.upload_url || `${hosts().rupload}/video-upload/${GRAPH_VERSION}/${r.video_id}` };
      nj.step = 'fb-reel-upload';
      return;
    }
    case 'fb-reel-upload': {
      if (!canUpload(ctx)) return wait(nj, ctx.uploads ? 0 : 15000); // envoi au début d'un appel suivant
      const v = input.video!;
      let offset = 0;
      if (nj.data.attempted) {
        // Envoi interrompu : on reprend là où Facebook s'est arrêté.
        const s = await graph('GET', nj.data.videoId, { fields: 'status' }, page.token).catch(() => null);
        offset = Number(s?.status?.uploading_phase?.bytes_transfered ?? s?.status?.uploading_phase?.bytes_transferred ?? 0) || 0;
      }
      nj.data.attempted = true;
      await jobs().setJSON(job.postId, job); // trace de la tentative, même si l'appel est coupé
      const res = await pushBytes(nj.data.uploadUrl, {
        method: 'POST', mediaId: v.id, from: offset, to: v.size, timeoutMs: uploadTimeout(ctx),
        headers: { authorization: `OAuth ${page.token}`, offset: String(offset), file_size: String(v.size), 'content-type': 'application/octet-stream' },
      });
      const body = safeJson(res.body);
      if (res.status >= 300 || body?.success === false || body?.error || body?.debug_info) {
        throw new ApiError(`Envoi de la vidéo refusé par Facebook (${body?.debug_info?.message || body?.error?.message || res.status}).`, res.status, res.status >= 500 || res.status === 0);
      }
      nj.step = 'fb-reel-finish';
      return;
    }
    case 'fb-reel-finish': {
      await graph('POST', `${page.id}/video_reels`, { upload_phase: 'finish', video_id: nj.data.videoId, video_state: 'PUBLISHED', description: cap }, page.token);
      return wait(nj, 5000, 'fb-reel-processing');
    }
    case 'fb-reel-processing': {
      const r = await graph('GET', nj.data.videoId, { fields: 'status,permalink_url' }, page.token);
      const s = r?.status ?? {};
      const err = s.processing_phase?.error?.message || s.publishing_phase?.error?.message || s.uploading_phase?.errors?.[0]?.message;
      if (s.video_status === 'error' || s.video_status === 'upload_failed' || err) throw new ApiError(`Facebook a refusé la vidéo : ${err || s.video_status}.`, 0, false, 'fb_video');
      if (s.video_status === 'expired') { nj.step = 'fb-reel-start'; return; }
      if (s.publishing_phase?.status === 'complete' || s.publishing_phase?.publish_status === 'published') {
        const link = r.permalink_url ? (String(r.permalink_url).startsWith('http') ? r.permalink_url : `https://www.facebook.com${r.permalink_url}`) : `https://www.facebook.com/reel/${nj.data.videoId}`;
        return finish(nj, link);
      }
      return wait(nj, 8000);
    }
  }
}

/* ----- Instagram (publication ou reel) ----- */

async function igContainerStatus(id: string, token: string) {
  const r = await graph('GET', id, { fields: 'status_code,status' }, token);
  return { code: String(r.status_code || ''), status: String(r.status || '') };
}

async function igPublishSteps(job: Job, nj: NetJob, page: { token: string; ig?: { id: string } }, video: boolean) {
  const ig = page.ig!.id;
  switch (nj.step) {
    case 'ig-check': {
      const s = await igContainerStatus(nj.data.container, page.token);
      if (s.code === 'FINISHED') { nj.step = 'ig-publish'; return true; }
      if (s.code === 'ERROR') throw new ApiError(`Instagram a refusé le média : ${s.status || 'format non accepté'}.`, 0, false, 'ig_media');
      if (s.code === 'EXPIRED') { nj.step = 'start'; nj.data = {}; return true; }
      wait(nj, video ? 10000 : 3000);
      return true;
    }
    case 'ig-publish': {
      const r = await graph('POST', `${ig}/media_publish`, { creation_id: nj.data.container }, page.token);
      nj.data.media = String(r.id);
      nj.step = 'ig-link';
      return true;
    }
    case 'ig-link': {
      const r = await graph('GET', nj.data.media, { fields: 'permalink' }, page.token).catch(() => null);
      finish(nj, r?.permalink || undefined);
      return true;
    }
  }
  return false;
}

async function instagramStep(job: Job, nj: NetJob, ctx: Ctx) {
  const page = await metaPage();
  if (!page.ig) throw new ApiError('Aucun compte Instagram professionnel n’est relié à la page Facebook connectée.', 0, false, 'no_instagram');
  const ig = page.ig.id;
  const { input } = job;
  const cap = input.captions.instagram;
  if (await igPublishSteps(job, nj, page, !!input.video)) return;
  switch (nj.step) {
    case 'start': {
      if (input.video) { nj.step = 'ig-reel-create'; return; }
      if (input.feed.length === 1) {
        const r = await graph('POST', `${ig}/media`, { image_url: mediaLink(job, input.feed[0]), caption: cap }, page.token);
        nj.data.container = String(r.id);
        return wait(nj, 1500, 'ig-check');
      }
      nj.data.children = [];
      nj.step = 'ig-children';
      return;
    }
    case 'ig-children': {
      const children: string[] = nj.data.children;
      if (children.length < input.feed.length) {
        const r = await graph('POST', `${ig}/media`, { image_url: mediaLink(job, input.feed[children.length]), is_carousel_item: 'true' }, page.token);
        children.push(String(r.id));
        return;
      }
      const r = await graph('POST', `${ig}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption: cap }, page.token);
      nj.data.container = String(r.id);
      return wait(nj, 2000, 'ig-check');
    }
    case 'ig-reel-create': {
      const v = input.video!;
      const r = await graph('POST', `${ig}/media`, {
        media_type: 'REELS', upload_type: 'resumable', caption: cap, share_to_feed: 'true',
        cover_url: v.poster ? mediaLink(job, v.poster) : undefined,
      }, page.token);
      nj.data = { container: String(r.id), uri: r.uri || `${hosts().rupload}/ig-api-upload/${GRAPH_VERSION}/${r.id}` };
      nj.step = 'ig-reel-upload';
      return;
    }
    case 'ig-reel-upload': {
      if (!canUpload(ctx)) return wait(nj, ctx.uploads ? 0 : 15000); // envoi au début d'un appel suivant
      const v = input.video!;
      let offset = 0;
      if (nj.data.attempted) {
        // Envoi interrompu : reprise à l'octet où Instagram s'est arrêté.
        const s = await graph('GET', nj.data.container, { fields: 'video_status' }, page.token).catch(() => null);
        offset = Number(s?.video_status?.uploading_phase?.bytes_transferred ?? 0) || 0;
        if (offset >= v.size) return wait(nj, 5000, 'ig-check');
      }
      nj.data.attempted = true;
      await jobs().setJSON(job.postId, job); // trace de la tentative, même si l'appel est coupé
      const res = await pushBytes(nj.data.uri, {
        method: 'POST', mediaId: v.id, from: offset, to: v.size, timeoutMs: uploadTimeout(ctx),
        headers: { authorization: `OAuth ${page.token}`, offset: String(offset), file_size: String(v.size), 'content-type': 'application/octet-stream' },
      });
      const body = safeJson(res.body);
      if (res.status >= 300 || body?.success === false || body?.debug_info) {
        throw new ApiError(`Envoi de la vidéo refusé par Instagram (${body?.debug_info?.message || res.status}).`, res.status, res.status >= 500 || res.status === 0 || !!body?.debug_info?.retriable);
      }
      return wait(nj, 10000, 'ig-check');
    }
  }
}

/* ----- Story Instagram (photos) ----- */

async function storyStep(job: Job, nj: NetJob) {
  const page = await metaPage();
  if (!page.ig) throw new ApiError('Aucun compte Instagram professionnel n’est relié à la page Facebook connectée.', 0, false, 'no_instagram');
  const ig = page.ig.id;
  const list = job.input.story;
  nj.data.i ??= 0;
  switch (nj.step) {
    case 'start':
    case 'story-create': {
      if (nj.data.i >= list.length) return finish(nj, page.ig.username ? `https://www.instagram.com/stories/${page.ig.username}/` : undefined);
      const r = await graph('POST', `${ig}/media`, { image_url: mediaLink(job, list[nj.data.i]), media_type: 'STORIES' }, page.token);
      nj.data.container = String(r.id);
      return wait(nj, 1500, 'story-check');
    }
    case 'story-check': {
      const s = await igContainerStatus(nj.data.container, page.token);
      if (s.code === 'FINISHED') { nj.step = 'story-publish'; return; }
      if (s.code === 'ERROR') throw new ApiError(`Instagram a refusé la story : ${s.status || 'format non accepté'}.`, 0, false, 'ig_media');
      if (s.code === 'EXPIRED') { nj.step = 'story-create'; return; }
      return wait(nj, 3000);
    }
    case 'story-publish': {
      await graph('POST', `${ig}/media_publish`, { creation_id: nj.data.container }, page.token);
      nj.data.i++;
      nj.step = 'story-create';
      return;
    }
  }
}

/* ----- TikTok (brouillon dans la boîte de réception de l'application) ----- */

/** Morceaux TikTok : de 5 à 64 Mo, le dernier absorbe le reste (128 Mo au plus). */
export function tiktokChunks(size: number) {
  if (size <= 20 * 1024 * 1024) return { chunkSize: size, count: 1 };
  const chunkSize = 10 * 1024 * 1024;
  return { chunkSize, count: Math.floor(size / chunkSize) };
}

async function tiktokStep(job: Job, nj: NetJob, ctx: Ctx) {
  const { input } = job;
  switch (nj.step) {
    case 'start': {
      if (input.video) { nj.step = 'tt-video-init'; return; }
      nj.step = 'tt-photo-init';
      return;
    }
    case 'tt-video-init': {
      const token = await tiktokAccess();
      const v = input.video!;
      const { chunkSize, count } = tiktokChunks(v.size);
      const r = await tiktok<{ publish_id: string; upload_url: string }>('/v2/post/publish/inbox/video/init/', {
        source_info: { source: 'FILE_UPLOAD', video_size: v.size, chunk_size: chunkSize, total_chunk_count: count },
      }, token);
      nj.data = { publishId: r.publish_id, uploadUrl: r.upload_url, chunkSize, count, part: 0 };
      nj.step = 'tt-video-upload';
      return;
    }
    case 'tt-video-upload': {
      if (!canUpload(ctx)) return wait(nj, ctx.uploads ? 0 : 15000); // envoi au début d'un appel suivant
      const v = input.video!;
      const { chunkSize, count, part } = nj.data;
      const from = part * chunkSize;
      const to = part === count - 1 ? v.size : (part + 1) * chunkSize;
      const res = await pushBytes(nj.data.uploadUrl, {
        method: 'PUT', mediaId: v.id, from, to, timeoutMs: uploadTimeout(ctx),
        headers: { 'content-type': v.mime === 'video/quicktime' || v.mime === 'video/webm' ? v.mime : 'video/mp4', 'content-range': `bytes ${from}-${to - 1}/${v.size}` },
      });
      if (res.status === 206) { nj.data.part = part + 1; return; }
      if (res.status === 201 || (res.status >= 200 && res.status < 300)) return wait(nj, 3000, 'tt-processing');
      if (res.status === 403 || res.status === 404 || res.status === 416) {
        // Adresse d'envoi expirée ou progression perdue : on recommence l'envoi.
        nj.data.restarts = (nj.data.restarts ?? 0) + 1;
        if (nj.data.restarts > 2) throw new ApiError(`TikTok a refusé l’envoi de la vidéo (${res.status}).`, res.status, false);
        nj.step = 'tt-video-init';
        return;
      }
      throw new ApiError(`Envoi de la vidéo à TikTok interrompu (${res.status}).`, res.status, res.status >= 500 || res.status === 0);
    }
    case 'tt-photo-init': {
      const token = await tiktokAccess();
      const r = await tiktok<{ publish_id: string }>('/v2/post/publish/content/init/', {
        post_info: { title: input.title.slice(0, 90), description: input.captions.tiktok.slice(0, 4000) },
        source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: input.tiktok.map((id) => mediaLink(job, id)) },
        post_mode: 'MEDIA_UPLOAD',
        media_type: 'PHOTO',
      }, token);
      nj.data = { publishId: r.publish_id };
      return wait(nj, 4000, 'tt-processing');
    }
    case 'tt-processing': {
      const token = await tiktokAccess();
      const r = await tiktok<{ status: string; fail_reason?: string }>('/v2/post/publish/status/fetch/', { publish_id: nj.data.publishId }, token);
      if (r.status === 'SEND_TO_USER_INBOX') return finish(nj, undefined, 'draft');
      if (r.status === 'PUBLISH_COMPLETE') return finish(nj);
      if (r.status === 'FAILED') throw new ApiError(`TikTok a refusé la publication (${r.fail_reason || 'raison inconnue'}).`, 0, false, 'tt_failed');
      return wait(nj, 5000);
    }
  }
}

const safeJson = (s: string) => { try { return JSON.parse(s); } catch { return null; } };

/* ---------- Résumé pour l'espace publication ---------- */

export function summary(job: Job | null) {
  if (!job) return null;
  const nets: Record<string, { state: State; step: string; url?: string; error?: string; errorCode?: string; next?: number; at: string }> = {};
  let next: number | null = null;
  for (const k of NET_KEYS) {
    const n = job.nets[k];
    if (!n) continue;
    nets[k] = { state: n.state, step: n.step, url: n.url, error: n.error, errorCode: n.errorCode, at: n.at };
    if (n.state === 'run') next = 0;
    else if (n.state === 'wait') next = Math.min(next ?? Infinity, Math.max(0, (n.next ?? 0) - now()));
  }
  return { postId: job.postId, active: isActive(job), next, nets, updatedAt: job.updatedAt };
}

export async function allJobs(): Promise<Job[]> {
  const store = jobs();
  const { blobs } = await store.list();
  const keys = blobs.map((b) => b.key).filter((k) => !k.startsWith('lock/'));
  return (await Promise.all(keys.map((k) => store.get(k, { type: 'json' }) as Promise<Job | null>))).filter((j): j is Job => !!j);
}
