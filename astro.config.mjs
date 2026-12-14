// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://tmtc.sn',
  trailingSlash: 'always',
  build: { format: 'directory' },
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
});
