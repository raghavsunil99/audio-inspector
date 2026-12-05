import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const backend = 'http://127.0.0.1:8765'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    fs: { allow: ['..'] }, // shared engine lives in ../engine
    proxy: {
      '/api': backend,
      '/ws': { target: backend, ws: true },
    },
  },
})
