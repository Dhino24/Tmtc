// Comptes connectés (Facebook + Instagram via Meta, TikTok) et appels aux API officielles.
// Les jetons d'accès restent sur le serveur (Netlify Blobs, magasin « tmtc-social ») ;
// l'espace publication ne reçoit qu'un résumé sans jeton.
import { getStore } from '@netlify/blobs';
import http from 'node:http';
import https from 'node:https';
import { once } from 'node:events';
import { CHUNK, media, openState, sealState } from './core.mts';

export const GRAPH_VERSION = 'v27.0';
export const social = () => getStore({ name: 'tmtc-social', consistency: 'strong' });

const env = (k: string) => (Netlify.env.get(k) || '').trim();
export const metaKeys = () => ({ id: env('META_APP_ID'), secret: env('META_APP_SECRET') });
export const tiktokKeys = () => ({ key: env('TIKTOK_CLIENT_KEY'), secret: env('TIKTOK_CLIENT_SECRET') });
/** Photos vers TikTok : seulement quand l'adresse des photos a été vérifiée chez TikTok. */
export const tiktokPhotos = () => env('TIKTOK_PHOTOS') === '1';

/** Adresses des API. SOCIAL_MOCK_BASE (tests locaux uniquement) les remplace toutes par un faux serveur. */
export function hosts() {
  const m = env('SOCIAL_MOCK_BASE').replace(/\/$/, '');
  return {
    graph: m ? `${m}/graph` : 'https://graph.facebook.com',
    rupload: m ? `${m}/rupload` : 'https://rupload.facebook.com',
    fbDialog: m ? `${m}/fb/dialog` : `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`,
    tiktok: m ? `${m}/tiktok` : 'https://open.tiktokapis.com',
    tiktokAuth: m ? `${m}/tiktok-auth` : 'https://www.tiktok.com/v2/auth/authorize/',
  };
}

const META_SCOPES = [
  'pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'business_management',
  'instagram_basic', 'instagram_content_publish',
];
const TIKTOK_SCOPES = ['user.info.basic', 'video.upload'];

/* ---------- Erreurs ---------- */

export class ApiError extends Error {
  constructor(message: string, public status = 0, public retry = false, public code?: string | number, public auth = false) {
    super(message);
  }
}

function metaError(status: number, e: any): ApiError {
  const code = Number(e?.code);
  const transient = !!e?.is_transient || [1, 2, 4, 17, 32, 341, 613, 9007].includes(code) || status >= 500 || status === 0
    || [2207027, 2207008, 2207001].includes(Number(e?.error_subcode));
  const auth = code === 190 || code === 102;
  let msg = String(e?.error_user_msg || e?.message || `Erreur Facebook (${status}).`);
  if (auth) msg = 'La connexion à Facebook a expiré : reconnectez Facebook et Instagram dans « Réseaux connectés ».';
  else if (code === 10 || (code >= 200 && code < 300)) msg = `Autorisation refusée par Facebook (${msg}). Reconnectez Facebook et Instagram en acceptant toutes les autorisations.`;
  else if (code === 368) msg = `Facebook bloque temporairement la publication : ${msg}`;
  return new ApiError(msg, status, transient && !auth, code, auth);
}

const TIKTOK_MSG: Record<string, string> = {
  access_token_invalid: 'La connexion à TikTok a expiré : reconnectez TikTok dans « Réseaux connectés ».',
  scope_not_authorized: 'TikTok n’a pas donné l’autorisation d’envoyer des vidéos : reconnectez TikTok et acceptez toutes les autorisations.',
  spam_risk_too_many_pending_share: 'TikTok limite à 5 brouillons en attente par 24 h : publiez ou supprimez vos brouillons dans l’application TikTok, puis réessayez.',
  spam_risk_user_banned_from_posting: 'TikTok interdit actuellement la publication sur ce compte.',
  url_ownership_unverified: 'TikTok n’a pas encore vérifié l’adresse des photos du site (voir le guide de configuration).',
  app_version_check_failed: 'Mettez à jour l’application TikTok sur le téléphone (version 31.8 ou plus), puis réessayez.',
  rate_limit_exceeded: 'TikTok demande de patienter un peu.',
};
function tiktokError(status: number, e: any): ApiError {
  const code = String(e?.code || e?.error || 'unknown');
  const auth = code === 'access_token_invalid' || code === 'scope_not_authorized' || code === 'invalid_grant';
  const retry = code === 'rate_limit_exceeded' || status >= 500 || status === 0;
  const msg = TIKTOK_MSG[code] || String(e?.message || e?.error_description || `Erreur TikTok (${code}).`);
  return new ApiError(msg, status, retry, code, auth);
}

