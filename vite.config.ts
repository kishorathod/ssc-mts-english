import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // Prompt only: NEVER force-reload the app during a mock test or lose state.
      registerType: 'prompt',
      injectRegister: 'auto',
      includeAssets: ['icon.svg', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: 'SSC MTS English Prep',
        short_name: 'MTS English',
        description:
          'Single-user, offline-capable SSC MTS English Language and Comprehension prep app.',
        theme_color: '#0f766e',
        background_color: '#0f172a',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        // Do NOT skip waiting automatically — wait until user explicitly triggers update outside a mock.
        skipWaiting: false,
        clientsClaim: false,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('react-router') || id.includes('react-dom') || id.includes('/react/')) {
            return 'vendor-react';
          }
          if (id.includes('dexie')) {
            return 'vendor-dexie';
          }
          if (id.includes('zod')) {
            return 'vendor-zod';
          }
          if (id.includes('papaparse')) {
            return 'vendor-csv';
          }
          if (
            id.includes('react-markdown') ||
            id.includes('remark') ||
            id.includes('rehype') ||
            id.includes('unified') ||
            id.includes('micromark') ||
            id.includes('mdast') ||
            id.includes('hast') ||
            id.includes('vfile') ||
            id.includes('unist')
          ) {
            return 'vendor-markdown';
          }
        },
      },
    },
  },
});
