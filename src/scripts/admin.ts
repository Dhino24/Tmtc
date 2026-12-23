// Espace publication (/admin/) : publier sur le site nouveautés, promotions, vidéos et annonces,
// puis les envoyer d'un geste sur Facebook, Instagram et TikTok (comptes connectés), ou les
// partager à la main. Interface en français ou en arabe (bouton en haut de l'écran).
import { coverOf, fold, mediaUrl, type Kind, type Media, type Post, type ProductRef } from '../lib/posts';
import { NETS, caption, download, fetchMedia, fileName, framedFile, loadImage, type Fmt, type Net } from './social-kit';
import { applyStatic, dateL, lang, setLang, t, tn } from './admin-i18n';

/* ---------- Outils ---------- */
const $ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => root.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string, root: ParentNode = document) => [...root.querySelectorAll(s)] as T[];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const icon = (name: string, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);
const mo = (n: number) => t('unit.mb', { n: (n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace('.', lang() === 'fr' ? ',' : '.') });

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
    throw new HttpError(0, t('err.network'));
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.endsWith('/login')) {
    logout(t('err.session'));
    throw new HttpError(401, t('err.session'));
  }
  if (!res.ok) {
    // Les messages du serveur sont en français : en arabe, on traduit ceux dont le code est connu.
    const known = data.code ? t(`err.${data.code}`, {}, '') : '';
    const msg = known || (lang() === 'ar' && data.error ? `${t('err.generic', { s: res.status })} — ${data.error}` : data.error || t('err.generic', { s: res.status }));
    throw new HttpError(res.status, msg, data.code);
  }
  return data as T;
}

