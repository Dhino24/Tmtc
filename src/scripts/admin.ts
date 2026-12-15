// Espace publication (/admin/) : publier sur le site nouveautés, promotions, vidéos et annonces,
// puis les partager sur TikTok, Instagram, Facebook et WhatsApp depuis le téléphone.
import { KINDS, coverOf, dateFr, fold, mediaUrl, type Kind, type Media, type Post, type ProductRef } from '../lib/posts';
import { NETS, caption, download, fetchMedia, fileName, framedFile, loadImage, type Fmt, type Net } from './social-kit';

/* ---------- Outils ---------- */
const $ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => root.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => [...root.querySelectorAll(s)] as T[];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const icon = (name: string, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);
const mo = (n: number) => `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace('.', ',')} Mo`;

const toast = $('[data-toast]');
let toastTimer = 0;
function say(msg: string, tone: 'ok' | 'err' | '' = '') {
  toast.textContent = msg;
  toast.dataset.tone = tone;
  toast.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-on'), tone === 'err' ? 7000 : 4500);
}

/* ---------- Session et API ---------- */
const TOKEN_KEY = 'tmtc-admin-token';
let token = localStorage.getItem(TOKEN_KEY) || '';

class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new HttpError(0, 'Connexion impossible : vérifiez le réseau et réessayez.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.endsWith('/login')) {
    logout('Session expirée : reconnectez-vous.');
    throw new HttpError(401, 'Session expirée.');
  }
  if (!res.ok) throw new HttpError(res.status, data.error || `Erreur ${res.status}`, data.code);
  return data as T;
}

/* ---------- Vues ---------- */
type View = 'login' | 'list' | 'edit' | 'share';
function show(view: View, push = view === 'edit' || view === 'share') {
  $$<HTMLElement>('[data-view]').forEach((v) => (v.hidden = v.dataset.view !== view));
  document.body.dataset.screen = view;
  $$<HTMLElement>('[data-when-auth]').forEach((el) => (el.hidden = view === 'login'));
  if (push) history.pushState({ view }, '');
  window.scrollTo({ top: 0 });
}
window.addEventListener('popstate', () => {
  if (!token) return show('login', false);
  if (document.body.dataset.screen === 'edit' && dirty && !confirm('Quitter sans publier ? Les changements seront perdus.')) {
    history.pushState({ view: 'edit' }, '');
    return;
  }
  void loadList();
});

function logout(msg = '') {
  token = '';
  localStorage.removeItem(TOKEN_KEY);
  show('login', false);
  const err = $('[data-login-error]');
  err.textContent = msg;
  err.hidden = !msg;
}

$('[data-login]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget as HTMLFormElement;
  const btn = $<HTMLButtonElement>('button', form);
  const err = $('[data-login-error]');
  btn.disabled = true;
  err.hidden = true;
  try {
    const { token: t } = await api<{ token: string }>('POST', '/api/admin/login', { password: (form.elements.namedItem('password') as HTMLInputElement).value });
    token = t;
    localStorage.setItem(TOKEN_KEY, t);
    form.reset();
    await loadList();
  } catch (ex) {
    err.textContent = (ex as Error).message;
    err.hidden = false;
  } finally {
    btn.disabled = false;
  }
});
$('[data-logout]').addEventListener('click', () => logout());

/* ---------- Liste des publications ---------- */
let posts: Post[] = [];
const listEl = $('[data-posts]');

function statusOf(p: Post): [string, string] {
  if (p.hidden) return ['Masquée', 'off'];
  if (p.until && p.until < today()) return ['Terminée', 'off'];
  return ['En ligne', 'on'];
}

async function loadList() {
  show('list', false);
  listEl.innerHTML = '<li class="post post--loading">Chargement…</li>';
  try {
    posts = (await api<{ posts: Post[] }>('GET', '/api/admin/posts')).posts;
    renderList();
  } catch (ex) {
    if ((ex as HttpError).status !== 401) listEl.innerHTML = `<li class="post post--loading">${esc((ex as Error).message)}</li>`;
  }
}

