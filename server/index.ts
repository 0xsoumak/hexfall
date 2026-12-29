import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import sirv from 'sirv'
import { WebSocketServer } from 'ws'
import type { ClientMessage } from '../src/game/protocol.ts'
import { checkSilentPlayers, handleMessage, leave, tick, type Client } from './rooms.ts'

const PORT = Number(process.env.PORT ?? 3001)

// Serve the built game if there is one. In development Vite serves it instead.
const dist = fileURLToPath(new URL('../dist', import.meta.url))
const serveFiles = existsSync(dist) ? sirv(dist) : null
const http = createServer((req, res) => {
  const notFound = () => {
    res.statusCode = 404
    res.end('Not found. Run "pnpm build" first, or use "pnpm dev".')
  }
  if (serveFiles) serveFiles(req, res, notFound)
  else notFound()
})

const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 4096 })

wss.on('connection', (socket) => {
  const client: Client = { socket, id: '', room: null, lastSeen: 0, lastEmote: 0, lastHaunt: 0 }
  let responsive = true

  socket.on('message', (data) => {
    let message: ClientMessage
    try {
      message = JSON.parse(data.toString())
    } catch {
      return
    }
    if (message && typeof message === 'object') handleMessage(client, message)
  })
  socket.on('error', () => socket.terminate())

  // Drop connections that died without saying goodbye, like a closed laptop.
  socket.on('pong', () => (responsive = true))
  const heartbeat = setInterval(() => {
    if (!responsive) return socket.terminate()
    responsive = false
    socket.ping()
  }, 15_000)

  socket.on('close', () => {
    clearInterval(heartbeat)
    leave(client)
  })
})

setInterval(checkSilentPlayers, 1000)
setInterval(tick, 50)

http.listen(PORT, () => {
  console.log(`Game server on http://localhost:${PORT}`)
  for (const address of Object.values(networkInterfaces()).flat()) {
    if (address?.family === 'IPv4' && !address.internal) {
      console.log(`  on your network: http://${address.address}:${PORT}`)
    }
  }
})