/* ---------- Vues ---------- */
type View = 'login' | 'list' | 'edit' | 'share' | 'social';
function show(view: View, push = view !== 'list' && view !== 'login') {
  $$<HTMLElement>('[data-view]').forEach((v) => (v.hidden = v.dataset.view !== view));
  document.body.dataset.screen = view;
  $$<HTMLElement>('[data-when-auth]').forEach((el) => (el.hidden = view === 'login'));
  if (push) history.pushState({ view }, '');
  window.scrollTo({ top: 0 });
}
window.addEventListener('popstate', () => {
  if (!token) return show('login', false);
  if (document.body.dataset.screen === 'edit' && dirty && !confirm(t('edit.leave'))) {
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
  const loginForm = e.currentTarget as HTMLFormElement;
  const btn = $<HTMLButtonElement>('button[type="submit"]', loginForm);
  const err = $('[data-login-error]');
  btn.disabled = true;
  err.hidden = true;
  try {
    const { token: tk } = await api<{ token: string }>('POST', '/api/admin/login', { password: (loginForm.elements.namedItem('password') as HTMLInputElement).value });
    token = tk;
    localStorage.setItem(TOKEN_KEY, tk);
    loginForm.reset();
    await loadList();
  } catch (ex) {
    const s = (ex as HttpError).status;
    err.textContent = s === 401 ? t('login.wrong') : s === 503 ? t('login.unset') : (ex as Error).message;
    err.hidden = false;
  } finally {
    btn.disabled = false;
  }
});
$('[data-logout]').addEventListener('click', () => logout());

/* ---------- Langue ---------- */
$$('[data-lang-toggle]').forEach((b) => b.addEventListener('click', () => {
  setLang(lang() === 'fr' ? 'ar' : 'fr');
  rerender();
}));
/** Après un changement de langue : textes fixes, puis l'écran affiché (les saisies sont conservées). */
function rerender() {
  applyStatic();
  setKind(kind);
  renderSocialCard();
  const screen = document.body.dataset.screen;
  if (screen === 'list') renderList();
  if (screen === 'edit') {
    $('[data-edit-title]').textContent = editing ? t('edit.titleEdit') : t('edit.titleNew');
    renderThumbs();
    renderLinked();
    renderFormNets();
  }
  if (screen === 'share' && sharing) {
    renderShareStatus(sharing);
    renderNetCards(sharing);
    renderPreviews();
    renderAuto();
  }
  if (screen === 'social') renderAccounts();
}

/* ---------- Libellés ---------- */
const kindLabel = (k: Kind) => t(`kind.${k}`);
const netLabel = (n: Net) => t(`kit.${n}.label`);
type AutoNet = 'facebook' | 'instagram' | 'story' | 'tiktok';
const AUTO: { key: AutoNet; icon: string }[] = [
  { key: 'facebook', icon: 'facebook' },
  { key: 'instagram', icon: 'instagram' },
  { key: 'story', icon: 'instagram' },
  { key: 'tiktok', icon: 'tiktok' },
];

/* ---------- Liste des publications ---------- */
let posts: Post[] = [];
const listEl = $('[data-posts]');

function statusOf(p: Post): [string, string] {
  if (p.hidden) return [t('list.hidden'), 'off'];
  if (p.until && p.until < today()) return [t('list.ended'), 'off'];
  return [t('list.online'), 'on'];
}

async function loadList() {
  show('list', false);
  listEl.innerHTML = `<li class="post post--loading">${esc(t('list.loading'))}</li>`;
  void loadSocial();
  try {
    const [list] = await Promise.all([api<{ posts: Post[] }>('GET', '/api/admin/posts'), loadJobs()]);
    posts = list.posts;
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
    const done = NETS.filter((n) => p.shared?.[n.key]).map((n) => `<span class="post__net" title="${esc(t('list.sharedOn', { net: netLabel(n.key) }))}">${icon(n.key, 14)}</span>`).join('');
    const job = jobsById.get(p.id);
    const bits = [
      dateL(p.createdAt, { month: 'short' }),
      photos ? tn('list.photos', photos) : '',
      videos ? tn('list.videos', videos) : '',
      p.until ? t('list.until', { d: dateL(p.until, { month: 'short' }) }) : '',
      p.banner ? t('list.banner') : '',
    ].filter(Boolean).join(' · ');
    return `<li class="post" data-id="${p.id}">
      <div class="post__thumb">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" />` : icon('sparkle', 26)}${videos ? `<span class="post__play">${icon('play', 16)}</span>` : ''}</div>
      <div class="post__body">
        <p class="post__top"><span class="post__kind">${esc(kindLabel(p.kind))}</span><span class="pill pill--${tone}">${esc(label)}</span>${job?.active ? `<span class="pill pill--run">${esc(t('list.publishing'))}</span>` : ''}</p>
        <h3 class="post__title" dir="auto">${esc(p.title)}</h3>
        <p class="post__meta">${esc(bits)}</p>
        ${done ? `<p class="post__nets">${esc(t('list.shared'))} ${done}</p>` : ''}
      </div>
      <div class="post__actions">
        <button type="button" class="btn btn--gold btn--sm" data-act="share">${icon('share', 16)} ${esc(t('list.share'))}</button>
        <button type="button" class="btn btn--ghost btn--sm" data-act="edit">${esc(t('list.edit'))}</button>
        <button type="button" class="linkbtn" data-act="toggle">${esc(p.hidden ? t('list.show') : t('list.hide'))}</button>
        <button type="button" class="linkbtn linkbtn--danger" data-act="delete">${esc(t('list.delete'))}</button>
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
  if (act === 'share') return void openShare(post);
  if (act === 'edit') return openEditor(post);
  btn.disabled = true;
  try {
    if (act === 'toggle') {
      const { post: saved } = await api<{ post: Post }>('PUT', `/api/admin/posts/${post.id}`, { ...post, hidden: !post.hidden });
      posts = posts.map((p) => (p.id === saved.id ? saved : p));
      say(saved.hidden ? t('list.hiddenDone') : t('list.shownDone'), 'ok');
      renderList();
    } else if (act === 'delete') {
      if (!confirm(t('list.confirmDelete', { title: post.title }))) return;
      await api('DELETE', `/api/admin/posts/${post.id}`);
      posts = posts.filter((p) => p.id !== post.id);
      jobsById.delete(post.id);
      say(t('list.deleted'), 'ok');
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
  field('title').placeholder = t('edit.example', { s: t(`kind.${k}.hint`) });
  $('[data-promo-box]').classList.toggle('is-highlight', k === 'promo');
  if (k === 'video') $<HTMLDetailsElement>('[data-link-box]').open = true;
}

function openEditor(post: Post | null = null) {
  editing = post;
  form.reset();
  items = [];
  linked = post ? post.products.map((p) => ({ ...p })) : [];
  setKind(post?.kind ?? 'nouveaute');
  $('[data-edit-title]').textContent = post ? t('edit.titleEdit') : t('edit.titleNew');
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
  renderFormNets();
  $('[data-progress]').hidden = true;
  $('[data-form-error]').hidden = true;
  dirty = false;
  show('edit');
}
$$('[data-new]').forEach((b) => b.addEventListener('click', () => openEditor()));

form.addEventListener('click', (e) => {
  const tg = e.target as HTMLElement;
  const k = tg.closest<HTMLElement>('[data-kind]');
  if (k) { setKind(k.dataset.kind as Kind); dirty = true; renderFormNets(); return; }
  const sug = tg.closest<HTMLElement>('[data-badge-suggest]');
  if (sug) { field('badge').value = sug.textContent!.trim(); dirty = true; return; }
  const rm = tg.closest<HTMLElement>('[data-remove]');
  if (rm) { items = items.filter((i) => i.key !== rm.dataset.remove); renderThumbs(); renderFormNets(); dirty = true; return; }
  const first = tg.closest<HTMLElement>('[data-first]');
  if (first) {
    const i = items.findIndex((x) => x.key === first.dataset.first);
    if (i > 0) items.unshift(...items.splice(i, 1));
    renderThumbs();
    dirty = true;
    return;
  }
  const unlink = tg.closest<HTMLElement>('[data-unlink]');
  if (unlink) { linked = linked.filter((p) => p.s !== unlink.dataset.unlink); renderLinked(); renderFormNets(); dirty = true; return; }
  const fnet = tg.closest<HTMLElement>('[data-form-net]');
  if (fnet) {
    const key = fnet.dataset.formNet as AutoNet;
    const choice = new Set(autoChoice());
    if (choice.has(key)) choice.delete(key); else choice.add(key);
    saveChoice([...choice]);
    renderFormNets();
    return;
  }
  if (tg.closest('[data-open-social]')) openSocial();
});
form.addEventListener('input', () => (dirty = true));
$$('[data-back]').forEach((b) => b.addEventListener('click', () => history.back()));

/* Photos et vidéos */
const IMG_MAX = 2048;
const isVideo = (f: File) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
const videoMime = (f: File) => (/\.mov$/i.test(f.name) || f.type === 'video/quicktime' ? 'video/quicktime' : /\.webm$/i.test(f.name) || f.type === 'video/webm' ? 'video/webm' : 'video/mp4');
const toBlob = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error(t('file.convert')))), 'image/jpeg', q));

