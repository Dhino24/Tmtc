import { products, fragranceOf, productMeta, primaryCategory, formatPrice, noteKeywords } from '../../lib/catalog';
import { mediaPath } from '../../lib/media';
import { site } from '../../data/site';

/** Données du studio TikTok (page interne /studio/tiktok/) : un produit par entrée, photos servies par le relais /media/. */
export function GET() {
  const items = products
    .filter((p) => p.images.length)
    .map((p) => {
      const f = fragranceOf(p);
      const brand = site.brands.find((b) => new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(p.name));
      return {
        s: p.slug,
        n: p.name,
        p: p.price,
        fp: formatPrice(p.price),
        fr: p.onSale && p.regularPrice > p.price ? formatPrice(p.regularPrice) : '',
        imgs: p.images.slice(0, 4).map((i) => mediaPath(i.src)),
        t: p.images[0].thumb,
        m: productMeta(p),
        c: primaryCategory(p)?.name || '',
        cs: p.categories,
        top: f.top || '',
        heart: f.heart || '',
        base: f.base || '',
        k: noteKeywords(p),
        b: brand || '',
      };
    });
  return new Response(JSON.stringify(items), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
