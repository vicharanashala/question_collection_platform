import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { VitePWA } from 'vite-plugin-pwa'
import { i18nPendingCheck } from './vite-plugins/i18nPendingCheck'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const rawAnveshanToggle = env.VITE_IS_ENABLED_ANVESHAN?.trim().toLowerCase()
  if (rawAnveshanToggle && rawAnveshanToggle !== 'true' && rawAnveshanToggle !== 'false') {
    throw new Error(
      `Invalid VITE_IS_ENABLED_ANVESHAN value "${env.VITE_IS_ENABLED_ANVESHAN}" — expected "true" or "false".`,
    )
  }
  const apiBase = env.VITE_API_BASE_URL || '/api/v1'
  const isStaging = env.VITE_APP_ENV === 'staging'
  const appName = isStaging ? 'AnnaDatha-Staging' : 'AnnaDatha'

  return {
    plugins: [
      react(),
      // Dev server only. Set I18N_PENDING_CHECK=false to turn the translation warning off.
      env.I18N_PENDING_CHECK !== 'false' &&
        i18nPendingCheck({ repoRoot: fileURLToPath(new URL('..', import.meta.url)) }),
      VitePWA({
        registerType: "autoUpdate",
        includeAssets: [
          'favicon.ico',
          'favicon-16x16.png',
          'favicon-32x32.png',
          'apple-touch-icon-180x180.png',
          'logo-192x192.png',
          'android-chrome-512x512.png',
          'maskable-icon.svg',
        ],
        workbox: {
          // The entry bundle carries every language's translations (src/i18n/resources.ts, ~2.2 MB),
          // which exceeds Workbox's 2 MiB default and would fail the build. Raised so it is still
          // precached for offline use; lazy-loading languages would let this come back down.
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          // The Zoho support-ticket page is a standalone static HTML file, not a React route —
          // never answer its navigations with the SPA shell. API URLs opened directly in a tab
          // (for example signed media links) must also reach the server, not the SPA shell.
          navigateFallbackDenylist: [/^\/raise-ticket\.html/, /^\/api\//],
        },
        manifest: {
          id: '/',
          name: appName,
          short_name: appName,
          description: isStaging
            ? 'AnnaDatha staging — a question collection platform for Indian farmers'
            : 'AnnaDatha — a question collection platform for Indian farmers',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          theme_color: '#006239',
          background_color: '#ffffff',
          icons: [
            {
              src: 'icon-192x192.png',
              sizes: '192x192',
              type: 'image/png'
            },
            {
              src: 'icon-512x512.png',
              sizes: '512x512',
              type: 'image/png'
            },
            {
              src: 'maskable-icon.svg',
              sizes: '512x512',
              type: 'image/svg+xml',
              purpose: 'any maskable'
            }
          ]
        }
      })
    ],

    // ─── Static assets ─────────────────────────────────────────────────────────
    // Served as-is at "/" (e.g. web/assets/Crops/1.svg → /Crops/1.svg).
    publicDir: 'assets',

    // ─── Aliases ───────────────────────────────────────────────────────────────
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },

    // ─── Dev server ────────────────────────────────────────────────────────────
    server: {
      port: 5173,
      proxy: {
        [apiBase]: {
          target: 'http://localhost:3000',
          changeOrigin: true,
        },
      },
    },

    // ─── Production build ──────────────────────────────────────────────────────
    build: {
      chunkSizeWarningLimit: 600,
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react/')) return 'vendor-react'
            if (id.includes('node_modules/recharts/')) return 'vendor-charts'
            if (id.includes('node_modules/date-fns/')) return 'vendor-date-fns'
            if (id.includes('node_modules/lucide-react')) return 'vendor-icons'
            if (id.includes('node_modules/@radix-ui/')) return 'vendor-radix'
            if (
              id.includes('node_modules/class-variance-authority') ||
              id.includes('node_modules/clsx') ||
              id.includes('node_modules/tailwind-merge') ||
              id.includes('node_modules/sonner')
            ) {
              return 'vendor-ui'
            }
            if (id.includes('node_modules/react-router-dom')) return 'vendor-router'
          },
          chunkFileNames: 'assets/[name]-[hash].js',
          entryFileNames: 'assets/[name]-[hash].js',
        },
      },
    },

    // ─── Optimise deps ─────────────────────────────────────────────────────────
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-router-dom',
        'lucide-react',
        'recharts',
        'class-variance-authority',
        'clsx',
        'tailwind-merge',
        'sonner',
      ],
    },
  }
})