/** Photo redressée, réduite à 2048 px et convertie en JPEG : envoi rapide même en 3G. */
async function prepareImage(file: File) {
  let src: ImageBitmap | HTMLImageElement;
  try {
    src = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    src = await loadImage(URL.createObjectURL(file)).catch(() => { throw new Error(t('file.badPhoto')); });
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
    const done = (r: boolean) => { clearTimeout(tm); v.removeEventListener(ev, yes); v.removeEventListener('error', no); ok(r); };
    const yes = () => done(true);
    const no = () => done(false);
    const tm = setTimeout(() => done(false), ms);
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
    if (items.length >= 10) { say(t('file.max'), 'err'); break; }
    const type = isVideo(file) ? 'video' : file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(file.name) ? 'image' : null;
    if (!type) { say(t('file.notMedia', { name: file.name }), 'err'); continue; }
    if (type === 'video' && file.size > 300 * 1048576) { say(t('file.tooBig'), 'err'); continue; }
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
      renderFormNets();
    })();
    items.push(item);
    dirty = true;
  }
  renderThumbs();
  renderFormNets();
});

function renderThumbs() {
  thumbsEl.innerHTML = items.map((it, i) => {
    const size = it.media?.size ?? it.blob?.size ?? 0;
    const pending = !it.media && !it.blob && !it.error;
    return `<li class="thumb${it.error ? ' thumb--err' : ''}">
      ${it.preview ? `<img src="${esc(it.preview)}" alt="" />` : `<span class="thumb__ph">${icon(it.type === 'video' ? 'play' : 'sparkle', 26)}</span>`}
      ${it.type === 'video' ? `<span class="thumb__tag">${icon('play', 12)} ${esc(it.dur ? t('unit.sec', { n: Math.round(it.dur) }) : t('file.video'))}</span>` : ''}
      ${i === 0 && !it.error ? `<span class="thumb__cover">${esc(t('file.cover'))}</span>` : ''}
      <span class="thumb__info">${esc(pending ? t('file.preparing') : it.error ? it.error : size ? mo(size) : '')}</span>
      <button type="button" class="thumb__btn thumb__btn--rm" data-remove="${it.key}" aria-label="${esc(t('file.remove'))}">${icon('close', 16)}</button>
      ${i > 0 ? `<button type="button" class="thumb__btn thumb__btn--first" data-first="${it.key}" aria-label="${esc(t('file.makeCover'))}">${icon('star', 15)}</button>` : ''}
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
    ? found.map((p) => `<li><button type="button" data-pick="${esc(p.s)}"><img src="${esc(p.t.replace(UPLOADS, '/media/'))}" alt="" loading="lazy" /><span dir="ltr"><strong>${esc(p.n)}</strong><small>${esc([p.m, p.fp].filter(Boolean).join(' · '))}</small></span>${icon('plus', 16)}</button></li>`).join('')
    : `<li class="results__none">${esc(t('products.none'))}</li>`;
});
resultsEl.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pick]');
  if (!b) return;
  const p = (await catalog!).find((x) => x.s === b.dataset.pick);
  if (!p) return;
  if (!linked.some((x) => x.s === p.s)) {
    if (linked.length >= 8) return say(t('products.max'), 'err');
    linked.push({ s: p.s, n: p.n, fp: p.fp || undefined, t: p.t.replace(UPLOADS, '/media/'), i: p.imgs[0] });
    // Mode express : un produit choisi sans titre donne le titre (le visuel reprend sa photo et son prix).
    if (!field('title').value.trim()) field('title').value = p.n;
  }
  searchInput.value = '';
  resultsEl.innerHTML = '';
  dirty = true;
  renderLinked();
  renderFormNets();
});

function renderLinked() {
  $('[data-linked]').innerHTML = linked.map((p) => `<li class="linked">
    ${p.t ? `<img src="${esc(p.t)}" alt="" />` : ''}
    <span dir="ltr"><strong>${esc(p.n)}</strong>${p.fp ? `<small>${esc(p.fp)}</small>` : ''}</span>
    <button type="button" data-unlink="${esc(p.s)}" aria-label="${esc(t('products.remove', { name: p.n }))}">${icon('close', 16)}</button>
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
      if (status === 401) { logout(t('err.session')); throw new HttpError(401, t('err.session')); }
      if (status === 400 && data.code === 'chunk-size' && !useBase64) { useBase64 = true; attempt--; continue; }
      if (status >= 400 && status < 500) throw new HttpError(status, data.error || t('upload.refused', { s: status }));
      if (attempt >= 4) throw new HttpError(status, t('upload.failed'));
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
    errEl.textContent = t('edit.needTitle');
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
  const autoNets = editing ? [] : formNets();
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
          label.textContent = t('upload.progress', { k: k + 1, n: todo.length, p: Math.round(ratio * 100), a: mo(done + sent), b: mo(total) });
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
    label.textContent = t('upload.saving');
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
    say(post.hidden ? t('edit.savedHidden') : t('edit.online'), 'ok');
    history.replaceState({ view: 'list' }, '');
    // L'écran de partage s'affiche tout de suite ; les réseaux cochés dans le formulaire partent aussitôt.
    const shareReady = openShare(post, true);
    const go = autoNets.filter((n) => eligible(n, post));
    if (go.length) void startAuto(post, go);
    await shareReady;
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

/* ---------- Réseaux connectés ---------- */
type SocialStatus = {
  meta: { configured: boolean; connected: boolean; page: { id: string; name: string } | null; instagram: { id: string; username: string | null } | null; pages: { id: string; name: string; instagram: string | null }[] };
  tiktok: { configured: boolean; connected: boolean; name: string | null; canUpload: boolean; photos: boolean; renewBefore: string | null };
};
let socialState: SocialStatus | null = null;

async function loadSocial() {
  try {
    socialState = await api<SocialStatus>('GET', '/api/admin/social');
  } catch {
    socialState = null;
  }
  renderSocialCard();
  const screen = document.body.dataset.screen;
  if (screen === 'social') renderAccounts();
  if (screen === 'edit') renderFormNets();
  if (screen === 'share') renderAuto();
  return socialState;
}

function connectedNets(): AutoNet[] {
  const s = socialState;
  if (!s) return [];
  const out: AutoNet[] = [];
  if (s.meta.connected) {
    out.push('facebook');
    if (s.meta.instagram) out.push('instagram', 'story');
  }
  if (s.tiktok.connected) out.push('tiktok');
  return out;
}

const CHOICE_KEY = 'tmtc-auto-nets';
function autoChoice(): AutoNet[] {
  try {
    const v = JSON.parse(localStorage.getItem(CHOICE_KEY) || 'null');
    if (Array.isArray(v)) return v;
  } catch { /* choix par défaut */ }
  return ['facebook', 'instagram', 'story', 'tiktok'];
}
const saveChoice = (v: AutoNet[]) => localStorage.setItem(CHOICE_KEY, JSON.stringify(v));

function photoSourcesOf(post: Pick<Post, 'media' | 'products'>) {
  const images = post.media.filter((m) => m.type === 'image');
  return images.length ? images.map((m) => mediaUrl(m.id)) : post.products.map((p) => p.i || p.t).filter((s): s is string => !!s).slice(0, 4);
}

/** Ce qu'un réseau peut recevoir automatiquement pour cette publication. */
function eligible(net: AutoNet, post: Pick<Post, 'media' | 'products'>) {
  const video = post.media.some((m) => m.type === 'video');
  const visuals = photoSourcesOf(post).length > 0;
  if (net === 'facebook') return true;
  if (net === 'instagram') return video || visuals;
  if (net === 'story') return !video && visuals;
  return video || (!!socialState?.tiktok.photos && visuals);
}

function renderSocialCard() {
  const el = $('[data-social-summary]');
  const s = socialState;
  $$<HTMLElement>('[data-social-dot]').forEach((d) => {
    const k = d.dataset.socialDot!;
    d.classList.toggle('is-on', k === 'meta' ? !!s?.meta.connected : !!s?.tiktok.connected);
  });
  if (!s) { el.textContent = t('social.cardUnknown'); return; }
  const names = [s.meta.connected ? t('net.facebook') : '', s.meta.instagram ? t('net.instagram') : '', s.tiktok.connected ? t('net.tiktok') : ''].filter(Boolean);
  el.textContent = names.length ? t('social.cardOn', { list: names.join(' · ') }) : t('social.cardOff');
}

function openSocial() {
  show('social');
  renderAccounts();
  void loadSocial();
}
$$('[data-open-social]').forEach((b) => b.addEventListener('click', openSocial));

function renderAccounts() {
  const box = $('[data-accounts]');
  const s = socialState;
  if (!s) { box.innerHTML = `<p class="adm-empty">${esc(t('list.loading'))}</p>`; return; }
  const m = s.meta;
  const tk = s.tiktok;
  const metaBody = !m.configured
    ? `<p class="acc__note">${esc(t('social.keysMissing', { keys: 'META_APP_ID, META_APP_SECRET' }))}</p>`
    : !m.connected || !m.page
      ? `<p>${esc(t('social.metaIntro'))}</p><button type="button" class="btn btn--primary btn--block" data-connect="meta">${esc(t('social.metaConnect'))}</button>`
      : `<dl class="acc__dl">
          <dt>${esc(t('social.page'))}</dt><dd dir="auto">${esc(m.page.name)}</dd>
          <dt>${esc(t('net.instagram'))}</dt><dd dir="ltr">${m.instagram ? esc(m.instagram.username ? `@${m.instagram.username}` : t('social.linked')) : `<span class="acc__warn" dir="auto">${esc(t('social.noInstagram'))}</span>`}</dd>
        </dl>
        ${m.pages.length > 1 ? `<label class="field"><span>${esc(t('social.choosePage'))}</span><select class="input" data-page-select>${m.pages.map((p) => `<option value="${esc(p.id)}" ${p.id === m.page!.id ? 'selected' : ''}>${esc(p.name)}${p.instagram ? ` · @${esc(p.instagram)}` : ''}</option>`).join('')}</select></label>` : ''}
        <div class="acc__actions"><button type="button" class="btn btn--ghost btn--sm" data-connect="meta">${esc(t('social.reconnect'))}</button><button type="button" class="linkbtn linkbtn--danger" data-disconnect="meta">${esc(t('social.disconnect'))}</button></div>`;
  const ttBody = !tk.configured
    ? `<p class="acc__note">${esc(t('social.keysMissing', { keys: 'TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET' }))}</p>`
    : !tk.connected
      ? `<p>${esc(t('social.tiktokIntro'))}</p><button type="button" class="btn btn--primary btn--block" data-connect="tiktok">${esc(t('social.tiktokConnect'))}</button>`
      : `<dl class="acc__dl">
          <dt>${esc(t('social.account'))}</dt><dd dir="auto">${esc(tk.name || t('social.linked'))}</dd>
          <dt>${esc(t('social.mode'))}</dt><dd>${esc(t('social.tiktokDraft'))}</dd>
          ${tk.renewBefore ? `<dt>${esc(t('social.renew'))}</dt><dd>${esc(dateL(tk.renewBefore, { year: 'numeric' }))}</dd>` : ''}
        </dl>
        ${tk.canUpload ? '' : `<p class="acc__warn">${esc(t('err.scope_not_authorized'))}</p>`}
        <div class="acc__actions"><button type="button" class="btn btn--ghost btn--sm" data-connect="tiktok">${esc(t('social.reconnect'))}</button><button type="button" class="linkbtn linkbtn--danger" data-disconnect="tiktok">${esc(t('social.disconnect'))}</button></div>`;
  box.innerHTML = `
    <article class="acc">
      <header class="acc__head"><span class="acc__icons"><span class="ico ico--facebook">${icon('facebook', 18)}</span><span class="ico ico--instagram">${icon('instagram', 18)}</span></span><h2>${esc(t('social.metaTitle'))}</h2>${m.connected ? `<span class="pill pill--on">${esc(t('social.connected'))}</span>` : ''}</header>
      ${metaBody}
    </article>
    <article class="acc">
      <header class="acc__head"><span class="acc__icons"><span class="ico ico--tiktok">${icon('tiktok', 18)}</span></span><h2>${esc(t('net.tiktok'))}</h2>${tk.connected ? `<span class="pill pill--on">${esc(t('social.connected'))}</span>` : ''}</header>
      ${ttBody}
    </article>`;
}

$('[data-accounts]').addEventListener('click', async (e) => {
  const tg = e.target as HTMLElement;
  const connect = tg.closest<HTMLButtonElement>('[data-connect]');
  const disc = tg.closest<HTMLButtonElement>('[data-disconnect]');
  if (connect) {
    connect.disabled = true;
    try {
      const { url } = await api<{ url: string }>('POST', `/api/admin/social/${connect.dataset.connect}/start`);
      location.href = url;
    } catch (ex) {
      say((ex as Error).message, 'err');
      connect.disabled = false;
    }
  }
  if (disc) {
    if (!confirm(t('social.confirmDisconnect'))) return;
    disc.disabled = true;
    try {
      socialState = await api<SocialStatus>('DELETE', `/api/admin/social/${disc.dataset.disconnect}`);
      renderAccounts();
      renderSocialCard();
    } catch (ex) {
      say((ex as Error).message, 'err');
      disc.disabled = false;
    }
  }
});
$('[data-accounts]').addEventListener('change', async (e) => {
  const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('[data-page-select]');
  if (!sel) return;
  try {
    socialState = await api<SocialStatus>('PUT', '/api/admin/social/meta', { pageId: sel.value });
    renderAccounts();
    renderSocialCard();
    say(t('social.pageChanged'), 'ok');
  } catch (ex) {
    say((ex as Error).message, 'err');
  }
});

/* Réseaux à cocher dans le formulaire (mode express) */
function formNets(): AutoNet[] {
  const choice = autoChoice();
  return connectedNets().filter((n) => choice.includes(n));
}
function renderFormNets() {
  const box = $('[data-auto-step]');
  box.hidden = !!editing;
  const on = connectedNets();
  const draft = { media: items.filter((i) => !i.error).map((i) => ({ type: i.type })) as Media[], products: linked };
  const list = $('[data-form-nets]');
  if (!on.length) {
    list.innerHTML = `<button type="button" class="adm-connect-hint" data-open-social>${icon('link', 16)} ${esc(t('form.connectHint'))}</button>`;
  } else {
    const choice = autoChoice();
    list.innerHTML = AUTO.filter((n) => on.includes(n.key)).map((n) => {
      const ok = eligible(n.key, draft);
      return `<button type="button" class="chip chip--net${ok ? '' : ' is-na'}" data-form-net="${n.key}" aria-pressed="${choice.includes(n.key)}"${ok ? '' : ` title="${esc(t(`auto.na.${n.key}`))}"`}>${icon(n.icon, 15)} ${esc(t(`net.${n.key}`))}</button>`;
    }).join('');
  }
  const count = editing ? 0 : formNets().filter((n) => eligible(n, draft)).length;
  $('[data-submit-label]').textContent = editing ? t('edit.save') : count ? tn('edit.publishNets', count) : t('edit.publish');
}

/* ---------- Publication automatique ---------- */
type NetStatus = { state: 'run' | 'wait' | 'done' | 'draft' | 'error'; step: string; url?: string; error?: string; errorCode?: string };
type JobSummary = { postId: string; active: boolean; next: number | null; nets: Partial<Record<AutoNet, NetStatus>> };
const jobsById = new Map<string, JobSummary>();
const driving = new Set<string>();
/** Préparation en cours (visuels générés et envoyés) avant que le serveur prenne le relais. */
let prep: { postId: string; text: string } | null = null;

async function loadJobs() {
  try {
    const { jobs } = await api<{ jobs: (JobSummary | null)[] }>('GET', '/api/admin/publish');
    jobsById.clear();
    for (const j of jobs) if (j) jobsById.set(j.postId, j);
    for (const j of jobsById.values()) if (j.active) void drive(j.postId);
  } catch { /* la liste s'affiche quand même */ }
}

let wakeLock: { release: () => Promise<void> } | null = null;
async function keepAwake(on: boolean) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator) wakeLock = await (navigator as any).wakeLock.request('screen');
    else if (!on && wakeLock && !driving.size) { await wakeLock.release(); wakeLock = null; }
  } catch { /* facultatif */ }
}

