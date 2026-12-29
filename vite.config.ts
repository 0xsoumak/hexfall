import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // In development Vite serves the page and forwards the WebSocket to our server.
  server: { proxy: { '/ws': { target: 'ws://localhost:3001', ws: true } } },
})
