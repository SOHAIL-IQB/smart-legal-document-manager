/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs'
import path from 'node:path'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Vite: https://vite.dev/config/ · Tailwind CSS v4: https://tailwindcss.com/docs/installation/using-vite
// shadcn alias: https://ui.shadcn.com/docs/installation/vite

// The quality bar's numbers (CONSTRAINTS.md), kept in one file that CI's bundle budget also reads.
const quality = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'quality.json'), 'utf8')) as {
  coverage: { statements: number; branches: number; functions: number; lines: number }
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    // Same origin in development: the httpOnly session cookie, the CSRF header and every response
    // header (X-Request-ID, Content-Disposition) work without loosening the API's CORS.
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
    // https://vitest.dev/guide/coverage: the app's own code, not tests, generated types or the entry.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/api/schema.d.ts', 'src/main.tsx', 'src/vite-env.d.ts'],
      reporter: ['text-summary', 'text'],
      // https://vitest.dev/config/coverage#coverage-thresholds: the run fails below any of them.
      thresholds: quality.coverage,
    },
  },
})
