// Code commun aux fonctions Netlify de l'espace publication.
// Stockage : Netlify Blobs (deux magasins, « tmtc-posts » et « tmtc-media »).
import { getStore } from '@netlify/blobs';
import { purgeCache } from '@netlify/cache';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

/** Taille d'un morceau de fichier : reste sous la limite de 4,5 Mo des fonctions. */
export const CHUNK = 3 * 1024 * 1024;
export const MAX_IMAGE = 15 * 1024 * 1024;
export const MAX_VIDEO = 300 * 1024 * 1024;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
export const NETWORKS = ['tiktok', 'instagram', 'facebook', 'whatsapp'] as const;
export const KINDS = ['nouveaute', 'promo', 'video', 'annonce'] as const;

export type Kind = (typeof KINDS)[number];
export interface Media {
  id: string;
  type: 'image' | 'video';
  mime: string;
  size: number;
  w?: number;
  h?: number;
  dur?: number;
  /** Image d'aperçu d'une vidéo (identifiant d'un autre média). */
  poster?: string;
}
/** Produit lié : nom, prix et photos (miniature t, grande photo i) relevés au moment de la publication. */
export interface ProductRef { s: string; n: string; fp?: string; t?: string; i?: string }
export interface Post {
  id: string;
  kind: Kind;
  title: string;
  text: string;
  media: Media[];
  link?: string;
  products: ProductRef[];
  badge?: string;
  until?: string;
  home: boolean;
  banner: boolean;
  hidden: boolean;
  shared: Partial<Record<(typeof NETWORKS)[number], string>>;
  createdAt: string;
  updatedAt: string;
}
export interface MediaMeta { mime: string; size: number; parts: number; complete: boolean; createdAt: string }

export const posts = () => getStore({ name: 'tmtc-posts', consistency: 'strong' });
export const media = () => getStore({ name: 'tmtc-media', consistency: 'strong' });

export const newId = () => randomUUID().replace(/-/g, '').slice(0, 20);
export const isId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{8,32}$/.test(v);

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
export const fail = (status: number, error: string) => json({ error }, status);

/* ---------- Connexion ---------- */

const TOKEN_TTL = 30 * 24 * 3600 * 1000;
const adminPassword = () => (Netlify.env.get('ADMIN_PASSWORD') || '').trim();
export const passwordConfigured = () => adminPassword().length >= 8;
// La clé de signature dépend du mot de passe : en changer déconnecte tous les appareils.
const signingKey = () => createHash('sha256').update(`tmtc-admin:${adminPassword()}`).digest();
const sign = (data: string) => createHmac('sha256', signingKey()).update(data).digest('base64url');
const sha = (s: string) => createHash('sha256').update(s).digest();

export function checkPassword(input: unknown) {
  if (!passwordConfigured() || typeof input !== 'string') return false;
  return timingSafeEqual(sha(input.trim()), sha(adminPassword()));
}

export function issueToken() {
  const data = `v1.${Date.now() + TOKEN_TTL}`;
  return `${data}.${sign(data)}`;
}

