// Studio TikTok : à partir d'un produit du catalogue, prépare un carrousel photo (images 1080×1920),
// une vidéo verticale de 10 s et une légende, aux couleurs TMTC, prêts à publier depuis le téléphone.
// Tout est calculé dans le navigateur : aucun compte TikTok ni aucune autorisation n'est nécessaire.
import { site, socials } from '../data/site';

type Item = {
  s: string; n: string; p: number; fp: string; fr: string; imgs: string[]; t: string; m: string; c: string; cs: string[];
  top: string; heart: string; base: string; k: string[]; b: string;
};
type Tier = { label: string; text: string };
type Draw = { item: Item; img: HTMLImageElement | null; pos: number; hook: string; tiers: Tier[] };

const W = 1080;
const H = 1920;
const DUR = 10;
const C = { noir: '#120b0c', noir2: '#1c1213', gold: '#b8955a', gold3: '#d9c08d', cream: '#f3ede4', muted: '#a7978b' };
const SERIF = '"Bodoni Moda Variable", "Bodoni 72", Didot, serif';
const SANS = '"Jost Variable", "Avenir Next", system-ui, sans-serif';
const tiktok = socials.find((s) => s.key === 'tiktok')?.handle || '@tmtc010';
const HOOKS = ['Nouveauté chez TMTC', 'Le parfum de la semaine', 'Coup de cœur de la boutique', 'Vous nous l’avez demandé : il est là', 'Idée cadeau', 'Promo du moment'];

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const shortName = (n: string) => n.replace(/ Parfum.*$/i, '');
const ease = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const prog = (T: number, start: number, dur: number) => Math.max(0, Math.min(1, (T - start) / dur));

