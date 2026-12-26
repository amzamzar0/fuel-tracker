import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

// base: './' makes the built app work from any folder,
// e.g. https://<you>.github.io/fuel-tracker/ on GitHub Pages.
export default defineConfig({
  base: './',
  // Makes the version in package.json available to the app (shown in Settings and written into backups).
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: {
    watch: {
      // Visual Studio keeps files in .vs/ locked while it is open, which crashes the
      // file watcher on Windows (EBUSY). None of those files are part of the app.
      ignored: ['**/.vs/**', '**/.vscode/**', '**/bin/**', '**/obj/**'],
    },
  },
  plugins: [
    preact(),
    VitePWA({
      // The service worker updates itself quietly when you publish a new version.
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon.png'],
      manifest: {
        name: 'Fuel Tracker',
        short_name: 'Fuel',
        description: 'Personal vehicle and fuel tracker. Your data stays on your device.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f2f2f7',
        theme_color: '#f2f2f7',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Cache the whole app so it opens with no signal.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        // The Claude library is only downloaded if you use AI (which needs internet anyway), so don't pre-download it.
        // The receipt reader (public/ocr, about 7 MB) is also left out: it's saved the first time you read a receipt instead.
        globIgnores: ['**/anthropic-*.js', '**/ocr/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/ocr/'),
            handler: 'CacheFirst',
            options: { cacheName: 'receipt-reader', expiration: { maxEntries: 10 } },
          },
        ],
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