async function call(url: string, init: RequestInit) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(25000) });
  } catch (err) {
    throw new ApiError(`Réseau injoignable (${(err as Error).message}).`, 0, true);
  }
}

/* ---------- API Graph (Facebook, Instagram) ---------- */

export async function graph<T = any>(method: 'GET' | 'POST' | 'DELETE', path: string, params: Record<string, unknown> = {}, token?: string): Promise<T> {
  const url = new URL(`${hosts().graph}/${GRAPH_VERSION}/${path.replace(/^\//, '')}`);
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    (method === 'POST' ? form : url.searchParams).set(k, typeof v === 'string' ? v : JSON.stringify(v));
  }
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (method === 'POST') headers['content-type'] = 'application/x-www-form-urlencoded';
  const res = await call(url.toString(), { method, headers, body: method === 'POST' ? form : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) throw metaError(res.status, data?.error);
  return data as T;
}

/**
 * Demande à Meta si l'ID et la clé secrète enregistrés vont ensemble (jeton d'application).
 * Une clé d'un autre produit (Threads, Instagram) est refusée ici, avant la connexion du compte.
 * En cas de refus, renvoie de quoi trouver la valeur fautive sans jamais la montrer :
 * le format de chaque clé et l'erreur de Meta (clé masquée). Si Meta ne répond pas, on laisse essayer.
 */
export async function checkMetaKeys(): Promise<{ ok: boolean; name?: string; idFormat?: boolean; secretFormat?: boolean; meta?: { code?: number; subcode?: number; message?: string } }> {
  const { id, secret } = metaKeys();
  const format = { idFormat: /^\d{8,20}$/.test(id), secretFormat: /^[0-9a-f]{32}$/i.test(secret) };
  if (!id || !secret) return { ok: false, ...format };
  const url = new URL(`${hosts().graph}/${GRAPH_VERSION}/${encodeURIComponent(id)}`);
  url.searchParams.set('fields', 'id,name');
  url.searchParams.set('access_token', `${id}|${secret}`);
  let res: Response;
  try { res = await call(url.toString(), { method: 'GET' }); } catch { return { ok: true }; }
  const data = await res.json().catch(() => ({}));
  if (res.ok && String(data?.id) === id) return { ok: true, name: data.name };
  if (res.status >= 500 || data?.error?.is_transient) return { ok: true };
  const e = data?.error || {};
  return { ok: false, ...format, meta: { code: e.code, subcode: e.error_subcode, message: String(e.message || '').split(secret).join('•••') } };
}

/* ---------- API TikTok ---------- */

