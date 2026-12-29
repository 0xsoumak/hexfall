import { randomInt } from 'node:crypto'
import type { WebSocket } from 'ws'
import {
  HAUNT_COOLDOWN,
  HAUNT_WEAR,
  LANDING_WEAR,
  SLAMS_PER_ROUND,
  SLAM_WEAR,
  STAR_INTERVAL,
  TICK,
  TILE_FALL_AT,
} from '../src/game/config.ts'
import { hexDisc } from '../src/game/hex.ts'
import {
  COLORS,
  COUNTDOWN,
  EMOTES,
  type ClientMessage,
  type PlayerState,
  type Room,
  type RoomPlayer,
  type ServerMessage,
  type Star,
  type TileUpdate,
} from '../src/game/protocol.ts'
import { createWorld, roundPoints, step, tileKey, wearSpeed, type Spawn, type Tile, type World } from '../src/game/world.ts'
import { botInput, createBrain, type Brain } from './bot.ts'
import { canReach, createStars, dropStar, type Stars } from './stars.ts'

export type Client = {
  socket: WebSocket
  id: string
  room: ServerRoom | null
  lastSeen: number // when they last reported a position
  lastEmote: number
  lastHaunt: number
}

/** What a player last reported, whether a person or a bot. */
type Footing = { tile: string | null; grounded: boolean; state: PlayerState; slamsLeft: number }

type ServerRoom = Room & {
  clients: Map<string, Client>
  bots: Map<string, { world: World; brain: Brain }> // the ones in this round
  footing: Map<string, Footing>
  startsAt: number
  spawns: Record<string, Spawn>
  tiles: Map<string, Tile>
  stars: Stars
}

const BOT_NAMES = [
  'Pixel', 'Waffles', 'Turbo', 'Noodle', 'Biscuit', 'Gizmo', 'Pickle', 'Sprocket', 'Mochi', 'Bolt', 'Tofu',
]

const SPAWN_RADIUS = 7
const EMOTE_COOLDOWN = 400 // ms
const SILENCE_LIMIT = 5000 // ms without a position before a player is out

const rooms = new Map<string, ServerRoom>()
let nextId = 1

const now = () => performance.now()
const roundTime = (room: ServerRoom) => (now() - room.startsAt) / 1000
const isNumber = (value: unknown): value is number => Number.isFinite(value)

function send(client: Client, message: ServerMessage) {
  if (client.socket.readyState === client.socket.OPEN) client.socket.send(JSON.stringify(message))
}

function broadcast(room: ServerRoom, message: ServerMessage, except?: Client) {
  for (const client of room.clients.values()) if (client !== except) send(client, message)
}

function broadcastRoom(room: ServerRoom) {
  const { code, hostId, phase, winnerId, players } = room
  broadcast(room, { type: 'room', room: { code, hostId, phase, winnerId, players } })
}

const tileUpdate = (room: ServerRoom, key: string): TileUpdate => {
  const { wear, fellAt } = room.tiles.get(key)!
  return [key, Math.round(wear * 100) / 100, fellAt]
}

function sendRound(room: ServerRoom, client: Client) {
  const { startsAt, spawns } = room
  const worn = [...room.tiles].filter(([, tile]) => tile.wear > 0)
  const tiles = worn.map(([key]) => tileUpdate(room, key))
  send(client, { type: 'round', startsAt, spawns, tiles, stars: room.stars.onFloor.filter((s) => s !== null) })
}

function createRoom(): ServerRoom {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ' // no I or O, they look like digits
  let code: string
  do code = Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join('')
  while (rooms.has(code))

  const room: ServerRoom = {
    code,
    hostId: '',
    phase: 'lobby',
    winnerId: null,
    players: [],
    clients: new Map(),
    bots: new Map(),
    footing: new Map(),
    startsAt: 0,
    spawns: {},
    tiles: new Map(),
    stars: createStars(),
  }
  rooms.set(code, room)
  return room
}

const freeColor = (room: ServerRoom) => COLORS.find((c) => !room.players.some((p) => p.color === c))

