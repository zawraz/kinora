import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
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
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // Alphabets that neither Polish nor English uses: loaded only if a name needs them.
        globIgnores: ['**/archivo*vietnamese*', 'push.js'],
        // Shows notifications and opens them.
        importScripts: ['push.js'],
      },
    }),
  ],
})
