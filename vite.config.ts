import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// GitHub Pages: https://krisna-digital.github.io/krisna-salon-os/
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? (process.env.VITE_BASE_PATH ?? '/krisna-salon-os/') : '/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined
          if (/recharts|d3-|victory-vendor|decimal\.js/.test(id)) return 'charts'
          if (/gsap|motion|lenis|framer/.test(id)) return 'motion'
          if (/@supabase|@tanstack/.test(id)) return 'data'
          if (/react|scheduler|@radix-ui|lucide/.test(id)) return 'react'
          return undefined
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
}))