function updateJob(job: JobSummary | null, postId: string) {
  if (job) jobsById.set(postId, job); else jobsById.delete(postId);
  if (sharing?.id === postId) renderAuto();
  if (document.body.dataset.screen === 'list') renderList();
}

/** Fait avancer la publication tant qu'il reste du travail (le serveur garde l'état). */
async function drive(postId: string) {
  if (driving.has(postId)) return;
  driving.add(postId);
  void keepAwake(true);
  let fails = 0;
  try {
    for (;;) {
      let res: { job: JobSummary | null; busy?: boolean };
      try {
        res = await api('POST', `/api/admin/publish/${postId}/step`);
        fails = 0;
      } catch (ex) {
        if ((ex as HttpError).status === 401 || ++fails > 6) break;
        await sleep(2500 * fails);
        continue;
      }
      updateJob(res.job, postId);
      if (!res.job?.active) {
        const nets = Object.values(res.job?.nets ?? {});
        if (nets.some((n) => n!.state === 'error')) say(t('auto.someFailed'), 'err');
        else if (nets.length) say(t('auto.allDone'), 'ok');
        void refreshPost(postId);
        break;
      }
      await sleep(res.busy ? 4000 : Math.max(700, Math.min(res.job.next ?? 3000, 12000)));
    }
  } finally {
    driving.delete(postId);
    void keepAwake(false);
  }
}