function setBots(room: ServerRoom, count: unknown) {
  if (!isNumber(count) || room.phase === 'playing') return
  const people = room.players.filter((p) => !p.bot)
  const bots = room.players.filter((p) => p.bot).slice(0, Math.max(0, count))
  room.players = [...people, ...bots]
  for (let n = bots.length; n < count; n++) {
    const color = freeColor(room)
    const name = BOT_NAMES.find((b) => !room.players.some((p) => p.name === b))
    if (!color || !name) return // full
    room.players.push({ id: String(nextId++), name, color, bot: true, alive: false, time: null, stars: 0, points: 0, total: 0 })
  }
}

function join(client: Client, name: unknown, code: unknown, bots: unknown) {
  if (client.room) return
  const reject = (message: string) => {
    send(client, { type: 'error', message })
    client.socket.close()
  }

  const room = code === null ? createRoom() : rooms.get(String(code).trim().toUpperCase())
  if (!room) return reject('That room does not exist. Check the code, or create a new room.')
  const color = freeColor(room)
  if (!color) return reject('That room is full.')

  client.id = String(nextId++)
  client.room = room
  room.clients.set(client.id, client)
  room.hostId ||= client.id
  room.players.push({
    id: client.id,
    name: String(name ?? '').trim().slice(0, 16) || 'Player',
    color,
    bot: false,
    alive: false, // joining mid-round means watching until the next one
    time: null,
    stars: 0,
    points: 0,
    total: 0,
  })

  if (code === null) setBots(room, bots)

  send(client, { type: 'joined', id: client.id })
  if (room.phase !== 'lobby') sendRound(room, client)
  broadcastRoom(room)
}

export function leave(client: Client) {
  const room = client.room
  if (!room) return
  client.room = null
  room.clients.delete(client.id)
  room.players = room.players.filter((p) => p.id !== client.id)
  if (room.clients.size === 0) {
    rooms.delete(room.code)
    return
  }
  if (room.hostId === client.id) room.hostId = [...room.clients.keys()][0]
  endRoundIfDecided(room)
  broadcastRoom(room)
}

function start(client: Client, room: ServerRoom) {
  if (client.id !== room.hostId || room.phase === 'playing') return
  room.phase = 'playing'
  room.winnerId = null
  room.startsAt = now() + COUNTDOWN * 1000
  room.tiles = createWorld().tiles
  room.stars = createStars()
  room.bots.clear()
  room.footing.clear()
  room.spawns = {}
  room.players.forEach((player, i) => {
    player.alive = true
    player.time = null
    player.stars = 0
    player.points = 0
    const angle = (i / room.players.length) * Math.PI * 2
    room.spawns[player.id] = {
      x: Math.sin(angle) * SPAWN_RADIUS,
      z: Math.cos(angle) * SPAWN_RADIUS,
    }
    if (player.bot) {
      // Each bot has its own position, but they all share the room's tiles.
      const world = { ...createWorld(room.spawns[player.id]), tiles: room.tiles }
      room.bots.set(player.id, { world, brain: createBrain() })
    }
  })
  for (const c of room.clients.values()) sendRound(room, c)
  broadcastRoom(room)
}

const outCount = (room: ServerRoom) => room.players.filter((p) => p.time !== null).length

function recordResult(room: ServerRoom, player: RoomPlayer, outlasted: number) {
  player.time = Math.max(0, roundTime(room))
  player.points = roundPoints(player.time, outlasted, player.stars, player.id === room.winnerId)
  player.total += player.points
}

function eliminate(room: ServerRoom, player: RoomPlayer) {
  player.alive = false
  recordResult(room, player, outCount(room))
  endRoundIfDecided(room)
  broadcastRoom(room)
}

/** Last one standing wins. Alone, you play until you fall. */
function endRoundIfDecided(room: ServerRoom) {
  if (room.phase !== 'playing') return
  const alive = room.players.filter((p) => p.alive)
  const startedAlone = Object.keys(room.spawns).length === 1
  // Once every person is out, don't make them watch the bots finish.
  const onlyBots = alive.every((p) => p.bot)
  if (alive.length > (startedAlone ? 0 : 1) && !onlyBots) return
  room.phase = 'over'
  if (alive.length === 1) room.winnerId = alive[0].id
  const outlasted = outCount(room)
  for (const player of alive) recordResult(room, player, outlasted)
}

function addWear(room: ServerRoom, key: string, wear: number) {
  const tile = room.tiles.get(key)!
  if (tile.fellAt !== null) return
  tile.wear += wear
  if (tile.wear >= TILE_FALL_AT) tile.fellAt = roundTime(room)
}

