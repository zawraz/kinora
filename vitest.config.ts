import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

/** The long screen tests take a few seconds, and more on a busy computer. */
const testTimeout = 15_000

export default defineConfig({
  plugins: [react()],
  define: { __VERSION__: JSON.stringify('1.2.3') },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'app',
          testTimeout,
          include: ['src/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['./src/test/setup.ts'],
          css: false,
          // Tests never reach a real backend, whatever .env.local points at.
          env: { VITE_CONVEX_URL: '' },
        },
      },
      {
        // The server's functions, run by convex-test in the runtime Convex uses.
        test: {
          name: 'convex',
          testTimeout,
          include: ['convex/**/*.test.ts'],
          environment: 'edge-runtime',
          // Convex Auth checks the issuer of its tokens against it.
          env: { CONVEX_CLOUD_URL: 'https://test.convex.cloud' },
          server: { deps: { inline: ['convex-test'] } },
        },
      },
    ],
  },
})
