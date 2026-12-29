import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // In development Vite serves the page and forwards the WebSocket to Wrangler,
  // which runs server/ in the same runtime it is deployed to.
  server: { proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } } },
})
