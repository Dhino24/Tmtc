import { compactIndex, categories } from '../../lib/catalog';

/** Index compact du catalogue utilisé par la recherche et les filtres de la boutique. */
export function GET() {
  const cats = Object.fromEntries(categories.map((c) => [c.slug, { n: c.name, p: c.parent ? 1 : 0 }]));
  return new Response(JSON.stringify({ cats, products: compactIndex() }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
