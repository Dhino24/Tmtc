/**
 * Synchronise le catalogue depuis la boutique WooCommerce actuelle (API publique Store API)
 * et écrit un instantané nettoyé dans src/data/catalog.json.
 *
 *   npm run sync                       # source par défaut : https://tmtc.sn
 *   WC_URL=https://admin.tmtc.sn npm run sync
 *
 * Le site se construit toujours à partir de l'instantané : relancer la synchro puis
 * le build suffit pour publier les nouveaux produits / prix saisis dans WordPress.
 */
import { writeFile } from 'node:fs/promises';
import sanitizeHtml from 'sanitize-html';

const BASE = (process.env.WC_URL || 'https://tmtc.sn').replace(/\/$/, '');
const API = `${BASE}/wp-json/wc/store/v1`;
const UA = 'TMTC-site-sync/1.0';

async function getJson(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return await res.json();
    } catch (err) {
      if (attempt === 4) throw new Error(`Échec ${url} : ${err.message}`);
      await new Promise((r) => setTimeout(r, attempt * 1500));
    }
  }
}

const decode = (s = '') =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&rsquo;|&lsquo;/g, '’')
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&nbsp;/g, ' ')
    .replace(/&eacute;/g, 'é')
    .replace(/&egrave;/g, 'è')
    .replace(/&agrave;/g, 'à')
    .replace(/&ccedil;/g, 'ç')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** Noms saisis tout en minuscules (« lucky day ») → « Lucky Day ». Les autres sont gardés tels quels. */
function displayName(raw) {
  const name = decode(raw).replace(/\s+/g, ' ').trim();
  if (name !== name.toLowerCase()) return name;
  return name.replace(/(^|[\s(\-/])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
}

function cleanHtml(html = '') {
  const out = sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'ul', 'ol', 'li', 'h2', 'h3', 'h4'],
    allowedAttributes: {},
    transformTags: { h1: 'h3', h2: 'h3', b: 'strong', i: 'em', div: 'p' },
    exclusiveFilter: (frame) => ['p', 'li', 'strong', 'em', 'h3', 'h4'].includes(frame.tag) && !frame.text.trim(),
  });
  return out.replace(/(<br \/>\s*){2,}/g, '<br />').replace(/\n{2,}/g, '\n').trim();
}

const plain = (html = '') => decode(sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })).replace(/\s+/g, ' ').trim();

function pickSize(srcset = '', wanted) {
  // srcset : "url 1094w, url-256x300.jpeg 256w, ..." → URL dont le suffixe correspond.
  // wanted : "450x450" (exact) ou "600x" (largeur 600, hauteur quelconque).
  const re = new RegExp(`-${wanted}${wanted.endsWith('x') ? '\\d+' : ''}\\.[a-z]+$`, 'i');
  const hit = srcset.split(',').map((s) => s.trim().split(' ')[0]).find((u) => re.test(u));
  return hit || null;
}

function mapImage(img) {
  return {
    src: img.src,
    thumb: pickSize(img.thumbnail_srcset, '450x450') || pickSize(img.srcset, '600x') || img.src,
    medium: pickSize(img.srcset, '600x') || pickSize(img.srcset, '768x') || img.src,
    alt: decode(img.alt || ''),
  };
}

async function main() {
  console.log(`Synchronisation depuis ${API}`);
  const categories = await getJson(`${API}/products/categories?per_page=100`);

  const products = [];
  for (let page = 1; page < 50; page++) {
    const batch = await getJson(`${API}/products?per_page=100&page=${page}&orderby=date&order=desc`);
    if (!Array.isArray(batch) || batch.length === 0) break;
    products.push(...batch);
    process.stdout.write(`  page ${page} : ${products.length} produits\r`);
  }
  console.log(`\n${products.length} produits récupérés, ${categories.length} catégories.`);

  const cats = categories
    .filter((c) => c.slug !== 'uncategorized')
    .map((c) => ({
      id: c.id,
      slug: c.slug,
      name: displayName(c.name),
      parent: c.parent,
      count: c.count,
      description: plain(c.description),
    }));
  const catIds = new Map(cats.map((c) => [c.id, c.slug]));

  const items = products.map((p) => {
    const unit = 10 ** (p.prices?.currency_minor_unit ?? 0);
    const price = Number(p.prices?.price || 0) / unit;
    const regular = Number(p.prices?.regular_price || 0) / unit;
    const images = (p.images || []).map(mapImage);
    return {
      id: p.id,
      slug: p.slug,
      name: displayName(p.name),
      sku: p.sku || '',
      price,
      regularPrice: regular,
      onSale: Boolean(p.on_sale) && regular > price,
      inStock: p.is_in_stock !== false,
      categories: (p.categories || []).map((c) => catIds.get(c.id) || c.slug).filter((s) => s && s !== 'uncategorized'),
      images,
      shortDescription: cleanHtml(p.short_description),
      description: cleanHtml(p.description),
      excerpt: plain(p.short_description || p.description).slice(0, 220),
      sourceUrl: p.permalink,
    };
  });

  const data = { syncedAt: new Date().toISOString(), source: BASE, categories: cats, products: items };
  await writeFile(new URL('../src/data/catalog.json', import.meta.url), JSON.stringify(data));
  console.log('Instantané écrit : src/data/catalog.json');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
