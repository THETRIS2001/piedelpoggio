import { defineConfig } from 'astro/config';
import tailwind from '@astrojs/tailwind';
import sitemap from '@astrojs/sitemap';
import react from '@astrojs/react';
import cloudflare from '@astrojs/cloudflare';

// Su Cloudflare (CF_PAGES) il disegno di «Tutto il paese» si prepara mentre si pubblica: vedi scripts/disegno-paese.mjs
const disegnoPaese = {
  name: 'disegno-paese',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      if (!process.env.CF_PAGES && !process.env.ALBERO_PRECALCOLO) return;
      try {
        const { preparaDisegnoPaese } = await import('./scripts/disegno-paese.mjs');
        await preparaDisegnoPaese(dir, (t) => logger.info(t));
      } catch (e) {
        logger.warn(`disegno del paese non preparato: ${e?.message || e}`);
      }
    },
  },
};

// https://astro.build/config
export default defineConfig({
  integrations: [
    disegnoPaese,
    tailwind(),
    react(),
    sitemap({
      filter: (page) => !page.includes('/admin'),
    }),
  ],
  site: 'https://piedelpoggio.org',
  output: 'server',
  trailingSlash: 'never',
  adapter: cloudflare({
    platformProxy: {
      enabled: true,
    },
  }),
  build: {
    format: 'directory'
  },
  vite: {
    cacheDir: '.vite-cache-astro-dev',
    resolve: {
      alias: {
        // Usa react-dom/server.edge solo in produzione per Cloudflare
        ...(process.env.NODE_ENV === 'production' ? { 'react-dom/server': 'react-dom/server.edge' } : {}),
      },
    },
    ssr: {
      // Forziamo il bundling di queste dipendenze che usano CJS o hanno problemi in SSR locale
      noExternal: ['motion', 'motion/react', 'framer-motion', 'gsap']
    },
    optimizeDeps: {
      // Empty or removed to allow Vite to pre-bundle React dependencies correctly
    },
    server: {
      hmr: {
        overlay: true
      }
    }
  }
});
