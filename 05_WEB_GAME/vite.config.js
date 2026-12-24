import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function dedupeManifestLinkPlugin() {
  const dedupe = (html) => {
    let seen = false;
    return html.replace(/<link\s+rel=["']manifest["'][^>]*>\s*/gi, (match) => {
      if (seen) return '';
      seen = true;
      return match;
    });
  };
  return {
    name: 'dedupe-manifest-link',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler: dedupe,
    },
    generateBundle(_, bundle) {
      const htmlAsset = bundle['index.html'];
      if (htmlAsset && typeof htmlAsset.source === 'string') {
        htmlAsset.source = dedupe(htmlAsset.source);
      }
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeManifestIcons: false,
      manifest: {
        name: 'PROJECT NOVA',
        short_name: 'PROJECT NOVA',
        description: '3D Horizontal Arcade Sci-Fi Space Shooter built with Three.js',
        start_url: '/',
        scope: '/',
        display: 'fullscreen',
        orientation: 'landscape',
        theme_color: '#050a14',
        background_color: '#050a14',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        globIgnores: ['assets/icons/**'],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024, // 10 MB for Three.js bundle & 3D assets
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/assets/models/') && url.pathname.endsWith('.glb'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'project-nova-glb-models-v1',
              expiration: {
                maxEntries: 40,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-stylesheets',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
    dedupeManifestLinkPlugin(),
  ],
  server: {
    port: 5173,
    open: false,
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'esnext',
  },
});