function renderList() {
  $('[data-empty]').hidden = posts.length > 0;
  listEl.innerHTML = posts.map((p) => {
    const [label, tone] = statusOf(p);
    const cover = coverOf(p);
    const photos = p.media.filter((m) => m.type === 'image').length;
    const videos = p.media.filter((m) => m.type === 'video').length;
    const done = NETS.filter((n) => p.shared?.[n.key]).map((n) => `<span class="post__net" title="Publié sur ${n.label}">${icon(n.key === 'whatsapp' ? 'whatsapp' : n.key, 14)}</span>`).join('');
    const bits = [
      dateFr(p.createdAt, { month: 'short' }),
      photos ? `${photos} photo${photos > 1 ? 's' : ''}` : '',
      videos ? `${videos} vidéo${videos > 1 ? 's' : ''}` : '',
      p.until ? `jusqu’au ${dateFr(p.until, { month: 'short' })}` : '',
      p.banner ? 'bandeau' : '',
    ].filter(Boolean).join(' · ');
    return `<li class="post" data-id="${p.id}">
      <div class="post__thumb">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" />` : icon('sparkle', 26)}${videos ? `<span class="post__play">${icon('play', 16)}</span>` : ''}</div>
      <div class="post__body">
        <p class="post__top"><span class="post__kind">${KINDS[p.kind].label}</span><span class="pill pill--${tone}">${label}</span></p>
        <h3 class="post__title">${esc(p.title)}</h3>
        <p class="post__meta">${esc(bits)}</p>
        ${done ? `<p class="post__nets">Partagée : ${done}</p>` : ''}
      </div>
      <div class="post__actions">
        <button type="button" class="btn btn--gold btn--sm" data-act="share">${icon('share', 16)} Partager</button>
        <button type="button" class="btn btn--ghost btn--sm" data-act="edit">Modifier</button>
        <button type="button" class="linkbtn" data-act="toggle">${p.hidden ? 'Remettre en ligne' : 'Masquer du site'}</button>
        <button type="button" class="linkbtn linkbtn--danger" data-act="delete">Supprimer</button>
      </div>
    </li>`;
  }).join('');
}

listEl.addEventListener('click', async (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
  if (!btn) return;
  const post = posts.find((p) => p.id === btn.closest<HTMLElement>('[data-id]')!.dataset.id);
  if (!post) return;
  const act = btn.dataset.act;
  if (act === 'share') return openShare(post);
  if (act === 'edit') return openEditor(post);
  btn.disabled = true;
  try {
    if (act === 'toggle') {
      const { post: saved } = await api<{ post: Post }>('PUT', `/api/admin/posts/${post.id}`, { ...post, hidden: !post.hidden });
      posts = posts.map((p) => (p.id === saved.id ? saved : p));
      say(saved.hidden ? 'Publication masquée du site.' : 'Publication remise en ligne.', 'ok');
      renderList();
    } else if (act === 'delete') {
      if (!confirm(`Supprimer « ${post.title} » et ses fichiers ? Cette action est définitive.`)) return;
      await api('DELETE', `/api/admin/posts/${post.id}`);
      posts = posts.filter((p) => p.id !== post.id);
      say('Publication supprimée.', 'ok');
      renderList();
    }
  } catch (ex) {
    say((ex as Error).message, 'err');
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Formulaire ---------- */
type Item = {
  key: string;
  type: 'image' | 'video';
  media?: Media;          // déjà envoyé
  blob?: Blob;            // à envoyer (photo redimensionnée ou vidéo d'origine)
  mime?: string;
  poster?: Blob;
  w?: number;
  h?: number;
  dur?: number;
  preview: string;
  ready: Promise<void>;
  error?: string;
};

const form = $<HTMLFormElement>('[data-form]');
const thumbsEl = $('[data-thumbs]');
const filesInput = $<HTMLInputElement>('[data-files]');
let editing: Post | null = null;
let kind: Kind = 'nouveaute';
let items: Item[] = [];
let linked: ProductRef[] = [];
let dirty = false;
let busy = false;
/** Fichiers d'origine gardés en mémoire après l'envoi, pour partager sans les retélécharger. */
const localFiles = new Map<string, Blob>();
const field = <T extends HTMLInputElement | HTMLTextAreaElement>(name: string) => form.elements.namedItem(name) as T;

function setKind(k: Kind) {
  kind = k;
  $$('[data-kind]', form).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === k)));
  field('title').placeholder = `Ex. : ${KINDS[k].hint}`;
  $('[data-promo-box]').classList.toggle('is-highlight', k === 'promo');
  if (k === 'video') $<HTMLDetailsElement>('[data-link-box]').open = true;
}

function openEditor(post: Post | null = null) {
  editing = post;
  form.reset();
  items = [];
  linked = post ? post.products.map((p) => ({ ...p })) : [];
  setKind(post?.kind ?? 'nouveaute');
  $('[data-edit-title]').textContent = post ? 'Modifier la publication' : 'Nouvelle publication';
  $('[data-submit-label]').textContent = post ? 'Enregistrer' : 'Publier';
  if (post) {
    field('title').value = post.title;
    field('text').value = post.text;
    field('link').value = post.link ?? '';
    field('badge').value = post.badge ?? '';
    field('until').value = post.until ?? '';
    field<HTMLInputElement>('visible').checked = !post.hidden;
    field<HTMLInputElement>('home').checked = post.home;
    field<HTMLInputElement>('banner').checked = post.banner;
    $<HTMLDetailsElement>('[data-link-box]').open = !!post.link;
    items = post.media.map((m) => ({
      key: m.id, type: m.type, media: m, preview: m.type === 'image' ? mediaUrl(m.id) : m.poster ? mediaUrl(m.poster) : '',
      ready: Promise.resolve(), w: m.w, h: m.h, dur: m.dur,
    }));
  }
  $<HTMLInputElement>('[data-until-min]').min = today();
  renderThumbs();
  renderLinked();
  $('[data-progress]').hidden = true;
  $('[data-form-error]').hidden = true;
  dirty = false;
  show('edit');
}
$$('[data-new]').forEach((b) => b.addEventListener('click', () => openEditor()));

form.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const k = t.closest<HTMLElement>('[data-kind]');
  if (k) { setKind(k.dataset.kind as Kind); dirty = true; return; }
  const sug = t.closest<HTMLElement>('[data-badge-suggest]');
  if (sug) { field('badge').value = sug.textContent!.trim(); dirty = true; return; }
  const rm = t.closest<HTMLElement>('[data-remove]');
  if (rm) { items = items.filter((i) => i.key !== rm.dataset.remove); renderThumbs(); dirty = true; return; }
  const first = t.closest<HTMLElement>('[data-first]');
  if (first) {
    const i = items.findIndex((x) => x.key === first.dataset.first);
    if (i > 0) items.unshift(...items.splice(i, 1));
    renderThumbs();
    dirty = true;
    return;
  }
  const unlink = t.closest<HTMLElement>('[data-unlink]');
  if (unlink) { linked = linked.filter((p) => p.s !== unlink.dataset.unlink); renderLinked(); dirty = true; }
});
form.addEventListener('input', () => (dirty = true));
$$('[data-back]').forEach((b) => b.addEventListener('click', () => history.back()));

/* Photos et vidéos */
const IMG_MAX = 2048;
const isVideo = (f: File) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
const videoMime = (f: File) => (/\.mov$/i.test(f.name) || f.type === 'video/quicktime' ? 'video/quicktime' : /\.webm$/i.test(f.name) || f.type === 'video/webm' ? 'video/webm' : 'video/mp4');
const toBlob = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('Conversion impossible.'))), 'image/jpeg', q));

/** Photo redressée, réduite à 2048 px et convertie en JPEG : envoi rapide même en 3G. */
async function prepareImage(file: File) {
  let src: ImageBitmap | HTMLImageElement;
  try {
    src = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    src = await loadImage(URL.createObjectURL(file)).catch(() => { throw new Error('Format de photo non reconnu (utilisez JPEG ou PNG).'); });
  }
  const sw = 'naturalWidth' in src ? src.naturalWidth : src.width;
  const sh = 'naturalHeight' in src ? src.naturalHeight : src.height;
  const s = Math.min(1, IMG_MAX / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * s);
  c.height = Math.round(sh * s);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  let blob = await toBlob(c, 0.86);
  if (blob.size > 2.8 * 1048576) blob = await toBlob(c, 0.72);
  return { blob, w: c.width, h: c.height };
}

/** Durée, dimensions et image d'aperçu d'une vidéo (si le navigateur sait la lire). */
async function prepareVideo(file: File) {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  const url = URL.createObjectURL(file);
  v.src = url;
  const once = (ev: string, ms: number) => new Promise<boolean>((ok) => {
    const done = (r: boolean) => { clearTimeout(t); v.removeEventListener(ev, yes); v.removeEventListener('error', no); ok(r); };
    const yes = () => done(true);
    const no = () => done(false);
    const t = setTimeout(() => done(false), ms);
    v.addEventListener(ev, yes, { once: true });
    v.addEventListener('error', no, { once: true });
  });
  const info: { w?: number; h?: number; dur?: number; poster?: Blob } = {};
  if (await once('loadedmetadata', 10000)) {
    info.w = v.videoWidth || undefined;
    info.h = v.videoHeight || undefined;
    info.dur = Number.isFinite(v.duration) ? v.duration : undefined;
    v.currentTime = Math.min(1, (info.dur || 2) / 3);
    if ((await once('seeked', 8000)) && v.videoWidth) {
      const s = Math.min(1, 1080 / Math.max(v.videoWidth, v.videoHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * s);
      c.height = Math.round(v.videoHeight * s);
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
      info.poster = await toBlob(c, 0.84).catch(() => undefined);
    }
  }
  URL.revokeObjectURL(url);
  return info;
}

filesInput.addEventListener('change', () => {
  const files = [...(filesInput.files ?? [])];
  filesInput.value = '';
  for (const file of files) {
    if (items.length >= 10) { say('10 fichiers au plus par publication.', 'err'); break; }
    const type = isVideo(file) ? 'video' : file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(file.name) ? 'image' : null;
    if (!type) { say(`« ${file.name} » n’est ni une photo ni une vidéo.`, 'err'); continue; }
    if (type === 'video' && file.size > 300 * 1048576) { say('Vidéo trop lourde (300 Mo au plus). Raccourcissez-la ou exportez-la en 1080p.', 'err'); continue; }
    const item: Item = { key: `new-${Math.random().toString(36).slice(2)}`, type, preview: '', ready: Promise.resolve() };
    item.ready = (async () => {
      try {
        if (type === 'image') {
          const r = await prepareImage(file);
          Object.assign(item, { blob: r.blob, mime: 'image/jpeg', w: r.w, h: r.h, preview: URL.createObjectURL(r.blob) });
        } else {
          const r = await prepareVideo(file);
          Object.assign(item, { blob: file, mime: videoMime(file), w: r.w, h: r.h, dur: r.dur, poster: r.poster, preview: r.poster ? URL.createObjectURL(r.poster) : '' });
        }
      } catch (ex) {
        item.error = (ex as Error).message;
      }
      renderThumbs();
    })();
    items.push(item);
    dirty = true;
  }
  renderThumbs();
});

function renderThumbs() {
  thumbsEl.innerHTML = items.map((it, i) => {
    const size = it.media?.size ?? it.blob?.size ?? 0;
    const pending = !it.media && !it.blob && !it.error;
    return `<li class="thumb${it.error ? ' thumb--err' : ''}">
      ${it.preview ? `<img src="${esc(it.preview)}" alt="" />` : `<span class="thumb__ph">${icon(it.type === 'video' ? 'play' : 'sparkle', 26)}</span>`}
      ${it.type === 'video' ? `<span class="thumb__tag">${icon('play', 12)} ${it.dur ? `${Math.round(it.dur)} s` : 'Vidéo'}</span>` : ''}
      ${i === 0 && !it.error ? '<span class="thumb__cover">Couverture</span>' : ''}
      <span class="thumb__info">${pending ? 'Préparation…' : it.error ? esc(it.error) : size ? mo(size) : ''}</span>
      <button type="button" class="thumb__btn thumb__btn--rm" data-remove="${it.key}" aria-label="Retirer">${icon('close', 16)}</button>
      ${i > 0 ? `<button type="button" class="thumb__btn thumb__btn--first" data-first="${it.key}" aria-label="Mettre en couverture">${icon('star', 15)}</button>` : ''}
    </li>`;
  }).join('');
  $('[data-files-count]').textContent = items.length ? `${items.length}/10` : '';
}

/* Produits liés : recherche dans le catalogue du site */
type CatalogItem = { s: string; n: string; fp: string; imgs: string[]; t: string; m: string };
let catalog: Promise<CatalogItem[]> | null = null;
const UPLOADS = /^https:\/\/[^/]+\/wp-content\/uploads\//;
const searchInput = $<HTMLInputElement>('[data-product-search]');
const resultsEl = $('[data-product-results]');

searchInput.addEventListener('focus', () => { catalog ??= fetch('/data/studio.json').then((r) => r.json()); });
searchInput.addEventListener('input', async () => {
  const q = fold(searchInput.value.trim());
  if (q.length < 2) { resultsEl.innerHTML = ''; return; }
  catalog ??= fetch('/data/studio.json').then((r) => r.json());
  const words = q.split(/\s+/);
  const found = (await catalog).filter((p) => { const n = fold(p.n); return words.every((w) => n.includes(w)); }).slice(0, 8);
  resultsEl.innerHTML = found.length
    ? found.map((p) => `<li><button type="button" data-pick="${esc(p.s)}"><img src="${esc(p.t.replace(UPLOADS, '/media/'))}" alt="" loading="lazy" /><span><strong>${esc(p.n)}</strong><small>${esc([p.m, p.fp].filter(Boolean).join(' · '))}</small></span>${icon('plus', 16)}</button></li>`).join('')
    : '<li class="results__none">Aucun produit trouvé.</li>';
});
resultsEl.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pick]');
  if (!b) return;
  const p = (await catalog!).find((x) => x.s === b.dataset.pick);
  if (!p) return;
  if (!linked.some((x) => x.s === p.s)) {
    if (linked.length >= 8) return say('8 produits au plus.', 'err');
    linked.push({ s: p.s, n: p.n, fp: p.fp || undefined, t: p.t.replace(UPLOADS, '/media/'), i: p.imgs[0] });
  }
  searchInput.value = '';
  resultsEl.innerHTML = '';
  dirty = true;
  renderLinked();
});

function renderLinked() {
  $('[data-linked]').innerHTML = linked.map((p) => `<li class="linked">
    ${p.t ? `<img src="${esc(p.t)}" alt="" />` : ''}
    <span><strong>${esc(p.n)}</strong>${p.fp ? `<small>${esc(p.fp)}</small>` : ''}</span>
    <button type="button" data-unlink="${esc(p.s)}" aria-label="Retirer ${esc(p.n)}">${icon('close', 16)}</button>
  </li>`).join('');
}

/* Envoi des fichiers : morceaux de 3 Mo, reprise automatique, progression réelle */
let useBase64 = false;
const toBase64 = (b: Blob) => new Promise<string>((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] ?? '');
  r.onerror = () => ko(r.error);
  r.readAsDataURL(b);
});

function putChunk(url: string, part: Blob, onProgress: (loaded: number) => void): Promise<{ status: number; data: any }> {
  return new Promise(async (resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => onProgress(e.loaded * (useBase64 ? 0.75 : 1));
    xhr.onload = () => { let data = {}; try { data = JSON.parse(xhr.responseText); } catch { /* vide */ } resolve({ status: xhr.status, data }); };
    xhr.onerror = () => resolve({ status: 0, data: {} });
    xhr.ontimeout = () => resolve({ status: 0, data: {} });
    xhr.timeout = 120000;
    if (useBase64) {
      xhr.setRequestHeader('content-type', 'text/plain');
      xhr.setRequestHeader('x-chunk-encoding', 'base64');
      xhr.send(await toBase64(part));
    } else {
      xhr.setRequestHeader('content-type', 'application/octet-stream');
      xhr.send(part);
    }
  });
}

async function upload(blob: Blob, mime: string, onProgress: (sent: number) => void): Promise<string> {
  const { id, chunk, parts } = await api<{ id: string; chunk: number; parts: number }>('POST', '/api/admin/media', { mime, size: blob.size });
  for (let n = 0; n < parts; n++) {
    const part = blob.slice(n * chunk, Math.min(blob.size, (n + 1) * chunk));
    for (let attempt = 0; ; attempt++) {
      const { status, data } = await putChunk(`/api/admin/media/${id}/${n}`, part, (l) => onProgress(n * chunk + l));
      if (status === 200) break;
      if (status === 401) { logout('Session expirée : reconnectez-vous.'); throw new HttpError(401, 'Session expirée.'); }
      if (status === 400 && data.code === 'chunk-size' && !useBase64) { useBase64 = true; attempt--; continue; }
      if (status >= 400 && status < 500) throw new HttpError(status, data.error || `Envoi refusé (${status}).`);
      if (attempt >= 4) throw new HttpError(status, 'L’envoi a échoué plusieurs fois : vérifiez la connexion, puis appuyez de nouveau sur « Publier » (ce qui est déjà envoyé est conservé).');
      await sleep(1500 * 2 ** attempt);
    }
    onProgress(Math.min(blob.size, (n + 1) * chunk));
  }
  await api('POST', `/api/admin/media/${id}/done`);
  return id;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  const errEl = $('[data-form-error]');
  errEl.hidden = true;
  const title = field('title').value.trim();
  if (!title) {
    errEl.textContent = 'Donnez un titre à la publication.';
    errEl.hidden = false;
    field('title').focus();
    return;
  }
  busy = true;
  const submitBtn = $<HTMLButtonElement>('[data-submit]');
  submitBtn.disabled = true;
  const progress = $('[data-progress]');
  const bar = $<HTMLElement>('[data-progress-bar]');
  const label = $('[data-progress-label]');
  try {
    await Promise.all(items.map((i) => i.ready));
    const usable = items.filter((i) => !i.error);
    const todo = usable.filter((i) => !i.media);
    const total = todo.reduce((s, i) => s + (i.blob?.size ?? 0) + (i.poster?.size ?? 0), 0);
    let done = 0;
    if (todo.length) {
      progress.hidden = false;
      for (const [k, it] of todo.entries()) {
        const step = (sent: number) => {
          const ratio = total ? (done + sent) / total : 1;
          bar.style.width = `${Math.round(ratio * 100)}%`;
          label.textContent = `Envoi ${k + 1}/${todo.length} · ${Math.round(ratio * 100)} % (${mo(done + sent)} sur ${mo(total)})`;
        };
        let posterId: string | undefined;
        if (it.poster) {
          posterId = await upload(it.poster, 'image/jpeg', step);
          done += it.poster.size;
        }
        const id = await upload(it.blob!, it.mime!, step);
        done += it.blob!.size;
        it.media = { id, type: it.type, mime: it.mime!, size: it.blob!.size, w: it.w, h: it.h, dur: it.dur, poster: posterId };
        localFiles.set(id, it.blob!);
      }
    }
    label.textContent = 'Mise en ligne…';
    const body = {
      kind,
      title,
      text: field('text').value,
      media: usable.map((i) => i.media),
      link: field('link').value.trim(),
      products: linked,
      badge: field('badge').value.trim(),
      until: field('until').value,
      hidden: !field<HTMLInputElement>('visible').checked,
      home: field<HTMLInputElement>('home').checked,
      banner: field<HTMLInputElement>('banner').checked,
      shared: editing?.shared ?? {},
    };
    const { post } = editing
      ? await api<{ post: Post }>('PUT', `/api/admin/posts/${editing.id}`, body)
      : await api<{ post: Post }>('POST', '/api/admin/posts', body);
    posts = [post, ...posts.filter((p) => p.id !== post.id)];
    dirty = false;
    say(post.hidden ? 'Enregistrée (masquée du site).' : 'En ligne sur le site !', 'ok');
    history.replaceState({ view: 'list' }, '');
    await openShare(post, true);
  } catch (ex) {
    if ((ex as HttpError).status !== 401) {
      errEl.textContent = (ex as Error).message;
      errEl.hidden = false;
    }
  } finally {
    busy = false;
    submitBtn.disabled = false;
    progress.hidden = true;
  }
});

/* ---------- Partage sur les réseaux ---------- */
let sharing: Post | null = null;
let shareToken = 0;
const netsEl = $('[data-nets]');
const frameInput = $<HTMLInputElement>('[data-frame]');
type Prepared = { files: Record<Fmt, File[]>; video: File | null; videoMedia: Media | null };
let prepared: Prepared = { files: { '9x16': [], '4x5': [] }, video: null, videoMedia: null };

async function openShare(post: Post, fresh = false) {
  sharing = post;
  const my = ++shareToken;
  if (!fresh) show('share');
  else show('share', true);
  $('[data-share-title]').textContent = post.title;
  const status = $('[data-share-status]');
  status.innerHTML = post.hidden
    ? `${icon('shield', 16)} Masquée du site : elle reste visible ici seulement.`
    : `${icon('check', 16)} En ligne sur le site · <a href="/actualites/#p-${post.id}" target="_blank" rel="noopener">voir la publication</a>`;
  const images = post.media.filter((m) => m.type === 'image');
  const videoMedia = post.media.find((m) => m.type === 'video') ?? null;
  const photoSources = images.length ? images.map((m) => mediaUrl(m.id)) : post.products.map((p) => p.i || p.t).filter((s): s is string => !!s).slice(0, 4);
  $('[data-frame-box]').hidden = !photoSources.length;
  prepared = { files: { '9x16': [], '4x5': [] }, video: null, videoMedia };

  netsEl.innerHTML = NETS.map((n) => {
    const done = post.shared?.[n.key];
    return `<article class="net net--${n.key}" data-net="${n.key}">
      <header class="net__head">
        <span class="net__icon">${icon(n.key, 22)}</span>
        <span><h3>${n.label}</h3><small>${videoMedia ? 'Vidéo' : n.fmtLabel}</small></span>
        <label class="net__done"><input type="checkbox" data-done="${n.key}" ${done ? 'checked' : ''} /> Publié</label>
      </header>
      <div class="net__previews" data-previews>${icon('sparkle', 18)} Préparation des visuels…</div>
      <label class="sr-only" for="cap-${n.key}">Texte pour ${n.label}</label>
      <textarea class="textarea net__cap" id="cap-${n.key}" data-cap rows="6">${esc(caption(post, n.key, location.origin))}</textarea>
      <div class="net__actions">
        <button type="button" class="btn btn--primary" data-share-net>${icon('share', 16)} Partager sur ${n.label}</button>
        ${n.key === 'instagram' && !videoMedia && photoSources.length ? `<button type="button" class="btn btn--ghost btn--sm" data-share-story>Story</button>` : ''}
        <button type="button" class="linkbtn" data-copy>Copier le texte</button>
        <button type="button" class="linkbtn" data-dl>Télécharger</button>
      </div>
      <p class="net__tip">${n.tip}</p>
    </article>`;
  }).join('');

  // Visuels : photos encadrées aux formats des réseaux (ou photos d'origine).
  if (photoSources.length) await prepareImages(post, photoSources, my);
  // Vidéo : celle qui vient d'être envoyée est déjà en mémoire ; sinon on la récupère (si raisonnable).
  if (videoMedia) {
    const local = localFiles.get(videoMedia.id);
    if (local) prepared.video = new File([local], fileName(post, 0, videoMedia.mime), { type: videoMedia.mime });
    else if (videoMedia.size <= 60 * 1048576) void fetchVideo(my);
  }
  renderPreviews();
}

async function prepareImages(post: Post, sources: string[], my: number) {
  try {
    const imgs = await Promise.all(sources.map(loadImage));
    if (my !== shareToken) return;
    if (frameInput.checked) {
      for (const fmt of ['9x16', '4x5'] as Fmt[]) {
        prepared.files[fmt] = await Promise.all(imgs.map((img, i) => framedFile(img, post, fmt, i)));
      }
    } else {
      const originals = await Promise.all(post.media.filter((m) => m.type === 'image').map(async (m, i) => {
        const blob = localFiles.get(m.id) ?? (await fetchMedia(m));
        return new File([blob], fileName(post, i, m.mime), { type: m.mime });
      }));
      prepared.files = { '9x16': originals, '4x5': originals };
    }
  } catch (ex) {
    say(`Visuels indisponibles : ${(ex as Error).message}`, 'err');
  }
  if (my === shareToken) renderPreviews();
}

let videoLoading: Promise<void> | null = null;
function fetchVideo(my: number) {
  const m = prepared.videoMedia;
  if (!m || !sharing) return Promise.resolve();
  const post = sharing;
  videoLoading ??= (async () => {
    try {
      const blob = await fetchMedia(m, (r) => {
        $$('[data-previews] [data-vprog]').forEach((el) => (el.textContent = `Préparation de la vidéo… ${Math.round(r * 100)} %`));
      });
      localFiles.set(m.id, blob);
      if (my === shareToken) prepared.video = new File([blob], fileName(post, 0, m.mime), { type: m.mime });
    } catch (ex) {
      say(`Vidéo indisponible : ${(ex as Error).message}`, 'err');
    } finally {
      videoLoading = null;
      if (my === shareToken) renderPreviews();
    }
  })();
  return videoLoading;
}

const previewUrls: string[] = [];
function renderPreviews() {
  previewUrls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  const post = sharing!;
  for (const card of $$<HTMLElement>('[data-net]')) {
    const n = NETS.find((x) => x.key === card.dataset.net)!;
    const box = $('[data-previews]', card);
    if (prepared.videoMedia) {
      const poster = prepared.videoMedia.poster ? mediaUrl(prepared.videoMedia.poster) : '';
      box.innerHTML = `<figure class="pv pv--${n.fmt}">${poster ? `<img src="${poster}" alt="" />` : ''}<span class="pv__play">${icon('play', 22)}</span></figure>
        <span class="net__state" data-vprog>${prepared.video ? `Vidéo prête (${mo(prepared.video.size)})` : 'Vidéo à préparer : appuyez sur « Partager ».'}</span>`;
      continue;
    }
    const files = prepared.files[n.fmt];
    if (!files.length) {
      box.innerHTML = post.media.length || post.products.length ? `${icon('sparkle', 18)} Préparation des visuels…` : '<span class="net__state">Publication sans photo : partagez le texte seul (bouton « Copier le texte »).</span>';
      continue;
    }
    box.innerHTML = files.map((f) => {
      const u = URL.createObjectURL(f);
      previewUrls.push(u);
      return `<figure class="pv pv--${frameInput.checked ? n.fmt : 'free'}"><img src="${u}" alt="" /></figure>`;
    }).join('') + `<span class="net__state">${files.length} image${files.length > 1 ? 's' : ''}</span>`;
  }
}

frameInput.addEventListener('change', () => {
  if (!sharing) return;
  const post = sharing;
  const images = post.media.filter((m) => m.type === 'image');
  const sources = images.length ? images.map((m) => mediaUrl(m.id)) : post.products.map((p) => p.i || p.t).filter((s): s is string => !!s).slice(0, 4);
  if (!frameInput.checked && !images.length) {
    frameInput.checked = true;
    return say('Sans photo à vous, le visuel utilise la photo du produit avec le cadre TMTC.');
  }
  prepared.files = { '9x16': [], '4x5': [] };
  renderPreviews();
  void prepareImages(post, sources, shareToken);
});

async function copy(text: string, announce = true) {
  try {
    await navigator.clipboard.writeText(text);
    if (announce) say('Texte copié.', 'ok');
    return true;
  } catch {
    if (announce) say('Copie impossible : sélectionnez le texte (appui long) puis copiez.', 'err');
    return false;
  }
}

async function shareFiles(label: string, files: File[], text: string) {
  void copy(text, false);
  if (files.length && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      say(`Choisissez ${label}, puis collez le texte (déjà copié).`, 'ok');
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  if (!files.length) {
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    return say('Texte copié : collez-le dans l’application.', 'ok');
  }
  files.forEach(download);
  say(`Fichiers téléchargés et texte copié : publiez-les dans ${label}.`, 'ok');
}

netsEl.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  const card = t.closest<HTMLElement>('[data-net]');
  if (!card || !sharing) return;
  const n = NETS.find((x) => x.key === card.dataset.net)!;
  const text = $<HTMLTextAreaElement>('[data-cap]', card).value;
  if (t.closest('[data-copy]')) return void copy(text);
  const wantShare = t.closest('[data-share-net]');
  const wantStory = t.closest('[data-share-story]');
  const wantDl = t.closest('[data-dl]');
  if (!wantShare && !wantStory && !wantDl) return;

  let files: File[];
  if (prepared.videoMedia) {
    if (!prepared.video) {
      const btn = t.closest<HTMLButtonElement>('button')!;
      btn.disabled = true;
      await fetchVideo(shareToken);
      btn.disabled = false;
      if (prepared.video) say('Vidéo prête : appuyez de nouveau pour partager.', 'ok');
      return;
    }
    files = [prepared.video];
  } else {
    files = prepared.files[wantStory ? '9x16' : n.fmt];
    if (!files.length && (sharing.media.length || sharing.products.length)) return say('Les visuels sont encore en préparation…');
  }
  if (wantDl) {
    files.forEach(download);
    void copy(text, false);
    return say('Fichiers téléchargés et texte copié.', 'ok');
  }
  await shareFiles(wantStory ? 'votre story Instagram' : n.label, files, text);
});

netsEl.addEventListener('change', async (e) => {
  const box = (e.target as HTMLElement).closest<HTMLInputElement>('[data-done]');
  if (!box || !sharing) return;
  const net = box.dataset.done as Net;
  const shared = { ...sharing.shared };
  if (box.checked) shared[net] = new Date().toISOString();
  else delete shared[net];
  box.disabled = true;
  try {
    const { post } = await api<{ post: Post }>('PUT', `/api/admin/posts/${sharing.id}`, { ...sharing, shared });
    sharing = post;
    posts = posts.map((p) => (p.id === post.id ? post : p));
  } catch (ex) {
    box.checked = !box.checked;
    say((ex as Error).message, 'err');
  } finally {
    box.disabled = false;
  }
});

/* ---------- Démarrage ---------- */
history.replaceState({ view: 'list' }, '');
if (token) {
  void loadList();
} else {
  show('login', false);
}
