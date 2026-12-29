import { DurableObject } from 'cloudflare:workers'
import type { ClientMessage } from '../src/game/protocol.ts'
import {
  checkSilentPlayers,
  createRoom,
  handleMessage,
  leave,
  reject,
  tick,
  type Client,
  type ServerRoom,
} from './rooms.ts'

type Env = { ROOMS: DurableObjectNamespace<GameRoom> }

const TICK_INTERVAL = 50 // ms
const MAX_MESSAGE = 4096 // characters
// Browsers slow hidden tabs to about one ping a minute, so be patient.
const DEAD_AFTER = 150_000 // ms

/** One room. Cloudflare runs a separate copy of this for every room code. */
export class GameRoom extends DurableObject<Env> {
  room: ServerRoom | null = null
  clients = new Set<Client>()
  timer: ReturnType<typeof setInterval> | null = null
  lastTick = 0

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.searchParams.has('create')) {
      if (this.room) return new Response('Code already in use', { status: 409 })
      this.room = createRoom(url.searchParams.get('room')!)
    }

    const { 0: browserSide, 1: socket } = new WebSocketPair()
    socket.accept()
    if (this.room) this.addClient(socket, this.room)
    else reject(socket, 'That room does not exist. Check the code, or create a new room.')
    return new Response(null, { status: 101, webSocket: browserSide })
  }

  addClient(socket: WebSocket, room: ServerRoom) {
    const client: Client = { socket, id: '', lastHeard: Date.now(), lastSeen: 0, lastEmote: 0, lastHaunt: 0 }
    this.clients.add(client)
    if (this.timer === null) {
      this.lastTick = Date.now()
      this.timer = setInterval(() => this.update(room), TICK_INTERVAL)
    }

    socket.addEventListener('message', ({ data }) => {
      if (typeof data !== 'string' || data.length > MAX_MESSAGE) return
      client.lastHeard = Date.now()
      let message: ClientMessage
      try {
        message = JSON.parse(data)
      } catch {
        return
      }
      if (message && typeof message === 'object') handleMessage(room, client, message)
    })
    socket.addEventListener('close', () => this.disconnect(room, client))
    socket.addEventListener('error', () => this.disconnect(room, client))
  }

  disconnect(room: ServerRoom, client: Client) {
    if (!this.clients.delete(client)) return
    client.socket.close()
    leave(room, client)
    if (this.clients.size > 0) return
    // Empty: forget the room and stop the clock, so it costs nothing.
    clearInterval(this.timer)
    this.timer = null
    this.room = null
  }

  update(room: ServerRoom) {
    const now = Date.now()
    tick(room, (now - this.lastTick) / 1000)
    this.lastTick = now
    checkSilentPlayers(room)
    // Drop connections that died without saying goodbye, like a closed laptop.
    for (const client of this.clients) {
      if (now - client.lastHeard > DEAD_AFTER) this.disconnect(room, client)
    }
  }
}

function randomCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ' // no I or O, they look like digits
  return Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('')
}

export default {
  /** Passes each WebSocket to its room: /ws creates one, /ws?room=ABCD joins one. */
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname !== '/ws') return new Response('Not found', { status: 404 })
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 })

    const enter = (code: string, create: boolean) => {
      const target = new URL('/ws', url)
      target.searchParams.set('room', code)
      if (create) target.searchParams.set('create', '')
      return env.ROOMS.getByName(code).fetch(new Request(target, request))
    }

    const code = url.searchParams.get('room')?.trim().toUpperCase()
    if (code !== undefined) {
      if (!/^[A-Z]{4}$/.test(code)) return new Response('Bad room code', { status: 400 })
      return enter(code, false)
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await enter(randomCode(), true)
      if (response.status !== 409) return response
    }
    return new Response('No free room code', { status: 503 })
  },
} satisfies ExportedHandler<Env>
