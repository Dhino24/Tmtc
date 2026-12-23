// Kit de partage d'une publication : légende adaptée à chaque réseau, visuels aux formats
// des réseaux (photo encadrée aux couleurs TMTC) et récupération des fichiers stockés.
import { site, socials } from '../data/site';
import { KINDS, dateFr, fold, mediaUrl, slugify, type Media, type Post } from '../lib/posts';

export type Net = 'tiktok' | 'instagram' | 'facebook' | 'whatsapp';
export type Fmt = '9x16' | '4x5';

export const NETS: { key: Net; label: string; fmt: Fmt; fmtLabel: string; tip: string }[] = [
  { key: 'tiktok', label: 'TikTok', fmt: '9x16', fmtLabel: 'Vertical 9:16', tip: 'Dans TikTok : collez le texte et ajoutez un son tendance avant de publier.' },
  { key: 'instagram', label: 'Instagram', fmt: '4x5', fmtLabel: 'Publication 4:5 · Story 9:16', tip: 'Publication ou Reel : collez le texte. Pour une story, utilisez le bouton « Story ».' },
  { key: 'facebook', label: 'Facebook', fmt: '4x5', fmtLabel: 'Publication 4:5', tip: 'Choisissez la page TMTC, collez le texte (le lien vers le site y est déjà).' },
  { key: 'whatsapp', label: 'Statut WhatsApp', fmt: '9x16', fmtLabel: 'Vertical 9:16', tip: 'Choisissez « Mon statut », ou envoyez à vos groupes clients.' },
];

const tiktokHandle = socials.find((s) => s.key === 'tiktok')?.handle || '@tmtc010';
const BASE_TAGS = ['#tmtc', '#parfum', '#parfumdakar', '#parfumsenegal', '#dakar', '#senegal'];

/** Texte prêt à coller, selon le réseau. */
export function caption(post: Post, net: Net, origin: string) {
  const k = KINDS[post.kind];
  const url = `${origin}/actualites/#p-${post.id}`;
  const head = `${k.emoji} ${post.title}`;
  const extra = [
    post.badge && !fold(post.title).includes(fold(post.badge)) ? `🏷️ ${post.badge}` : '',
    post.until ? `⏳ Jusqu’au ${dateFr(post.until)}` : '',
  ].filter(Boolean);
  const products = post.products.map((p) => `• ${p.n}${p.fp ? ` — ${p.fp}` : ''}`);

  if (net === 'whatsapp') {
    return [head, ...extra, ...products, '', `Commandez ici 👉 https://wa.me/${site.whatsapp.number}`, `Détails : ${url}`].join('\n');
  }
  const lines = [head];
  if (post.text) lines.push('', post.text);
  if (products.length || extra.length) lines.push('', ...products, ...extra);
  lines.push('', `📲 Commande sur WhatsApp : ${site.whatsapp.display}`, '🚚 Livraison partout au Sénégal · paiement à la livraison');
  if (net === 'facebook') lines.push(`👉 ${url}`);
  if (net === 'instagram') lines.push('🔗 Lien en bio');
  const tags = net === 'facebook'
    ? ['#tmtc', '#parfumdakar', k.tag]
    : [...BASE_TAGS, k.tag, net === 'tiktok' ? '#parfumtok' : '#parfumerie'];
  lines.push('', [...new Set(tags)].join(' '));
  return lines.join('\n');
}

/* ---------- Fichiers ---------- */

/** Télécharge un média stocké, par plages de 3 Mo (les vidéos dépassent la taille d'une réponse). */
export async function fetchMedia(m: Media, onProgress?: (ratio: number) => void): Promise<Blob> {
  const parts: ArrayBuffer[] = [];
  let offset = 0;
  let total = m.size;
  while (offset < total) {
    const res = await fetch(mediaUrl(m.id), { headers: { Range: `bytes=${offset}-` } });
    if (res.status === 200) return new Blob([await res.arrayBuffer()], { type: m.mime });
    if (res.status !== 206) throw new Error(`Fichier indisponible (${res.status}).`);
    const buf = await res.arrayBuffer();
    if (!buf.byteLength) throw new Error('Fichier incomplet.');
    parts.push(buf);
    offset += buf.byteLength;
    total = Number(res.headers.get('content-range')?.split('/')[1]) || total;
    onProgress?.(Math.min(1, offset / total));
  }
  return new Blob(parts, { type: m.mime });
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
export const fileName = (post: Post, i: number, mime: string, suffix = '') =>
  `tmtc-${slugify(post.title)}${suffix}-${i + 1}.${EXT[mime] ?? 'bin'}`;

export function download(file: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  await img.decode();
  return img;
}

/* ---------- Visuel encadré ---------- */

const C = { noir: '#120b0c', gold: '#b8955a', gold3: '#d9c08d', cream: '#f3ede4', muted: '#b3a396' };
const SERIF = '"Bodoni Moda Variable", "Bodoni 72", Didot, serif';
const SANS = '"Jost Variable", "Avenir Next", system-ui, sans-serif';
export const SIZES: Record<Fmt, [number, number]> = { '9x16': [1080, 1920], '4x5': [1080, 1350] };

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
  // Coupe sur les espaces ordinaires seulement : les insécables (« -20 % ») restent liées.
  for (const word of text.split(/[ \t\n]+/).filter(Boolean)) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > max && line) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}