/** Les réseaux publiés sont notés par le serveur : on recharge la publication (cases « Publié », liste). */
async function refreshPost(id: string) {
  try {
    const { posts: list } = await api<{ posts: Post[] }>('GET', '/api/admin/posts');
    posts = list;
    const p = list.find((x) => x.id === id);
    if (p && sharing?.id === id) {
      sharing = p;
      for (const box of $$<HTMLInputElement>('[data-done]')) box.checked = !!p.shared?.[box.dataset.done as Net];
    }
    if (document.body.dataset.screen === 'list') renderList();
  } catch { /* sans gravité */ }
}

function capOf(net: 'facebook' | 'instagram' | 'tiktok', post: Post) {
  const area = document.getElementById(`cap-${net}`) as HTMLTextAreaElement | null;
  return (sharing?.id === post.id && area?.value) || caption(post, net, location.origin);
}

function setPrep(postId: string, text: string | null) {
  prep = text === null ? null : { postId, text };
  if (sharing?.id === postId) renderAuto();
}

/** Lance la publication : visuels générés et envoyés (photos), puis le serveur publie réseau par réseau. */
async function startAuto(post: Post, nets: AutoNet[]) {
  if (!nets.length || prep) return;
  const video = post.media.some((m) => m.type === 'video');
  const renders: { feed: string[]; story: string[]; tiktok: string[] } = { feed: [], story: [], tiktok: [] };
  try {
    setPrep(post.id, t('auto.starting'));
    const sources = video ? [] : photoSourcesOf(post);
    if (sources.length) {
      setPrep(post.id, t('auto.prepVisuals'));
      const imgs = await Promise.all(sources.map(loadImage));
      const framed = frameInput.checked || !post.media.some((m) => m.type === 'image');
      const todo: [keyof typeof renders, () => Promise<File>][] = [];
      if (nets.includes('facebook') || nets.includes('instagram')) imgs.forEach((img, i) => todo.push(['feed', () => framedFile(img, post, '4x5', i, !framed)]));
      if (nets.includes('story')) imgs.slice(0, 3).forEach((img, i) => todo.push(['story', () => framedFile(img, post, '9x16', i, !framed)]));
      if (nets.includes('tiktok')) imgs.forEach((img, i) => todo.push(['tiktok', () => framedFile(img, post, '9x16', i, true)]));
      for (const [k, [target, make]] of todo.entries()) {
        setPrep(post.id, t('auto.prepUpload', { k: k + 1, n: todo.length }));
        renders[target].push(await upload(await make(), 'image/jpeg', () => undefined));
      }
    }
    setPrep(post.id, t('auto.starting'));
    const { job } = await api<{ job: JobSummary }>('POST', `/api/admin/publish/${post.id}`, {
      nets,
      renders,
      captions: { facebook: capOf('facebook', post), instagram: capOf('instagram', post), tiktok: capOf('tiktok', post) },
    });
    setPrep(post.id, null);
    updateJob(job, post.id);
    void drive(post.id);
  } catch (ex) {
    setPrep(post.id, null);
    if ((ex as HttpError).status !== 401) say((ex as Error).message, 'err');
  }
}