/** Petit message signé et daté (paramètre « state » des connexions Facebook et TikTok). */
export function sealState(payload: Record<string, unknown>, ttlMs = 15 * 60 * 1000) {
  const data = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + ttlMs })).toString('base64url');
  return `${data}.${sign(`state:${data}`)}`;
}
export function openState(value: string | null): Record<string, any> | null {
  if (!passwordConfigured() || !value) return null;
  const [data, sig] = value.split('.');
  if (!data || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(`state:${data}`));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    return payload && payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

export function isAuthorized(req: Request) {
  if (!passwordConfigured()) return false;
  const header = req.headers.get('authorization') || '';
  const [v, exp, sig] = header.replace(/^Bearer\s+/i, '').split('.');
  if (v !== 'v1' || !exp || !sig || !(Number(exp) > Date.now())) return false;
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(`${v}.${exp}`));
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ---------- Publications ---------- */

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
const SOCIAL_LINK = /^https:\/\/([a-z0-9-]+\.)*(tiktok\.com|instagram\.com|facebook\.com|fb\.watch|youtube\.com|youtu\.be)\//i;

/** Valide une publication envoyée par l'espace publication. Les médias doivent avoir été envoyés en entier. */
export async function cleanPost(input: any, previous?: Post): Promise<Post | string> {
  const title = str(input?.title, 110);
  if (!title) return 'Le titre est obligatoire.';
  const kind = KINDS.includes(input?.kind) ? input.kind : 'annonce';

  const store = media();
  const list: Media[] = [];
  for (const m of Array.isArray(input?.media) ? input.media.slice(0, 10) : []) {
    if (!isId(m?.id)) continue;
    const meta = (await store.get(`${m.id}/meta`, { type: 'json' })) as MediaMeta | null;
    if (!meta?.complete) return 'Un fichier n’a pas fini d’être envoyé. Réessayez.';
    const type = meta.mime.startsWith('video/') ? 'video' : 'image';
    const item: Media = { id: m.id, type, mime: meta.mime, size: meta.size };
    const num = (v: unknown, max: number) => (typeof v === 'number' && v > 0 && v <= max ? Math.round(v * 100) / 100 : undefined);
    item.w = num(m.w, 10000);
    item.h = num(m.h, 10000);
    if (type === 'video') {
      item.dur = num(m.dur, 7200);
      if (isId(m.poster)) {
        const p = (await store.get(`${m.poster}/meta`, { type: 'json' })) as MediaMeta | null;
        if (p?.complete && p.mime.startsWith('image/')) item.poster = m.poster;
      }
    }
    list.push(item);
  }

  const products: ProductRef[] = [];
  for (const p of Array.isArray(input?.products) ? input.products.slice(0, 8) : []) {
    const s = str(p?.s, 140);
    if (!/^[a-z0-9-]+$/.test(s)) continue;
    const photo = (v: unknown) => { const u = str(v, 400); return /^\/media\/[\w./-]+$/.test(u) ? u : undefined; };
    products.push({ s, n: str(p?.n, 160) || s, fp: str(p?.fp, 40) || undefined, t: photo(p?.t), i: photo(p?.i) });
  }

  const link = str(input?.link, 500);
  const until = str(input?.until, 10);
  const shared: Post['shared'] = {};
  const sharedIn = input?.shared ?? previous?.shared ?? {};
  for (const n of NETWORKS) {
    const d = sharedIn[n];
    if (typeof d === 'string' && !Number.isNaN(Date.parse(d))) shared[n] = new Date(d).toISOString();
  }
  const now = new Date().toISOString();
  return {
    id: previous?.id ?? newId(),
    kind,
    title,
    text: str(input?.text, 2200),
    media: list,
    link: SOCIAL_LINK.test(link) ? link : undefined,
    products,
    badge: str(input?.badge, 28) || undefined,
    until: /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : undefined,
    home: input?.home !== false,
    banner: input?.banner === true,
    hidden: input?.hidden === true,
    shared,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };
}

export async function allPosts(): Promise<Post[]> {
  const store = posts();
  const { blobs } = await store.list();
  const items = await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' }) as Promise<Post | null>));
  return items.filter((p): p is Post => !!p).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Le Sénégal est à l'heure GMT toute l'année : une date de fin vaut jusqu'à 23 h 59 UTC. */
export const isLive = (p: Post, now = new Date()) => !p.hidden && (!p.until || p.until >= now.toISOString().slice(0, 10));

/** Ce que voient les visiteurs : sans le suivi interne des partages. */
export function publicPost(p: Post) {
  const { shared, hidden, updatedAt, ...rest } = p;
  return rest;
}

export async function deleteMedia(ids: string[]) {
  const store = media();
  for (const id of ids) {
    const { blobs } = await store.list({ prefix: `${id}/` });
    await Promise.all(blobs.map((b) => store.delete(b.key)));
  }
  if (ids.length) await purge(ids.map((id) => `m-${id}`));
}

/** Vide le cache CDN du flux public (et des médias supprimés). Sans effet en local. */
export async function purge(tags: string[]) {
  try {
    await purgeCache({ tags });
  } catch (err) {
    console.warn('purgeCache:', (err as Error).message);
  }
}