function fit(ctx: CanvasRenderingContext2D, text: string, font: (s: number) => string, sizes: number[], max: number, maxLines: number) {
  for (const size of sizes) {
    ctx.font = font(size);
    const lines = wrap(ctx, text, max);
    if (lines.length <= maxLines) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  ctx.font = font(size);
  const lines = wrap(ctx, text, max).slice(0, maxLines);
  let last = lines[maxLines - 1];
  while (last && ctx.measureText(`${last}…`).width > max) last = last.replace(/\s*\S+$/, '');
  lines[maxLines - 1] = `${last}…`;
  return { size, lines };
}

/** Espaces insécables de la typographie française (avant % : ; ! ? et après «). */
const nbsp = (t: string) => t.replace(/ ([%:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/(\d) (\d{3})\b/g, '$1\u00a0$2');

function badge(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.16);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = C.gold;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(18,11,12,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r - 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = C.noir;
  const t = fit(ctx, nbsp(text), (s) => `700 ${s}px ${SANS}`, [r * 0.5, r * 0.42, r * 0.34, r * 0.28, r * 0.24], r * 1.5, 3);
  const lh = t.size * 1.08;
  t.lines.forEach((l, i) => ctx.fillText(l, 0, (i - (t.lines.length - 1) / 2) * lh + t.size * 0.36));
  ctx.restore();
}

/** Photo de la publication mise en page au format du réseau : fond flouté, cadre, titre, prix, contact. */
export function drawFramed(ctx: CanvasRenderingContext2D, img: HTMLImageElement, post: Post, fmt: Fmt) {
  const [W, H] = SIZES[fmt];
  const tall = fmt === '9x16';
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Fond : la photo elle-même, floutée et assombrie.
  ctx.fillStyle = C.noir;
  ctx.fillRect(0, 0, W, H);
  const cover = Math.max(W / sw, H / sh) * 1.15;
  ctx.save();
  ctx.filter = 'blur(46px) saturate(1.15)';
  ctx.globalAlpha = 0.6;
  ctx.drawImage(img, (W - sw * cover) / 2, (H - sh * cover) / 2, sw * cover, sh * cover);
  ctx.restore();
  let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(18,11,12,0.82)');
  g.addColorStop(0.42, 'rgba(18,11,12,0.38)');
  g.addColorStop(0.7, 'rgba(18,11,12,0.78)');
  g.addColorStop(1, 'rgba(18,11,12,0.96)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  g = ctx.createRadialGradient(W, 0, 0, W, 0, W);
  g.addColorStop(0, 'rgba(98,16,27,0.6)');
  g.addColorStop(1, 'rgba(98,16,27,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(217,192,141,0.3)';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  // En-tête.
  ctx.fillStyle = C.gold3;
  ctx.font = `500 ${tall ? 62 : 52}px ${SERIF}`;
  spaced(ctx, 'TMTC', W / 2, tall ? 148 : 116, tall ? 22 : 18);
  ctx.fillStyle = C.muted;
  ctx.font = `400 ${tall ? 22 : 19}px ${SANS}`;
  spaced(ctx, 'PARFUMERIE · DAKAR', W / 2, tall ? 192 : 150, 7);

  // Bloc de texte, mesuré d'abord pour donner tout le reste à la photo.
  const maxW = W - 180;
  const title = fit(ctx, nbsp(post.title), (s) => `500 ${s}px ${SERIF}`, tall ? [80, 72, 64, 56] : [64, 58, 52, 46], maxW, 3);
  const lineH = title.size * 1.14;
  // Prix du produit lié, sauf avec une étiquette de remise (on ne saurait pas s'il est avant ou après).
  const discount = /%|offert|gratuit|remise|promo/i.test(post.badge ?? '');
  const price = post.products.length === 1 && !discount ? post.products[0].fp ?? '' : '';
  const until = post.until ? `Jusqu’au ${dateFr(post.until)}` : '';
  const footY = H - (tall ? 92 : 70);
  const kindH = tall ? 62 : 52;
  const priceH = price ? (tall ? 92 : 74) : 0;
  const untilH = until ? (tall ? 54 : 44) : 0;
  const blockH = kindH + title.lines.length * lineH + priceH + untilH;
  const blockTop = footY - (tall ? 128 : 96) - blockH;

  // Photo entière, centrée dans l'espace restant.
  const boxTop = tall ? 250 : 192;
  const boxBottom = blockTop - (tall ? 48 : 30);
  const boxW = W - (tall ? 160 : 220);
  const s = Math.min(boxW / sw, (boxBottom - boxTop) / sh);
  const dw = sw * s;
  const dh = sh * s;
  const dx = (W - dw) / 2;
  const dy = boxTop + (boxBottom - boxTop - dh) / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = C.noir;
  ctx.fillRect(dx, dy, dw, dh);
  ctx.restore();
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.strokeStyle = 'rgba(217,192,141,0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(dx - 1, dy - 1, dw + 2, dh + 2);

  if (post.badge) {
    const r = tall ? 108 : 90;
    badge(ctx, post.badge, Math.min(W - r - 30, dx + dw - r * 0.35), Math.max(boxTop + r * 0.2, dy + r * 0.45), r);
  }

  // Texte.
  let y = blockTop;
  ctx.fillStyle = C.gold;
  ctx.font = `500 ${tall ? 26 : 22}px ${SANS}`;
  spaced(ctx, KINDS[post.kind].label.toUpperCase(), W / 2, y + (tall ? 30 : 26), 9);
  y += kindH;
  ctx.fillStyle = C.cream;
  ctx.font = `500 ${title.size}px ${SERIF}`;
  for (const line of title.lines) {
    ctx.fillText(line, W / 2, y + title.size * 0.92);
    y += lineH;
  }
  if (price) {
    ctx.fillStyle = C.gold3;
    ctx.font = `500 ${tall ? 64 : 52}px ${SERIF}`;
    ctx.fillText(price, W / 2, y + (tall ? 74 : 60));
    y += priceH;
  }
  if (until) {
    ctx.fillStyle = C.muted;
    ctx.font = `400 ${tall ? 31 : 26}px ${SANS}`;
    ctx.fillText(until, W / 2, y + (tall ? 40 : 34));
  }

  // Pied : contact.
  ctx.strokeStyle = 'rgba(217,192,141,0.55)';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 60, footY - (tall ? 96 : 76));
  ctx.lineTo(W / 2 + 60, footY - (tall ? 96 : 76));
  ctx.stroke();
  ctx.fillStyle = C.cream;
  ctx.font = `500 ${tall ? 31 : 26}px ${SANS}`;
  ctx.fillText(`Commandez sur WhatsApp · ${site.whatsapp.display}`, W / 2, footY - (tall ? 42 : 34));
  ctx.fillStyle = C.muted;
  ctx.font = `400 ${tall ? 24 : 21}px ${SANS}`;
  spaced(ctx, `tmtc.sn  ·  ${tiktokHandle}`, W / 2, footY, 2);
}

/** Photo seule au format du réseau, sur son propre fond flouté : ni texte ni marque (règle de TikTok). */
export function drawPlain(ctx: CanvasRenderingContext2D, img: HTMLImageElement, fmt: Fmt) {
  const [W, H] = SIZES[fmt];
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  ctx.fillStyle = C.noir;
  ctx.fillRect(0, 0, W, H);
  const cover = Math.max(W / sw, H / sh) * 1.1;
  ctx.save();
  ctx.filter = 'blur(40px) saturate(1.1)';
  ctx.globalAlpha = 0.7;
  ctx.drawImage(img, (W - sw * cover) / 2, (H - sh * cover) / 2, sw * cover, sh * cover);
  ctx.restore();
  ctx.fillStyle = 'rgba(18,11,12,0.28)';
  ctx.fillRect(0, 0, W, H);
  const s = Math.min((W - 80) / sw, (H - 160) / sh);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 18;
  ctx.drawImage(img, (W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s);
  ctx.restore();
}

export async function framedFile(img: HTMLImageElement, post: Post, fmt: Fmt, index: number, plain = false): Promise<File> {
  const [W, H] = SIZES[fmt];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  if (plain) drawPlain(canvas.getContext('2d')!, img, fmt);
  else drawFramed(canvas.getContext('2d')!, img, post, fmt);
  const blob = await new Promise<Blob>((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible à générer.'))), 'image/jpeg', 0.9));
  return new File([blob], fileName(post, index, 'image/jpeg', `-${fmt}`), { type: 'image/jpeg' });
}
