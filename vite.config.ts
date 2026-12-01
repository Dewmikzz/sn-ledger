import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/pshycowork-*.png'],
      manifest: {
        id: '/',
        name: 'Pshycowork',
        short_name: 'Pshycowork',
        description: 'Daily collections, credit & cheques',
        theme_color: '#f5f4f2',
        background_color: '#f5f4f2',
        display: 'fullscreen',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icons/pshycowork-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/pshycowork-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/pshycowork-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        importScripts: ['/push-worker.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        navigateFallback: '/index.html',
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        cleanupOutdatedCaches: true
      }
    })
  ],
  build: {
    chunkSizeWarningLimit: 1200
  },
  server: {
    host: '0.0.0.0',
    allowedHosts: true
  }
});
