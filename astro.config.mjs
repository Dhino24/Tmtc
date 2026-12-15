// @ts-check
import { defineConfig } from 'astro/config';
import netlify from '@netlify/vite-plugin';

// En développement (`npm run dev`), le plugin Netlify émule les fonctions de netlify/functions
// et le stockage Blobs de l'espace publication. Il n'intervient pas dans le build.
const dev = process.argv.includes('dev');

export default defineConfig({
  site: 'https://tmtc.sn',
  // En dev, « ignore » laisse passer /api/... jusqu'aux fonctions émulées (en ligne, Netlify les sert avant le site).
  trailingSlash: dev ? 'ignore' : 'always',
  build: { format: 'directory' },
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
  devToolbar: { enabled: false },
  vite: { plugins: dev ? [netlify({ edgeFunctions: { enabled: false } })] : [] },
});
