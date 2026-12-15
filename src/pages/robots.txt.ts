import { site } from '../data/site';
export function GET() {
  // Site de test : on laisse les robots lire les balises « noindex » des pages.
  if (process.env.NOINDEX === '1') {
    return new Response('User-agent: *\nAllow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  return new Response(`User-agent: *\nAllow: /\nDisallow: /panier/\nDisallow: /admin/\nDisallow: /studio/\n\nSitemap: ${site.url}/sitemap.xml\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