export async function tiktok<T = any>(path: string, body: unknown, token: string): Promise<T> {
  const res = await call(`${hosts().tiktok}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data?.error?.code && data.error.code !== 'ok')) throw tiktokError(res.status, data?.error);
  return data?.data as T;
}

async function tiktokToken(params: Record<string, string>) {
  const { key, secret } = tiktokKeys();
  const res = await call(`${hosts().tiktok}/v2/oauth/token/`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'cache-control': 'no-cache' },
    body: new URLSearchParams({ client_key: key, client_secret: secret, ...params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error || !data?.access_token) throw tiktokError(res.status, data);
  return data as { access_token: string; expires_in: number; refresh_token: string; refresh_expires_in: number; open_id: string; scope: string };
}

/**
 * Demande à TikTok si la Client key et le Client secret vont ensemble (jeton client).
 * Seul « invalid_client » prouve des clés fausses : une app sans accès aux API de recherche
 * reçoit « unauthorized_client » avec des clés justes. Si TikTok ne répond pas, on laisse essayer.
 */
export async function checkTiktokKeys(): Promise<{ ok: boolean; tiktok?: string }> {
  const { key, secret } = tiktokKeys();
  if (!key || !secret) return { ok: false };
  let res: Response;
  try {
    res = await call(`${hosts().tiktok}/v2/oauth/token/`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'cache-control': 'no-cache' },
      body: new URLSearchParams({ client_key: key, client_secret: secret, grant_type: 'client_credentials' }),
    });
  } catch { return { ok: true }; }
  const data = await res.json().catch(() => ({}));
  if (data?.error === 'invalid_client') return { ok: false, tiktok: String(data.error_description || data.error).split(secret).join('•••') };
  return { ok: true };
}

/* ---------- Comptes enregistrés ---------- */

export interface MetaPage { id: string; name: string; token: string; ig?: { id: string; username?: string } }
export interface MetaConn { pages: MetaPage[]; pageId: string; userExp?: number; at: string }
export interface TiktokConn { access: string; accessExp: number; refresh: string; refreshExp: number; openId: string; scope: string; name?: string; at: string }

export const metaConn = async () => (await social().get('meta', { type: 'json' })) as MetaConn | null;
export const tiktokConn = async () => (await social().get('tiktok', { type: 'json' })) as TiktokConn | null;

export async function metaPage() {
  const conn = await metaConn();
  const page = conn?.pages.find((p) => p.id === conn.pageId) ?? conn?.pages[0];
  if (!page) throw new ApiError('Facebook et Instagram ne sont pas connectés (« Réseaux connectés »).', 0, false, 'not_connected', true);
  return page;
}

/** Jeton TikTok valide : renouvelé automatiquement (il dure 2 h ; le jeton de renouvellement, 6 mois). */
export async function tiktokAccess() {
  const conn = await tiktokConn();
  if (!conn) throw new ApiError('TikTok n’est pas connecté (« Réseaux connectés »).', 0, false, 'not_connected', true);
  if (conn.accessExp - 5 * 60 * 1000 > Date.now()) return conn.access;
  if (conn.refreshExp < Date.now()) throw new ApiError(TIKTOK_MSG.access_token_invalid, 401, false, 'expired', true);
  const t = await tiktokToken({ grant_type: 'refresh_token', refresh_token: conn.refresh });
  const next: TiktokConn = {
    ...conn,
    access: t.access_token,
    accessExp: Date.now() + t.expires_in * 1000,
    refresh: t.refresh_token || conn.refresh,
    refreshExp: t.refresh_expires_in ? Date.now() + t.refresh_expires_in * 1000 : conn.refreshExp,
    scope: t.scope || conn.scope,
  };
  await social().setJSON('tiktok', next);
  return next.access;
}

/** Résumé sans jeton, pour l'espace publication. */
export async function socialStatus() {
  const [meta, tt] = await Promise.all([metaConn(), tiktokConn()]);
  const page = meta?.pages.find((p) => p.id === meta.pageId) ?? meta?.pages[0];
  return {
    meta: {
      configured: !!(metaKeys().id && metaKeys().secret),
      connected: !!page,
      page: page ? { id: page.id, name: page.name } : null,
      instagram: page?.ig ? { id: page.ig.id, username: page.ig.username ?? null } : null,
      pages: meta?.pages.map((p) => ({ id: p.id, name: p.name, instagram: p.ig?.username ?? (p.ig ? '' : null) })) ?? [],
      at: meta?.at ?? null,
    },
    tiktok: {
      configured: !!(tiktokKeys().key && tiktokKeys().secret),
      connected: !!tt,
      name: tt?.name ?? null,
      canUpload: !!tt?.scope.split(',').includes('video.upload'),
      photos: tiktokPhotos(),
      renewBefore: tt ? new Date(tt.refreshExp).toISOString() : null,
      at: tt?.at ?? null,
    },
  };
}

export async function selectMetaPage(pageId: string) {
  const conn = await metaConn();
  if (!conn?.pages.some((p) => p.id === pageId)) return false;
  await social().setJSON('meta', { ...conn, pageId });
  return true;
}

export async function disconnect(net: 'meta' | 'tiktok') {
  if (net === 'tiktok') {
    const conn = await tiktokConn();
    const { key, secret } = tiktokKeys();
    if (conn && key) {
      await call(`${hosts().tiktok}/v2/oauth/revoke/`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_key: key, client_secret: secret, token: conn.access }),
      }).catch(() => undefined);
    }
  }
  await social().delete(net);
}

/* ---------- Connexion (OAuth) ---------- */

const callbackUrl = (origin: string, net: 'meta' | 'tiktok') => `${origin}/api/social/${net}/callback`;

export function authUrl(net: 'meta' | 'tiktok', origin: string) {
  const state = sealState({ net, origin });
  if (net === 'meta') {
    const u = new URL(hosts().fbDialog);
    u.search = new URLSearchParams({
      client_id: metaKeys().id,
      redirect_uri: callbackUrl(origin, 'meta'),
      state,
      response_type: 'code',
      scope: META_SCOPES.join(','),
    }).toString();
    return u.toString();
  }
  const u = new URL(hosts().tiktokAuth);
  u.search = new URLSearchParams({
    client_key: tiktokKeys().key,
    response_type: 'code',
    scope: TIKTOK_SCOPES.join(','),
    redirect_uri: callbackUrl(origin, 'tiktok'),
    state,
    disable_auto_auth: '1',
  }).toString();
  return u.toString();
}

/** Retour de Facebook ou TikTok après l'autorisation : enregistre les jetons, puis revient à l'espace publication. */
export async function handleCallback(req: Request, net: 'meta' | 'tiktok') {
  const url = new URL(req.url);
  const back = (params: Record<string, string>) =>
    new Response(null, { status: 303, headers: { location: `${url.origin}/admin/?${new URLSearchParams({ social: net, ...params })}`, 'cache-control': 'no-store' } });
  const state = openState(url.searchParams.get('state'));
  if (!state || state.net !== net || state.origin !== url.origin) return back({ error: 'Le lien de connexion a expiré. Recommencez depuis « Réseaux connectés ».' });
  if (url.searchParams.get('error') || !url.searchParams.get('code')) {
    const denied = /denied|cancel/i.test(url.searchParams.get('error') || url.searchParams.get('error_reason') || '');
    return back({ error: denied ? 'Connexion annulée.' : `Connexion refusée : ${url.searchParams.get('error_description') || url.searchParams.get('error') || 'raison inconnue'}.` });
  }
  const code = url.searchParams.get('code')!;
  try {
    if (net === 'meta') await connectMeta(code, callbackUrl(url.origin, 'meta'));
    else await connectTiktok(code, callbackUrl(url.origin, 'tiktok'));
    return back({ ok: '1' });
  } catch (err) {
    console.error(`social callback ${net}:`, (err as Error).message);
    return back({ error: (err as Error).message });
  }
}

async function connectMeta(code: string, redirectUri: string) {
  const { id, secret } = metaKeys();
  const short = await graph<{ access_token: string }>('GET', 'oauth/access_token', { client_id: id, client_secret: secret, redirect_uri: redirectUri, code });
  const long = await graph<{ access_token: string; expires_in?: number }>('GET', 'oauth/access_token', {
    grant_type: 'fb_exchange_token', client_id: id, client_secret: secret, fb_exchange_token: short.access_token,
  });
  // Jetons de page obtenus avec un jeton utilisateur longue durée : ils n'expirent pas.
  let rows: any[];
  try {
    rows = (await graph('GET', 'me/accounts', { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: 100 }, long.access_token)).data ?? [];
  } catch {
    rows = (await graph('GET', 'me/accounts', { fields: 'id,name,access_token,instagram_business_account', limit: 100 }, long.access_token)).data ?? [];
  }
  const pages: MetaPage[] = rows
    .filter((r) => r?.id && r?.access_token)
    .map((r) => ({
      id: String(r.id),
      name: String(r.name ?? 'Page'),
      token: String(r.access_token),
      ig: r.instagram_business_account?.id ? { id: String(r.instagram_business_account.id), username: r.instagram_business_account.username } : undefined,
    }));
  if (!pages.length) throw new ApiError(await noPagesReason(long.access_token));
  const previous = await metaConn();
  const keep = previous && pages.find((p) => p.id === previous.pageId);
  const pageId = keep?.id ?? (pages.find((p) => p.ig) ?? pages[0]).id;
  const conn: MetaConn = { pages, pageId, userExp: long.expires_in ? Date.now() + long.expires_in * 1000 : undefined, at: new Date().toISOString() };
  await social().setJSON('meta', conn);
}

/**
 * Aucune page reçue : dit quel compte s'est connecté et ce qui manque.
 * Sans pages_show_list accordée, le compte n'a pas de rôle sur l'application Meta (accès standard) ou a refusé l'autorisation ;
 * avec elle, il ne gère pas la page ou ne l'a pas cochée dans la fenêtre Facebook.
 */
async function noPagesReason(token: string) {
  let name = '';
  let granted: string[] = [];
  try { name = (await graph<{ name?: string }>('GET', 'me', { fields: 'name' }, token)).name || ''; } catch { /* nom facultatif */ }
  try {
    const perms = (await graph<{ data?: { permission: string; status: string }[] }>('GET', 'me/permissions', {}, token)).data ?? [];
    granted = perms.filter((p) => p.status === 'granted').map((p) => p.permission);
  } catch { /* liste facultative */ }
  console.error('meta: aucune page', { granted });
  const who = name ? `Le compte Facebook « ${name} »` : 'Ce compte Facebook';
  if (!granted.includes('pages_show_list')) {
    return `${who} n’a pas reçu l’accès aux pages. Il doit être Administrateur de l’application Meta (invitation acceptée sur developers.facebook.com), puis se reconnecter en acceptant toutes les autorisations.`;
  }
  return `${who} est bien connecté, mais aucune page n’a été autorisée. Connectez-vous avec le compte qui administre la page TMTC et, dans la fenêtre Facebook, cochez la page TMTC et son compte Instagram.`;
}

async function connectTiktok(code: string, redirectUri: string) {
  const t = await tiktokToken({ code, grant_type: 'authorization_code', redirect_uri: redirectUri });
  let name: string | undefined;
  try {
    const res = await call(`${hosts().tiktok}/v2/user/info/?fields=open_id,display_name`, { headers: { authorization: `Bearer ${t.access_token}` } });
    name = (await res.json())?.data?.user?.display_name || undefined;
  } catch { /* nom facultatif */ }
  const conn: TiktokConn = {
    access: t.access_token,
    accessExp: Date.now() + t.expires_in * 1000,
    refresh: t.refresh_token,
    refreshExp: Date.now() + t.refresh_expires_in * 1000,
    openId: t.open_id,
    scope: t.scope || '',
    name,
    at: new Date().toISOString(),
  };
  await social().setJSON('tiktok', conn);
}

/* ---------- Envoi d'un fichier stocké vers un réseau ---------- */

/**
 * Envoie les octets [from, to) d'un média stocké en une seule requête, sans le charger en entier en
 * mémoire : les morceaux de 3 Mo sont lus l'un après l'autre et transmis au fil de l'eau.
 */
export function pushBytes(target: string, opts: { method: 'POST' | 'PUT'; headers: Record<string, string>; mediaId: string; from: number; to: number; timeoutMs?: number }) {
  const u = new URL(target);
  const lib = u.protocol === 'https:' ? https : http;
  const store = media();
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const req = lib.request(u, { method: opts.method, headers: { ...opts.headers, 'content-length': String(opts.to - opts.from) } }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts).toString('utf8') }));
      res.on('error', reject);
    });
    req.setTimeout(opts.timeoutMs ?? 50000, () => req.destroy(new Error('délai dépassé')));
    req.on('error', (err) => reject(new ApiError(`Envoi interrompu (${err.message}).`, 0, true)));
    (async () => {
      let pos = opts.from;
      let next = store.get(`${opts.mediaId}/${Math.floor(pos / CHUNK)}`, { type: 'arrayBuffer' });
      while (pos < opts.to) {
        const n = Math.floor(pos / CHUNK);
        const buf = (await next) as ArrayBuffer | null;
        if (!buf) throw new Error('fichier introuvable dans le stockage');
        // Lecture du morceau suivant pendant l'envoi de celui-ci.
        if ((n + 1) * CHUNK < opts.to) next = store.get(`${opts.mediaId}/${n + 1}`, { type: 'arrayBuffer' });
        const start = pos - n * CHUNK;
        const end = Math.min(buf.byteLength, opts.to - n * CHUNK);
        if (!req.write(Buffer.from(buf, start, end - start))) await once(req, 'drain');
        pos = n * CHUNK + end;
      }
      req.end();
    })().catch((err) => req.destroy(err));
  });
}