/* ---------- Outils de dessin ---------- */
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number) {
  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width);
  let cx = x - (widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1)) / 2;
  ctx.textAlign = 'left';
  chars.forEach((c, i) => { ctx.fillText(c, cx, y); cx += widths[i] + gap; });
  ctx.textAlign = 'center';
}
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > max && line) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}
function limit(ctx: CanvasRenderingContext2D, lines: string[], n: number, max: number) {
  if (lines.length <= n) return lines;
  const out = lines.slice(0, n);
  let last = out[n - 1];
  while (last && ctx.measureText(`${last}…`).width > max) last = last.replace(/\s*\S+$/, '');
  out[n - 1] = `${last.replace(/[,;:.]$/, '')}…`;
  return out;
}
function fit(ctx: CanvasRenderingContext2D, text: string, font: (s: number) => string, sizes: number[], max: number, maxLines: number) {
  for (const size of sizes) {
    ctx.font = font(size);
    const lines = wrap(ctx, text, max);
    if (lines.length <= maxLines) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  ctx.font = font(size);
  return { size, lines: limit(ctx, wrap(ctx, text, max), maxLines, max) };
}
/** Fait apparaître un élément (fondu + montée) à partir de `start` secondes ; T = Infinity pour une image fixe. */
function el(ctx: CanvasRenderingContext2D, L: number, T: number, start: number, draw: () => void, rise = 34, dur = 0.8) {
  const a = ease(prog(T, start, dur));
  if (a <= 0 || L <= 0) return;
  ctx.save();
  ctx.globalAlpha = L * a;
  ctx.translate(0, (1 - a) * rise);
  draw();
  ctx.restore();
}
function background(ctx: CanvasRenderingContext2D, L: number) {
  ctx.save();
  ctx.globalAlpha = L;
  ctx.fillStyle = C.noir;
  ctx.fillRect(0, 0, W, H);
  let g = ctx.createRadialGradient(W * 0.72, H * 0.36, 0, W * 0.72, H * 0.36, W * 0.95);
  g.addColorStop(0, 'rgba(184,149,90,0.24)');
  g.addColorStop(1, 'rgba(184,149,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  g = ctx.createRadialGradient(W, 0, 0, W, 0, W * 1.1);
  g.addColorStop(0, 'rgba(98,16,27,0.75)');
  g.addColorStop(1, 'rgba(98,16,27,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(217,192,141,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, W - 72, H - 72);
  ctx.restore();
}
function archPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = w / 2;
  ctx.beginPath();
  ctx.moveTo(x, y + r);
  ctx.arc(x + r, y + r, r, Math.PI, 0);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}
function arch(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, w: number, h: number, pos: number, zoom: number, reveal: number, L: number) {
  if (reveal <= 0) return;
  ctx.save();
  ctx.globalAlpha = L;
  ctx.beginPath();
  const top = y - 30 + (h + 60) * (1 - reveal);
  ctx.rect(0, top, W, H);
  ctx.clip();
  ctx.strokeStyle = 'rgba(217,192,141,0.38)';
  ctx.lineWidth = 2;
  archPath(ctx, x - 16, y - 16, w + 32, h + 32);
  ctx.stroke();
  ctx.save();
  archPath(ctx, x, y, w, h);
  ctx.clip();
  ctx.fillStyle = C.noir2;
  ctx.fillRect(x, y, w, h);
  if (img?.naturalWidth) {
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
    const dw = img.naturalWidth * s;
    const dh = img.naturalHeight * s;
    ctx.drawImage(img, x + (w - dw) * pos, y + (h - dh) / 2, dw, dh);
  }
  const g = ctx.createLinearGradient(0, y + h * 0.6, 0, y + h);
  g.addColorStop(0, 'rgba(18,11,12,0)');
  g.addColorStop(1, 'rgba(18,11,12,0.5)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.strokeStyle = 'rgba(217,192,141,0.6)';
  archPath(ctx, x, y, w, h);
  ctx.stroke();
  ctx.restore();
}
function header(ctx: CanvasRenderingContext2D, T: number, L: number) {
  el(ctx, L, T, 0.05, () => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = C.cream;
    ctx.font = `600 46px ${SERIF}`;
    spaced(ctx, 'TMTC', W / 2, 168, 16);
    ctx.fillStyle = C.gold3;
    ctx.font = `500 21px ${SANS}`;
    spaced(ctx, 'PARFUMERIE · DAKAR', W / 2, 210, 7);
  }, 0);
}
function price(ctx: CanvasRenderingContext2D, d: Draw, y: number, size: number, font: 'serif' | 'sans') {
  ctx.fillStyle = C.gold3;
  if (d.item.p > 0) {
    ctx.font = font === 'serif' ? `500 ${size}px ${SERIF}` : `500 ${size}px ${SANS}`;
    if (font === 'sans') spaced(ctx, d.item.fp, W / 2, y, 4);
    else ctx.fillText(d.item.fp, W / 2, y);
    if (d.item.fr) {
      ctx.font = `400 ${Math.round(size * 0.55)}px ${SANS}`;
      ctx.fillStyle = C.muted;
      const ry = y - size - 14;
      ctx.fillText(d.item.fr, W / 2, ry);
      const w = ctx.measureText(d.item.fr).width;
      ctx.fillRect(W / 2 - w / 2, ry - size * 0.18, w, 2);
    }
  } else {
    ctx.font = `italic 400 ${Math.round(size * 0.8)}px ${SERIF}`;
    ctx.fillText('Prix sur demande', W / 2, y);
  }
}

/* ---------- Les trois écrans (fixes pour le carrousel, animés pour la vidéo) ---------- */
// Les textes restent entre 150 et 1500 px de haut et loin du bord droit : TikTok y superpose ses boutons et la légende.
function cover(ctx: CanvasRenderingContext2D, d: Draw, T: number, L = 1) {
  background(ctx, L);
  header(ctx, T, L);
  ctx.textAlign = 'center';
  let y = 330;
  if (d.hook) {
    ctx.font = `italic 400 54px ${SERIF}`;
    const lines = limit(ctx, wrap(ctx, d.hook, 820), 2, 820);
    el(ctx, L, T, 0.35, () => {
      ctx.font = `italic 400 54px ${SERIF}`;
      ctx.fillStyle = C.gold3;
      lines.forEach((l, i) => ctx.fillText(l, W / 2, y + i * 62));
    });
    y += (lines.length - 1) * 62;
  }
  const ay = y + 76;
  const ah = 1220 - ay;
  arch(ctx, d.img, 230, ay, 620, ah, d.pos, 1 + 0.16 * (1 - ease(prog(T, 0, 4.2))), easeInOut(prog(T, 0.15, 1.3)), L);
  const name = fit(ctx, d.item.n, (s) => `500 ${s}px ${SERIF}`, [76, 68, 60, 54], 860, 2);
  let ny = 1322;
  el(ctx, L, T, 0.95, () => {
    ctx.font = `500 ${name.size}px ${SERIF}`;
    ctx.fillStyle = C.cream;
    name.lines.forEach((l, i) => ctx.fillText(l, W / 2, ny + i * name.size * 1.08));
  });
  ny += (name.lines.length - 1) * name.size * 1.08;
  const meta = d.item.m || d.item.c;
  if (meta) {
    el(ctx, L, T, 1.25, () => {
      ctx.font = `400 30px ${SANS}`;
      ctx.fillStyle = C.muted;
      spaced(ctx, meta, W / 2, ny + 58, 2);
    });
  }
  el(ctx, L, T, 1.55, () => price(ctx, d, ny + (meta ? 140 : 96), 48, 'sans'));
}
function notes(ctx: CanvasRenderingContext2D, d: Draw, T: number, L = 1) {
  background(ctx, L);
  header(ctx, T, L);
  ctx.textAlign = 'center';
  el(ctx, L, T, 0.1, () => {
    ctx.font = `italic 400 66px ${SERIF}`;
    ctx.fillStyle = C.gold3;
    ctx.fillText('Pyramide olfactive', W / 2, 366);
  });
  const nm = fit(ctx, shortName(d.item.n), (s) => `500 ${s}px ${SERIF}`, [52, 46, 40], 860, 1);
  el(ctx, L, T, 0.25, () => {
    ctx.font = `500 ${nm.size}px ${SERIF}`;
    ctx.fillStyle = C.cream;
    ctx.fillText(nm.lines[0], W / 2, 442);
  });
  // petite pyramide à trois étages
  const fills = ['rgba(217,192,141,0.6)', 'rgba(217,192,141,0.34)', 'rgba(217,192,141,0.16)'];
  const px = W / 2;
  const top = 510;
  const ph = 230;
  const half = 170;
  fills.forEach((f, i) => {
    el(ctx, L, T, 0.4 + i * 0.22, () => {
      const y0 = top + (ph / 3) * i + (i ? 6 : 0);
      const y1 = top + (ph / 3) * (i + 1);
      const w0 = (half * (y0 - top)) / ph;
      const w1 = (half * (y1 - top)) / ph;
      ctx.beginPath();
      ctx.moveTo(px - w0, y0);
      ctx.lineTo(px + w0, y0);
      ctx.lineTo(px + w1, y1);
      ctx.lineTo(px - w1, y1);
      ctx.closePath();
      ctx.fillStyle = f;
      ctx.fill();
    }, 0, 0.6);
  });
  el(ctx, L, T, 0.3, () => {
    ctx.beginPath();
    ctx.moveTo(px, top - 14);
    ctx.lineTo(px + half + 12, top + ph + 6);
    ctx.lineTo(px - half - 12, top + ph + 6);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(217,192,141,0.7)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, 0, 1);
  let y = 850;
  d.tiers.forEach((t, i) => {
    ctx.font = `400 32px ${SANS}`;
    const lines = limit(ctx, wrap(ctx, t.text, 820), 3, 820);
    const y0 = y;
    el(ctx, L, T, 0.75 + i * 0.55, () => {
      ctx.fillStyle = 'rgba(217,192,141,0.28)';
      ctx.fillRect(130, y0 - 62, 820, 2);
      ctx.textAlign = 'left';
      ctx.font = `italic 400 44px ${SERIF}`;
      ctx.fillStyle = C.gold3;
      ctx.fillText(t.label, 130, y0);
      ctx.font = `400 32px ${SANS}`;
      ctx.fillStyle = C.cream;
      lines.forEach((l, k) => ctx.fillText(l, 130, y0 + 54 + k * 44));
      ctx.textAlign = 'center';
    });
    y += 54 + lines.length * 44 + 86;
  });
}
function cta(ctx: CanvasRenderingContext2D, d: Draw, T: number, L = 1) {
  background(ctx, L);
  header(ctx, T, L);
  ctx.textAlign = 'center';
  arch(ctx, d.img, 390, 330, 300, 410, d.pos, 1.08 - 0.08 * ease(prog(T, 0, 3)), easeInOut(prog(T, 0.05, 1)), L);
  el(ctx, L, T, 0.35, () => {
    ctx.font = `italic 400 56px ${SERIF}`;
    ctx.fillStyle = C.gold3;
    ctx.fillText('Disponible chez TMTC', W / 2, 860);
  });
  el(ctx, L, T, 0.55, () => price(ctx, d, 982, 100, 'serif'));
  el(ctx, L, T, 0.8, () => {
    ctx.fillStyle = 'rgba(217,192,141,0.5)';
    ctx.fillRect(W / 2 - 150, 1048, 300, 2);
    ctx.font = `500 25px ${SANS}`;
    ctx.fillStyle = C.gold3;
    spaced(ctx, 'COMMANDEZ SUR WHATSAPP', W / 2, 1132, 7);
    ctx.font = `500 66px ${SANS}`;
    ctx.fillStyle = C.cream;
    ctx.fillText(site.whatsapp.display, W / 2, 1216);
  });
  el(ctx, L, T, 1.1, () => {
    ctx.font = `400 34px ${SANS}`;
    ctx.fillStyle = C.cream;
    ctx.fillText('Livraison partout au Sénégal', W / 2, 1320);
    ctx.font = `400 29px ${SANS}`;
    ctx.fillStyle = C.muted;
    ctx.fillText('Paiement à la livraison · Wave · Orange Money · espèces', W / 2, 1370);
  });
  el(ctx, L, T, 1.4, () => {
    ctx.font = `500 30px ${SANS}`;
    ctx.fillStyle = C.gold3;
    spaced(ctx, `${tiktok}  ·  tmtc.sn`, W / 2, 1470, 3);
  });
}
/** Vidéo : couverture, pyramide (si le produit la décrit), puis l'appel à commander, en fondus enchaînés. */
function videoFrame(ctx: CanvasRenderingContext2D, d: Draw, t: number) {
  const segs: [typeof cover, number, number][] = d.tiers.length >= 2
    ? [[cover, 0, 4.4], [notes, 4.0, 7.4], [cta, 7.0, DUR]]
    : [[cover, 0, 6.2], [cta, 5.8, DUR]];
  for (const [fn, a, b] of segs) if (t >= a && t <= b + 0.001) fn(ctx, d, t - a, a === 0 ? 1 : Math.min(1, (t - a) / 0.45));
}

/* ---------- Légende ---------- */
function caption(d: Draw) {
  const it = d.item;
  const tag = (s: string) => `#${fold(s).replace(/[^a-z0-9]/g, '')}`;
  const tags = new Set(['#tmtc', '#parfum', '#parfumdakar', '#parfumsenegal', '#dakar', '#senegal', '#parfumtok']);
  if (it.b) tags.add(tag(it.b));
  if (it.cs.some((c) => /thiouraye|bakhour|encens/.test(c))) { tags.add('#thiouraye'); tags.add('#bakhour'); }
  if (it.cs.some((c) => /huile/.test(c))) tags.add('#huiledeparfum');
  it.k.slice(0, 3).forEach((k) => tags.add(tag(k)));
  const notesLine = it.k.length ? `Notes : ${it.k.slice(0, 5).join(', ')}` : '';
  return [
    `${d.hook || shortName(it.n)} ✨`,
    `${it.n}${it.m ? ` — ${it.m}` : ''}`,
    notesLine,
    it.p > 0 ? `💰 ${it.fp}${it.fr ? ` au lieu de ${it.fr}` : ''}` : '💬 Prix sur demande',
    `📲 Commande sur WhatsApp : ${site.whatsapp.display}`,
    '🚚 Livraison partout au Sénégal · paiement à la livraison',
    '',
    [...tags].slice(0, 11).join(' '),
  ].filter((l, i) => l || i === 6).join('\n');
}

/* ---------- Interface ---------- */
const status = $('[data-status]');
const say = (msg: string) => { status.textContent = msg; };
const list = $('[data-list]');
const search = $<HTMLInputElement>('[data-search]');
const hookIn = $<HTMLInputElement>('[data-hook]');
const posIn = $<HTMLInputElement>('[data-pos]');
const photos = $('[data-photos]');
const capOut = $<HTMLTextAreaElement>('[data-caption]');
const slideCanvases = [...document.querySelectorAll<HTMLCanvasElement>('[data-slide]')];
const vCanvas = $<HTMLCanvasElement>('[data-vcanvas]');
const vCtx = vCanvas.getContext('2d')!;
const vOut = $<HTMLVideoElement>('[data-video]');
const recBtn = $<HTMLButtonElement>('[data-record]');
const recBar = $<HTMLElement>('[data-rec-progress]');
const vActions = $('[data-video-actions]');
const currentName = $('[data-current]');

let items: Item[] = [];
let filter: 'new' | 'notes' | 'promo' | 'all' = 'new';
let draw: Draw | null = null;
let videoBlob: Blob | null = null;
let recording = false;

const tiersOf = (it: Item): Tier[] =>
  [
    { label: 'Notes de tête', text: it.top },
    { label: 'Notes de cœur', text: it.heart },
    { label: 'Notes de fond', text: it.base },
  ].filter((t) => t.text);

function renderList() {
  const q = fold(search.value.trim());
  let pool = items;
  if (filter === 'new') pool = items.filter((i) => i.p > 0);
  if (filter === 'notes') pool = items.filter((i) => tiersOf(i).length >= 2);
  if (filter === 'promo') pool = items.filter((i) => i.fr);
  if (q) pool = pool.filter((i) => fold(`${i.n} ${i.c} ${i.k.join(' ')}`).includes(q));
  const shown = pool.slice(0, 40);
  list.innerHTML = shown.length
    ? shown.map((i) => `<li><button type="button" class="studio__item" data-slug="${i.s}" aria-pressed="${draw?.item.s === i.s}"><img src="${i.t}" alt="" width="52" height="52" loading="lazy" /><span><b>${i.n.replace(/</g, '&lt;')}</b><small>${i.fp}${tiersOf(i).length >= 2 ? ' · pyramide' : ''}</small></span></button></li>`).join('')
    : '<li class="studio__empty">Aucun produit trouvé.</li>';
}

async function loadImage(src: string) {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  try {
    await img.decode();
    return img;
  } catch {
    say('La photo n’a pas pu être chargée (le relais /media/ ne fonctionne qu’une fois le site publié sur Netlify).');
    return null;
  }
}

async function select(slug: string, photo = 0) {
  const it = items.find((i) => i.s === slug);
  if (!it) return;
  say(`Préparation de « ${it.n} »…`);
  const img = await loadImage(it.imgs[photo] || it.imgs[0]);
  const keepHook = draw && hookIn.dataset.touched === '1';
  if (!keepHook) hookIn.value = it.fr ? 'Promo du moment' : 'Nouveauté chez TMTC';
  if (!draw || draw.item.s !== slug) posIn.value = '50';
  draw = { item: it, img, pos: Number(posIn.value) / 100, hook: hookIn.value.trim(), tiers: tiersOf(it) };
  currentName.textContent = it.n;
  photos.innerHTML = it.imgs.length > 1
    ? it.imgs.map((src, i) => `<button type="button" class="chip" data-photo="${i}" aria-pressed="${i === photo}">Photo ${i + 1}</button>`).join('')
    : '';
  videoBlob = null;
  vOut.hidden = true;
  vActions.hidden = true;
  renderList();
  renderStatic();
  history.replaceState(null, '', `?p=${encodeURIComponent(slug)}`);
  if (img) say(`« ${it.n} » est prêt : carrousel de ${slideCount()} images, vidéo et légende ci-dessous.`);
}

const slideCount = () => (draw && draw.tiers.length >= 2 ? 3 : 2);
function renderStatic() {
  if (!draw) return;
  const fns = draw.tiers.length >= 2 ? [cover, notes, cta] : [cover, cta];
  slideCanvases.forEach((cv, i) => {
    cv.hidden = !fns[i];
    if (fns[i]) fns[i](cv.getContext('2d')!, draw!, Infinity);
  });
  capOut.value = caption(draw);
  if (!recording) videoFrame(vCtx, draw, 2.4);
  // Les images sont encodées à l'avance : sur téléphone, le partage doit partir aussitôt après le toucher.
  clearTimeout(filesTimer);
  slidesReady = [];
  filesTimer = window.setTimeout(async () => { slidesReady = await slideFiles(); }, 350);
}
let slidesReady: File[] = [];
let filesTimer = 0;

// Aperçu animé en boucle, seulement quand il est visible
let vVisible = false;
new IntersectionObserver(([e]) => (vVisible = e.isIntersecting)).observe(vCanvas);
const t0 = performance.now();
(function loop() {
  if (draw && vVisible && !recording) videoFrame(vCtx, draw, Math.min(((performance.now() - t0) / 1000) % (DUR + 1.5), DUR));
  requestAnimationFrame(loop);
})();

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  return ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
}
async function record(): Promise<Blob | null> {
  const mime = pickMime();
  if (!draw || !mime || !vCanvas.captureStream) return null;
  recording = true;
  const stream = vCanvas.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((r) => (rec.onstop = r));
  videoFrame(vCtx, draw, 0);
  rec.start(250);
  const start = performance.now();
  await new Promise<void>((resolve) => {
    const step = () => {
      const t = (performance.now() - start) / 1000;
      videoFrame(vCtx, draw!, Math.min(t, DUR));
      recBar.style.transform = `scaleX(${Math.min(1, t / (DUR + 0.3))})`;
      if (t < DUR + 0.3) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
  rec.stop();
  await stopped;
  stream.getTracks().forEach((tr) => tr.stop());
  recording = false;
  return new Blob(chunks, { type: mime.split(';')[0] });
}

const ext = (type: string) => (type.includes('mp4') ? 'mp4' : 'webm');
const toBlob = (cv: HTMLCanvasElement) => new Promise<Blob>((r) => cv.toBlob((b) => r(b!), 'image/jpeg', 0.92));
async function slideFiles() {
  if (!draw) return [];
  const n = slideCount();
  return Promise.all(slideCanvases.slice(0, n).map(async (cv, i) => new File([await toBlob(cv)], `tmtc-${draw!.item.s}-${i + 1}.jpg`, { type: 'image/jpeg' })));
}
function download(file: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function copyCaption(announce = true) {
  try {
    await navigator.clipboard.writeText(capOut.value);
    if (announce) say('Légende copiée : collez-la dans TikTok au moment de publier.');
    return true;
  } catch {
    capOut.select();
    if (announce) say('Sélectionnez la légende et copiez-la (appui long sur mobile).');
    return false;
  }
}
/** Sur téléphone : feuille de partage du système (TikTok y apparaît s'il est installé). Sinon : téléchargement. */
async function share(files: File[]) {
  if (!files.length) return;
  void copyCaption(false);
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      say('Envoyé ! Dans TikTok, collez la légende (déjà copiée) et ajoutez un son avant de publier.');
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  files.forEach(download);
  say('Fichiers téléchargés et légende copiée. Importez-les dans TikTok (application ou tiktok.com/upload).');
}

document.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  const item = t.closest<HTMLElement>('[data-slug]');
  if (item) { void select(item.dataset.slug!); return; }
  const chip = t.closest<HTMLElement>('[data-filter]');
  if (chip) {
    filter = chip.dataset.filter as typeof filter;
    document.querySelectorAll('[data-filter]').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
    renderList();
    return;
  }
  const hk = t.closest<HTMLElement>('[data-hook-preset]');
  if (hk && draw) {
    hookIn.value = hk.dataset.hookPreset!;
    hookIn.dataset.touched = '1';
    draw.hook = hookIn.value;
    renderStatic();
    return;
  }
  const ph = t.closest<HTMLElement>('[data-photo]');
  if (ph && draw) { void select(draw.item.s, Number(ph.dataset.photo)); return; }
  if (t.closest('[data-share-slides]')) {
    if (!slidesReady.length) say('Préparation des images…');
    await share(slidesReady.length ? slidesReady : await slideFiles());
  }
  if (t.closest('[data-dl-slides]')) {
    say('Préparation des images…');
    (slidesReady.length ? slidesReady : await slideFiles()).forEach(download);
    say('Images téléchargées.');
  }
  if (t.closest('[data-share-video]') && videoBlob && draw) await share([new File([videoBlob], `tmtc-${draw.item.s}.${ext(videoBlob.type)}`, { type: videoBlob.type })]);
  if (t.closest('[data-dl-video]') && videoBlob && draw) download(new File([videoBlob], `tmtc-${draw.item.s}.${ext(videoBlob.type)}`, { type: videoBlob.type }));
  if (t.closest('[data-copy-caption]')) await copyCaption();
});

recBtn.addEventListener('click', async () => {
  if (!draw || recording) return;
  recBtn.disabled = true;
  say('Création de la vidéo : restez sur cette page pendant 10 secondes…');
  const blob = await record();
  recBtn.disabled = false;
  recBar.style.transform = 'scaleX(0)';
  if (!blob || !blob.size) { say('Ce navigateur ne sait pas enregistrer de vidéo. Essayez avec Chrome ou Safari à jour.'); return; }
  videoBlob = blob;
  vOut.src = URL.createObjectURL(blob);
  vOut.hidden = false;
  vActions.hidden = false;
  say(`Vidéo prête (${ext(blob.type).toUpperCase()}, ${(blob.size / 1e6).toFixed(1)} Mo). Ajoutez un son tendance dans TikTok avant de publier.`);
});
search.addEventListener('input', renderList);
hookIn.addEventListener('input', () => {
  hookIn.dataset.touched = '1';
  if (draw) { draw.hook = hookIn.value.trim(); renderStatic(); }
});
posIn.addEventListener('input', () => {
  if (draw) { draw.pos = Number(posIn.value) / 100; renderStatic(); }
});
$('[data-hook-presets]').innerHTML = HOOKS.map((h) => `<button type="button" class="chip" data-hook-preset="${h}">${h}</button>`).join('');
if (!pickMime()) {
  recBtn.disabled = true;
  say('Ce navigateur ne permet pas de créer la vidéo ; le carrousel photo reste disponible.');
}

// Chargement : polices (pour dessiner en Bodoni et Jost), puis catalogue, puis produit demandé ou première nouveauté.
(async () => {
  await Promise.all([`500 60px ${SERIF}`, `italic 400 60px ${SERIF}`, `600 46px ${SERIF}`, `400 30px ${SANS}`, `500 30px ${SANS}`].map((f) => document.fonts.load(f).catch(() => null)));
  items = await (await fetch('/data/studio.json')).json();
  renderList();
  const wanted = new URLSearchParams(location.search).get('p');
  await select(items.find((i) => i.s === wanted)?.s || items.find((i) => i.p > 0)!.s);
})();
