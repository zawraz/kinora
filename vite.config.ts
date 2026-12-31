import { execSync } from 'node:child_process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import app from './package.json' with { type: 'json' }
import { versionName } from './src/lib/versionName.ts'

/** The commit the app is built from, or null for production. Netlify says both; on a computer, Git does. */
function commitOf(mode: string): string | null {
  const { CONTEXT, COMMIT_REF } = loadEnv(mode, '.', ['CONTEXT', 'COMMIT_REF'])
  return CONTEXT === 'production' ? null : COMMIT_REF || execSync('git rev-parse HEAD').toString().trim()
}

export default defineConfig(({ mode }) => ({
  define: { __VERSION__: JSON.stringify(versionName(app.version, commitOf(mode))) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icon.svg', 'icon-maskable.svg', 'icon-192.png', 'badge.png'],
      manifest: {
        name: 'Kinora',
        short_name: 'Kinora',
        description: 'Workout tracker',
        lang: 'en',
        theme_color: '#bdbab3',
        background_color: '#bdbab3',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The new version takes over at once, and src/main.tsx reloads the page when nothing would be lost.
        // The plugin sets both only when it registers the service worker itself; without them an open app keeps the old version.
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // Alphabets that neither Polish nor English uses: loaded only if a name needs them.
        globIgnores: ['**/archivo*vietnamese*', 'push.js'],
        // Shows notifications and opens them.
        importScripts: ['push.js'],
      },
    }),
  ],
}))
