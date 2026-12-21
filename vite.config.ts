import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

// BASE : '/' pour l'APK (Capacitor) ; '/arcs-2k26/' pour GitHub Pages (définie par la CI).
export default defineConfig({
  base: process.env.BASE ?? './',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // enregistré dans main.tsx, uniquement hors APK
      includeAssets: ['icon.svg', 'fonts/**/*.pbf', 'data/*.json'],
      manifest: {
        name: 'Arcs 2k26',
        short_name: 'Arcs 2k26',
        description: 'Remplis le domaine Paradiski piste après piste.',
        theme_color: '#ffffff',
        background_color: '#f3f6fa',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,pbf,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        runtimeCaching: [
          { // relief (tuiles d'altitude) : mis en cache au fil de la consultation
            urlPattern: /elevation-tiles-prod/,
            handler: 'CacheFirst',
            options: { cacheName: 'relief', expiration: { maxEntries: 3000, maxAgeSeconds: 60 * 60 * 24 * 120 } },
          },
        ],
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 2000 },
});
