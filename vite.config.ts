import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// `base: './'` keeps every asset URL relative, so the build works from the web root
// (InfinityFree's htdocs) as well as from any sub-folder.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt', // the app shows an "update available" toast and reloads on demand
      injectRegister: false, // registration is done in src/pwa/register.ts
      useCredentials: true, // manifest request carries cookies (needed behind InfinityFree's browser check)
      manifestFilename: 'manifest.json',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'FX Sim Terminal – Simulated Forex Trading',
        short_name: 'FX Sim',
        description:
          'Offline educational Forex trading simulator. All prices are simulated; no real trading.',
        lang: 'en',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0b101a',
        theme_color: '#0b101a',
        categories: ['finance', 'education'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        mode: "development",
        globPatterns: ['**/*.{js,css,html,svg,png,ico,json}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true, // first install takes control right away, so offline mode works without a second visit
        // InfinityFree appends ?i=1 after its browser check; ignore it when matching the precache.
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^i$/],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
  },
});
