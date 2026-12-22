import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  // One user on their own server: a single entry chunk of about 190 kB gzipped is fine.
  build: { chunkSizeWarningLimit: 650 },
  server: {
    port: 5173,
    // In production the API serves the built app itself; in dev, forward /api to it.
    proxy: {
      '/api': process.env.VITE_PROXY_TARGET ?? 'http://localhost:5080',
    },
  },
})
