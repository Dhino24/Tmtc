import { products, categories } from '../lib/catalog';
import { universes } from '../data/universes';
import { site } from '../data/site';

export function GET() {
  const pages = ['/', '/boutique/', '/actualites/', '/reseaux-sociaux/', '/a-propos/', '/contact/', '/livraison-paiement/', '/politique-de-confidentialite/'];
  const urls = [
    ...pages,
    ...universes.map((u) => `/boutique/${u.slug}/`),
    ...categories.map((c) => `/categorie/${c.slug}/`),
    ...products.map((p) => `/produit/${p.slug}/`),
  ];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${site.url}${u}</loc></url>`)
    .join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