function stepLabel(n: NetStatus) {
  if (n.state === 'done') return t('step.done');
  if (n.state === 'draft') return t('step.draft');
  return t(`step.${n.step}`, {}, t('step.working'));
}

function renderAuto() {
  const box = $('[data-auto]');
  const post = sharing;
  if (!post) return;
  const job = jobsById.get(post.id);
  const avail = connectedNets();
  if (!socialState && !job) { box.hidden = true; return; }
  box.hidden = false;
  if (!avail.length && !job) {
    box.innerHTML = `<div class="auto__empty">${icon('sparkle', 22)}<p><strong>${esc(t('auto.emptyTitle'))}</strong><br />${esc(t('auto.emptyText'))}</p><button type="button" class="btn btn--primary btn--sm" data-open-social>${esc(t('auto.connect'))}</button></div>`;
    return;
  }
  const busyHere = prep?.postId === post.id;
  const choice = autoChoice();
  const keys = AUTO.filter((n) => avail.includes(n.key) || job?.nets[n.key]);
  let startable = 0;
  const rows = keys.map((n) => {
    const st = job?.nets[n.key];
    const name = esc(t(`net.${n.key}`));
    const ico = `<span class="auto__icon auto__icon--${n.key}">${icon(n.icon, 18)}</span>`;
    if (st && st.state !== 'error') {
      const running = st.state === 'run' || st.state === 'wait';
      const extra = st.state === 'draft'
        ? `<small>${esc(t('auto.draftTip'))}</small><button type="button" class="linkbtn" data-copy-cap>${esc(t('auto.copyCaption'))}</button>`
        : st.url ? `<a class="linkbtn" href="${esc(st.url)}" target="_blank" rel="noopener">${esc(t('auto.view'))}</a>` : '';
      return `<div class="auto__row auto__row--${st.state}">${ico}<span class="auto__name">${name}<small>${running ? '<span class="spin" aria-hidden="true"></span>' : icon('check', 14)} ${esc(stepLabel(st))}</small>${extra}</span></div>`;
    }
    if (st?.state === 'error') {
      const msg = (st.errorCode && t(`err.${st.errorCode}`, {}, '')) || st.error || t('step.failed');
      const canRetry = st.step !== 'refused';
      return `<div class="auto__row auto__row--error">${ico}<span class="auto__name">${name}<small class="auto__err" dir="auto">${esc(msg)}</small>${canRetry ? `<button type="button" class="btn btn--ghost btn--sm" data-retry="${n.key}">${esc(t('auto.retry'))}</button>` : ''}</span></div>`;
    }
    const ok = eligible(n.key, post);
    if (ok) startable++;
    return `<label class="auto__row${ok ? '' : ' is-na'}"><input type="checkbox" data-auto-net="${n.key}" ${ok && choice.includes(n.key) ? 'checked' : ''} ${ok && !busyHere ? '' : 'disabled'} />${ico}<span class="auto__name">${name}<small>${esc(ok ? t(`auto.hint.${n.key}`) : t(`auto.na.${n.key}`))}</small></span></label>`;
  }).join('');
  const checked = keys.filter((n) => !job?.nets[n.key] && eligible(n.key, post) && choice.includes(n.key)).length;
  box.innerHTML = `
    <header class="auto__head"><h2>${esc(t('auto.title'))}</h2><button type="button" class="linkbtn" data-open-social>${esc(t('auto.accounts'))}</button></header>
    <div class="auto__rows">${rows}</div>
    ${busyHere ? `<p class="auto__prep"><span class="spin" aria-hidden="true"></span> ${esc(prep!.text)}</p>` : ''}
    ${startable && !busyHere ? `<button type="button" class="btn btn--gold btn--block auto__go" data-auto-go ${checked ? '' : 'disabled'}>${icon('share', 18)} ${esc(checked ? tn('auto.go', checked) : t('auto.pick'))}</button>` : ''}
    ${job?.active || busyHere ? `<p class="auto__note">${esc(t('auto.keepOpen'))}</p>` : ''}`;
}