/** Give a player the star they are touching, if any. */
function takeStar(room: ServerRoom, id: string, footing: Footing) {
  const time = roundTime(room)
  room.stars.onFloor.forEach((star, floor) => {
    if (!star || !canReach(star, room.tiles.get(star.tile)!, time, footing.state)) return
    const player = room.players.find((p) => p.id === id)!
    player.stars++
    if (star.slam) {
      footing.slamsLeft++
      const bot = room.bots.get(id)?.world.player
      if (bot) bot.slamsLeft = Math.min(SLAMS_PER_ROUND, bot.slamsLeft + 1)
    }
    removeStar(room, star, floor, id, STAR_INTERVAL * (0.7 + Math.random() * 0.6))
    broadcastRoom(room)
  })
}

function removeStar(room: ServerRoom, star: Star, floor: number, takenBy: string | null, wait: number) {
  room.stars.onFloor[floor] = null
  room.stars.nextAt[floor] = roundTime(room) + wait
  broadcast(room, { type: 'starGone', star, takenBy })
}

/** Lose stars whose tile fell, and drop new ones on floors with players. */
function updateStars(room: ServerRoom) {
  if (room.phase !== 'playing') return
  const time = roundTime(room)
  const { onFloor, nextAt } = room.stars
  onFloor.forEach((star, floor) => {
    if (star && room.tiles.get(star.tile)!.fellAt !== null) removeStar(room, star, floor, null, 1)
  })

  const playing = room.players.flatMap((p) => (p.alive && room.footing.get(p.id)) || [])
  const occupied = new Set(playing.flatMap(({ tile }) => (tile ? room.tiles.get(tile)!.floor : [])))
  for (const floor of occupied) {
    if (onFloor[floor] || time < nextAt[floor]) continue
    const star = dropStar(room.tiles, floor, time, playing.map((f) => f.state))
    if (!star) continue
    onFloor[floor] = star
    broadcast(room, { type: 'star', star })
  }
}

/** Pass on where a player is, and wear the floor if they just landed or slammed. */
function report(room: ServerRoom, id: string, state: PlayerState, tile: string | null, grounded: boolean) {
  broadcast(room, { type: 'state', id, state }, room.clients.get(id))
  const before = room.footing.get(id)
  const footing = { tile, grounded, state, slamsLeft: before?.slamsLeft ?? SLAMS_PER_ROUND }
  room.footing.set(id, footing)
  takeStar(room, id, footing)
  if (tile === null) return

  const worn = new Set<string>()
  if (state.landedAt !== (before?.state.landedAt ?? null)) {
    addWear(room, tile, LANDING_WEAR * wearSpeed(roundTime(room)))
    worn.add(tile)
  }
  if (state.slammedAt !== (before?.state.slammedAt ?? null) && footing.slamsLeft > 0) {
    footing.slamsLeft--
    const { floor, q, r } = room.tiles.get(tile)!
    for (const offset of hexDisc(1)) {
      const key = tileKey(floor, { q: q + offset.q, r: r + offset.r })
      if (!room.tiles.has(key)) continue // past the edge
      addWear(room, key, SLAM_WEAR) // always one stage, however late in the round
      worn.add(key)
    }
  }
  if (worn.size) broadcast(room, { type: 'tiles', tiles: [...worn].map((key) => tileUpdate(room, key)) })
}

function moveBots(room: ServerRoom) {
  for (const [id, { world, brain }] of room.bots) {
    const player = room.players.find((p) => p.id === id)!
    if (!player.alive) continue
    const time = roundTime(room)
    const slammedBefore = world.player.slammedAt
    const others = room.players.flatMap((p) => (p.alive && p.id !== id && room.footing.get(p.id)?.state) || [])
    while (time - world.time >= TICK && world.player.eliminatedAt === null) {
      step(world, botInput(brain, world, others, room.stars.onFloor), TICK)
    }
    const { x, y, z, facing, landedAt, landingSpeed, slammedAt, tile, grounded, eliminatedAt } = world.player
    report(room, id, { t: world.time, x, y, z, facing, landedAt, landingSpeed, slammedAt }, tile, grounded)
    // Gloat about it, sometimes.
    if (slammedAt !== null && slammedAt !== slammedBefore && Math.random() < 0.5) {
      broadcast(room, { type: 'emote', id, emote: 1 })
    }
    if (eliminatedAt !== null) eliminate(room, player)
    if (room.phase !== 'playing') return
  }
}

