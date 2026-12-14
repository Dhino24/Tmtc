import catalog from '../data/catalog.json';
import { universes, type Universe } from '../data/universes';
import { cleanDescription, fragranceProfile, type FragranceProfile } from './fragrance';

export interface ProductImage {
  src: string;
  thumb: string;
  medium: string;
  alt: string;
}
export interface Product {
  id: number;
  slug: string;
  name: string;
  sku: string;
  price: number;
  regularPrice: number;
  onSale: boolean;
  inStock: boolean;
  categories: string[];
  images: ProductImage[];
  shortDescription: string;
  description: string;
  excerpt: string;
  sourceUrl: string;
}
export interface Category {
  id: number;
  slug: string;
  name: string;
  parent: number;
  count: number;
  description: string;
}

export const products = (catalog.products as Product[]).map((p) => ({
  ...p,
  description: cleanDescription(p.description),
  shortDescription: cleanDescription(p.shortDescription),
}));

const profiles = new Map<string, FragranceProfile>();
/** Fiche olfactive (notes, contenance, concentration) lue dans la description. */
export function fragranceOf(p: Product): FragranceProfile {
  if (!profiles.has(p.slug)) profiles.set(p.slug, fragranceProfile(p));
  return profiles.get(p.slug)!;
}
export const categories = (catalog.categories as Category[]).filter((c) =>
  products.some((p) => p.categories.includes(c.slug)),
);
export const syncedAt = catalog.syncedAt as string;

const catBySlug = new Map(categories.map((c) => [c.slug, c]));
const catById = new Map(categories.map((c) => [c.id, c]));

export const getCategory = (slug: string) => catBySlug.get(slug);
export const categoryParent = (c: Category) => (c.parent ? catById.get(c.parent) : undefined);

export const productsIn = (slugs: string[]) => products.filter((p) => p.categories.some((c) => slugs.includes(c)));
export const productsInCategory = (slug: string) => products.filter((p) => p.categories.includes(slug));

export function universeOf(p: Product): Universe | undefined {
  // l'univers le plus spécifique d'abord (maison avant parfums, etc.)
  const order = ['maison', 'thiouraye-encens', 'huiles', 'soins-corps', 'spiritualite', 'accessoires', 'parfums'];
  return order.map((s) => universes.find((u) => u.slug === s)!).find((u) => p.categories.some((c) => u.categories.includes(c)));
}

/** Catégorie la plus précise d'un produit (une sous-catégorie plutôt que sa catégorie parente). */
export function primaryCategory(p: Product): Category | undefined {
  const cats = p.categories.map((s) => catBySlug.get(s)).filter(Boolean) as Category[];
  return cats.find((c) => c.parent) || cats[0];
}

export const formatPrice = (n: number) =>
  n > 0 ? `${new Intl.NumberFormat('fr-FR').format(n).replace(/ | /g, '.')} FCFA` : 'Prix sur demande';

export function related(p: Product, n = 8): Product[] {
  const main = primaryCategory(p);
  const pool = main ? productsInCategory(main.slug) : products;
  const seen = new Set([p.slug]);
  const out: Product[] = [];
  // proximité de prix en priorité, pour des suggestions cohérentes
  for (const q of [...pool].sort((a, b) => Math.abs(a.price - p.price) - Math.abs(b.price - p.price))) {
    if (seen.has(q.slug)) continue;
    seen.add(q.slug);
    out.push(q);
    if (out.length >= n) break;
  }
  return out;
}

/** Index compact envoyé au navigateur pour la recherche et les filtres de la boutique. */
export function compactIndex() {
  return products.map((p) => ({
    s: p.slug,
    n: p.name,
    p: p.price,
    r: p.onSale ? p.regularPrice : 0,
    i: p.images[0]?.thumb || '',
    c: p.categories,
    o: p.inStock ? 1 : 0,
    m: productMeta(p),
    k: noteKeywords(p).join(' '),
  }));
}

/** Sélection mise en avant : produits récents d'une liste de catégories, avec photo et prix. */
export function featured(slugs: string[], n = 8) {
  return productsIn(slugs)
    .filter((p) => p.price > 0 && p.images.length)
    .slice(0, n);
}

/** Ligne descriptive courte : « Eau de parfum · 100 ml ». */
export function productMeta(p: Product) {
  const f = fragranceOf(p);
  return [f.concentration, f.volume].filter(Boolean).join(' · ');
}

/** Notes reconnues dans la pyramide olfactive, pour la recherche et l'exploration par note. */
export const NOTES = [
  'oud', 'musc', 'ambre', 'vanille', 'rose', 'jasmin', 'santal', 'bergamote', 'safran', 'patchouli', 'cuir', 'encens',
  'tonka', 'cèdre', 'caramel', 'praliné', "fleur d'oranger", 'iris', 'lavande', 'cardamome', 'poivre', 'cannelle',
  'vétiver', 'miel', 'café', 'tabac', 'myrrhe', 'litchi', 'framboise', 'pomme', 'citron', 'mandarine', 'noix de coco', 'pêche',
];
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, "'");
export function noteKeywords(p: Product) {
  const f = fragranceOf(p);
  const text = fold([f.top, f.heart, f.base].filter(Boolean).join(' '));
  return text ? NOTES.filter((n) => new RegExp(`\\b${fold(n)}`).test(text)) : [];
}