$('[data-auto]').addEventListener('change', (e) => {
  const box = (e.target as HTMLElement).closest<HTMLInputElement>('[data-auto-net]');
  if (!box) return;
  const choice = new Set(autoChoice());
  const key = box.dataset.autoNet as AutoNet;
  if (box.checked) choice.add(key); else choice.delete(key);
  saveChoice([...choice]);
  renderAuto();
});
$('[data-auto]').addEventListener('click', async (e) => {
  const tg = e.target as HTMLElement;
  if (!sharing) return;
  const post = sharing;
  if (tg.closest('[data-open-social]')) return openSocial();
  if (tg.closest('[data-auto-go]')) {
    const job = jobsById.get(post.id);
    const nets = connectedNets().filter((n) => !job?.nets[n] && eligible(n, post) && autoChoice().includes(n));
    return void startAuto(post, nets);
  }
  const retry = tg.closest<HTMLButtonElement>('[data-retry]');
  if (retry) {
    retry.disabled = true;
    try {
      const { job } = await api<{ job: JobSummary }>('POST', `/api/admin/publish/${post.id}/retry`, { net: retry.dataset.retry });
      updateJob(job, post.id);
      void drive(post.id);
    } catch (ex) {
      say((ex as Error).message, 'err');
      retry.disabled = false;
    }
    return;
  }
  if (tg.closest('[data-copy-cap]')) void copy(capOf('tiktok', post));
});

/* ---------- Partage à la main ---------- */
let sharing: Post | null = null;
let shareToken = 0;
const netsEl = $('[data-nets]');
const frameInput = $<HTMLInputElement>('[data-frame]');
type Prepared = { files: Record<Fmt, File[]>; video: File | null; videoMedia: Media | null };
let prepared: Prepared = { files: { '9x16': [], '4x5': [] }, video: null, videoMedia: null };

function renderShareStatus(post: Post) {
  $('[data-share-title]').textContent = post.title;
  $('[data-share-status]').innerHTML = post.hidden
    ? `${icon('shield', 16)} ${esc(t('share.hidden'))}`
    : `${icon('check', 16)} ${esc(t('share.online'))} · <a href="/actualites/#p-${post.id}" target="_blank" rel="noopener">${esc(t('share.view'))}</a>`;
}

/** Cartes du partage à la main (les textes déjà modifiés sont conservés). */
function renderNetCards(post: Post) {
  const videoMedia = post.media.find((m) => m.type === 'video') ?? null;
  const sources = photoSourcesOf(post);
  const keep = new Map($$<HTMLTextAreaElement>('[data-cap]').map((a) => [a.id, a.value]));
  netsEl.innerHTML = NETS.map((n) => {
    const done = post.shared?.[n.key];
    const cap = keep.get(`cap-${n.key}`) ?? caption(post, n.key, location.origin);
    return `<article class="net net--${n.key}" data-net="${n.key}">
      <header class="net__head">
        <span class="net__icon">${icon(n.key, 22)}</span>
        <span><h3>${esc(netLabel(n.key))}</h3><small>${esc(videoMedia ? t('file.video') : t(`kit.${n.key}.fmt`))}</small></span>
        <label class="net__done"><input type="checkbox" data-done="${n.key}" ${done ? 'checked' : ''} /> ${esc(t('share.done'))}</label>
      </header>
      <div class="net__previews" data-previews>${icon('sparkle', 18)} ${esc(t('share.preparing'))}</div>
      <label class="sr-only" for="cap-${n.key}">${esc(t('share.textFor', { net: netLabel(n.key) }))}</label>
      <textarea class="textarea net__cap" id="cap-${n.key}" data-cap rows="6" dir="ltr" lang="fr">${esc(cap)}</textarea>
      <div class="net__actions">
        <button type="button" class="btn btn--primary" data-share-net>${icon('share', 16)} ${esc(t('share.shareOn', { net: netLabel(n.key) }))}</button>
        ${n.key === 'instagram' && !videoMedia && sources.length ? `<button type="button" class="btn btn--ghost btn--sm" data-share-story>${esc(t('share.story'))}</button>` : ''}
        <button type="button" class="linkbtn" data-copy>${esc(t('share.copy'))}</button>
        <button type="button" class="linkbtn" data-dl>${esc(t('share.download'))}</button>
      </div>
      <p class="net__tip">${esc(t(`kit.${n.key}.tip`))}</p>
    </article>`;
  }).join('');
}