/** Wear every tile someone is standing on. Two players wear it twice as fast. */
function wearTiles(room: ServerRoom, seconds: number) {
  const worn = new Set<string>()
  for (const player of room.players) {
    const footing = room.footing.get(player.id)
    if (!player.alive || !footing?.grounded || !footing.tile) continue
    addWear(room, footing.tile, seconds * wearSpeed(roundTime(room)))
    worn.add(footing.tile)
  }
  if (worn.size) broadcast(room, { type: 'tiles', tiles: [...worn].map((key) => tileUpdate(room, key)) })
}

let lastTick = now()

/** Everything the server does by itself while rounds run. */
export function tick() {
  const elapsed = (now() - lastTick) / 1000
  lastTick = now()
  for (const room of rooms.values()) {
    if (room.phase !== 'playing' || roundTime(room) < 0) continue
    moveBots(room)
    updateStars(room)
    wearTiles(room, elapsed)
  }
}

/** Stops a frozen or sleeping browser from keeping a round going forever. */
export function checkSilentPlayers() {
  for (const room of rooms.values()) {
    for (const player of room.players) {
      if (room.phase !== 'playing' || !player.alive) continue
      const client = room.clients.get(player.id)
      if (!client) continue // bots are never silent
      const lastSeen = Math.max(client.lastSeen, room.startsAt)
      if (now() - lastSeen > SILENCE_LIMIT) eliminate(room, player)
    }
  }
}

function isPlayerState(s: PlayerState | undefined): s is PlayerState {
  return (
    !!s &&
    [s.t, s.x, s.y, s.z, s.facing, s.landingSpeed].every(isNumber) &&
    (s.landedAt === null || isNumber(s.landedAt)) &&
    (s.slammedAt === null || isNumber(s.slammedAt))
  )
}

function emote(client: Client, room: ServerRoom, player: RoomPlayer | undefined, index: number) {
  if (room.phase !== 'playing' || !player?.alive || typeof index !== 'number' || !EMOTES[index]) return
  if (now() - client.lastEmote < EMOTE_COOLDOWN) return
  client.lastEmote = now()
  broadcast(room, { type: 'emote', id: client.id, emote: index })
}

function haunt(client: Client, room: ServerRoom, player: RoomPlayer | undefined, key: string) {
  if (room.phase !== 'playing' || player?.alive || roundTime(room) < 0) return
  const tile = room.tiles.get(key)
  if (!tile || tile.fellAt !== null) return
  // A little slack, since messages don't arrive perfectly evenly.
  if (now() - client.lastHaunt < HAUNT_COOLDOWN * 1000 - 200) return
  client.lastHaunt = now()
  addWear(room, key, HAUNT_WEAR)
  broadcast(room, { type: 'tiles', tiles: [tileUpdate(room, key)] })
  broadcast(room, { type: 'haunted', id: client.id, tile: key })
}

export function handleMessage(client: Client, message: ClientMessage) {
  if (message.type === 'ping') {
    if (isNumber(message.sent)) send(client, { type: 'pong', sent: message.sent, now: now() })
    return
  }
  if (message.type === 'join') return join(client, message.name, message.code, message.bots)

  const room = client.room
  if (!room) return
  if (message.type === 'start') return start(client, room)
  if (message.type === 'bots') {
    if (client.id !== room.hostId) return
    setBots(room, message.count)
    return broadcastRoom(room)
  }

  const player = room.players.find((p) => p.id === client.id)
  if (message.type === 'emote') return emote(client, room, player, message.emote)
  if (message.type === 'haunt') return haunt(client, room, player, message.tile)

  // Everything else only counts from players still in a running round.
  if (room.phase !== 'playing' || !player?.alive || roundTime(room) < 0) return

  switch (message.type) {
    case 'state': {
      const { tile } = message
      if (!isPlayerState(message.state) || (tile !== null && !room.tiles.has(tile))) return
      client.lastSeen = now()
      const { t, x, y, z, facing, landedAt, landingSpeed, slammedAt } = message.state
      const state = { t, x, y, z, facing, landedAt, landingSpeed, slammedAt }
      report(room, client.id, state, tile, message.grounded === true)
      return
    }
    case 'out':
      eliminate(room, player)
  }
}
