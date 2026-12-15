/**
 * Après le build : écrit dist/_redirects (Netlify) pour rediriger en 301 les anciennes adresses
 * WooCommerce vers le nouveau site. Les fiches produits gardent la même adresse (/produit/<slug>/).
 */
import { readFile, writeFile } from 'node:fs/promises';

const catalog = JSON.parse(await readFile(new URL('../src/data/catalog.json', import.meta.url), 'utf8'));
const used = new Set(catalog.products.flatMap((p) => p.categories));
const cats = catalog.categories.filter((c) => used.has(c.slug));
const byId = new Map(catalog.categories.map((c) => [c.id, c]));

const rules = [
  ['/shop/*', '/boutique/'],
  ['/paiement/*', '/panier/'],
  ['/compte/*', '/panier/'],
  ['/order-tracking/*', '/contact/'],
  ['/privacy-policy/*', '/politique-de-confidentialite/'],
  ['/blog/*', '/'],
  // anciens liens du menu de tmtc.sn
  ['/product-category/parfum/parfum/*', '/categorie/parfum/'],
  ['/product-category/eau-de-toillette/*', '/categorie/eau-de-toilette/'],
  ['/product-category/parfums-de-classe/*', '/categorie/parfums-de-classe/'],
  ['/product-category/parfum-de-chambre/*', '/categorie/parfum-de-chambre/'],
  ['/product-category/tapis-de-priere/*', '/categorie/tapis-de-priere/'],
  ['/product-category/chapelets-electronique/*', '/categorie/chapelet/'],
];
for (const c of cats) {
  const parent = c.parent ? byId.get(c.parent) : null;
  if (parent) rules.push([`/product-category/${parent.slug}/${c.slug}/*`, `/categorie/${c.slug}/`]);
  rules.push([`/product-category/${c.slug}/*`, `/categorie/${c.slug}/`]);
}
rules.push(['/product-category/*', '/boutique/']);

// Relais des photos produits (même origine que le site) pour le studio TikTok : voir src/lib/media.ts.
const uploads = catalog.products.flatMap((p) => p.images.map((i) => i.src)).find((u) => /\/wp-content\/uploads\//.test(u));
const proxy = uploads ? [`${'/media/*'.padEnd(58)} ${(uploads.match(/^https:\/\/[^/]+\/wp-content\/uploads\//)[0] + ':splat').padEnd(36)} 200`] : [];

const seen = new Set();
const out = rules.filter(([from]) => !seen.has(from) && seen.add(from)).map(([from, to]) => `${from.padEnd(58)} ${to.padEnd(36)} 301`);
await writeFile(new URL('../dist/_redirects', import.meta.url), [...proxy, ...out].join('\n') + '\n');
console.log(`dist/_redirects : ${out.length} redirections${proxy.length ? ' + relais /media/' : ''}`);