async function openShare(post: Post, fresh = false) {
  sharing = post;
  const my = ++shareToken;
  show('share', true);
  void fresh;
  renderShareStatus(post);
  const videoMedia = post.media.find((m) => m.type === 'video') ?? null;
  const photoSources = photoSourcesOf(post);
  $('[data-frame-box]').hidden = !photoSources.length;
  prepared = { files: { '9x16': [], '4x5': [] }, video: null, videoMedia };
  netsEl.innerHTML = '';
  renderNetCards(post);
  renderAuto();
  if (!socialState) void loadSocial();
  if (!jobsById.has(post.id)) {
    void api<{ job: JobSummary | null }>('GET', `/api/admin/publish/${post.id}`).then(({ job }) => {
      if (job) {
        updateJob(job, post.id);
        if (job.active) void drive(post.id);
      }
    }).catch(() => undefined);
  }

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
    say(t('share.visualsError', { s: (ex as Error).message }), 'err');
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
        $$('[data-previews] [data-vprog]').forEach((el) => (el.textContent = t('share.videoLoading', { p: Math.round(r * 100) })));
      });
      localFiles.set(m.id, blob);
      if (my === shareToken) prepared.video = new File([blob], fileName(post, 0, m.mime), { type: m.mime });
    } catch (ex) {
      say(t('share.videoError', { s: (ex as Error).message }), 'err');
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
        <span class="net__state" data-vprog>${esc(prepared.video ? t('share.videoReady', { s: mo(prepared.video.size) }) : t('share.videoTodo'))}</span>`;
      continue;
    }
    const files = prepared.files[n.fmt];
    if (!files.length) {
      box.innerHTML = post.media.length || post.products.length ? `${icon('sparkle', 18)} ${esc(t('share.preparing'))}` : `<span class="net__state">${esc(t('share.noPhoto'))}</span>`;
      continue;
    }
    box.innerHTML = files.map((f) => {
      const u = URL.createObjectURL(f);
      previewUrls.push(u);
      return `<figure class="pv pv--${frameInput.checked ? n.fmt : 'free'}"><img src="${u}" alt="" /></figure>`;
    }).join('') + `<span class="net__state">${esc(tn('share.images', files.length))}</span>`;
  }
}

frameInput.addEventListener('change', () => {
  if (!sharing) return;
  const post = sharing;
  if (!frameInput.checked && !post.media.some((m) => m.type === 'image')) {
    frameInput.checked = true;
    return say(t('share.frameForced'));
  }
  prepared.files = { '9x16': [], '4x5': [] };
  renderPreviews();
  void prepareImages(post, photoSourcesOf(post), shareToken);
});

async function copy(text: string, announce = true) {
  try {
    await navigator.clipboard.writeText(text);
    if (announce) say(t('share.copied'), 'ok');
    return true;
  } catch {
    if (announce) say(t('share.copyFailed'), 'err');
    return false;
  }
}

async function shareFiles(label: string, files: File[], text: string) {
  void copy(text, false);
  if (files.length && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      say(t('share.pickApp', { net: label }), 'ok');
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  if (!files.length) {
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    return say(t('share.pasteText'), 'ok');
  }
  files.forEach(download);
  say(t('share.downloaded', { net: label }), 'ok');
}

netsEl.addEventListener('click', async (e) => {
  const tg = e.target as HTMLElement;
  const card = tg.closest<HTMLElement>('[data-net]');
  if (!card || !sharing) return;
  const n = NETS.find((x) => x.key === card.dataset.net)!;
  const text = $<HTMLTextAreaElement>('[data-cap]', card).value;
  if (tg.closest('[data-copy]')) return void copy(text);
  const wantShare = tg.closest('[data-share-net]');
  const wantStory = tg.closest('[data-share-story]');
  const wantDl = tg.closest('[data-dl]');
  if (!wantShare && !wantStory && !wantDl) return;

  let files: File[];
  if (prepared.videoMedia) {
    if (!prepared.video) {
      const btn = tg.closest<HTMLButtonElement>('button')!;
      btn.disabled = true;
      await fetchVideo(shareToken);
      btn.disabled = false;
      if (prepared.video) say(t('share.videoNowReady'), 'ok');
      return;
    }
    files = [prepared.video];
  } else {
    files = prepared.files[wantStory ? '9x16' : n.fmt];
    if (!files.length && (sharing.media.length || sharing.products.length)) return say(t('share.stillPreparing'));
  }
  if (wantDl) {
    files.forEach(download);
    void copy(text, false);
    return say(t('share.downloadedOnly'), 'ok');
  }
  await shareFiles(wantStory ? t('share.yourStory') : netLabel(n.key), files, text);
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
applyStatic();
setKind(kind);
history.replaceState({ view: 'list' }, '');
const back = new URLSearchParams(location.search);
if (back.has('social')) {
  // Retour de Facebook ou de TikTok après la connexion d'un compte.
  history.replaceState({ view: 'list' }, '', '/admin/');
  const net = back.get('social') === 'tiktok' ? t('net.tiktok') : t('social.metaTitle');
  if (token) {
    void loadList().then(() => {
      openSocial();
      if (back.get('ok')) say(t('social.connectedOk', { net }), 'ok');
      else say(lang() === 'fr' && back.get('error') ? back.get('error')! : t('social.connectFailed'), 'err');
    });
  } else show('login', false);
} else if (token) {
  void loadList();
} else {
  show('login', false);
}
