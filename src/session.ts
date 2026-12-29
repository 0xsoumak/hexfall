// The current round as this browser sees it: our own simulated world, plus
// everyone else's reported positions. Changes every frame, so not in the store.
import { Vector3 } from 'three'
import { FLOOR_COUNT, PLAYER_HEIGHT, SPAWN_HEIGHT } from './game/config'
import type { PlayerState, TileUpdate } from './game/protocol'
import { createWorld, floorY, type Spawn } from './game/world'

export const world = createWorld()

/** The world time to draw this frame. */
export const renderTime = { current: 0 }

/** The spot the camera watches: us, or someone still playing once we are out. */
export const focus = new Vector3(0, SPAWN_HEIGHT, 0)

/** Floors above the watched player are hidden, or they would block the camera. */
export const isFloorVisible = (floor: number) => floorY(floor) <= focus.y + PLAYER_HEIGHT

export function topVisibleFloor() {
  let floor = 0
  while (floor < FLOOR_COUNT - 1 && !isFloorVisible(floor)) floor++
  return floor
}

/** Is something at this height still on a floor that is hidden from us? */
export function isAboveView(y: number) {
  const floor = topVisibleFloor()
  return floor > 0 && y > floorY(floor - 1) - 0.1
}

/** How to draw one player this frame. */
export type View = {
  position: Vector3
  facing: number
  time: number // the round time this view shows
  landedAt: number | null
  landingSpeed: number
  slammedAt: number | null
}
export const views = new Map<string, View>()

/** Our own position at the last two steps, for blending. */
export const previous = new Vector3()
export const current = new Vector3()

/** When we may next haunt a tile, in round time. */
export const ghost = { readyAt: 0 }

// --- Shared clock ---

const clock = { offset: 0, startsAt: 0 }
let samples: { roundTrip: number; offset: number }[] = []

/** Estimate the server's clock from a ping, trusting the fastest recent one. */
export function syncClock(sent: number, serverNow: number) {
  const received = performance.now()
  const sample = { roundTrip: received - sent, offset: serverNow - (sent + received) / 2 }
  samples = [...samples.slice(-9), sample]
  clock.offset = samples.reduce((a, b) => (b.roundTrip < a.roundTrip ? b : a)).offset
}

export function resetClock() {
  samples = []
}

/** Seconds since the round started, the same for everyone. Negative in the countdown. */
export const roundTime = () => (performance.now() + clock.offset - clock.startsAt) / 1000

// --- Other players ---

// We draw others slightly in the past, so there is nearly always a newer
// position to move towards, even when messages arrive unevenly. The longer
// messages take to travel, the further back that has to be.
const BASE_DELAY = 0.12
let remoteDelay = BASE_DELAY

/** Seconds a message typically takes to the server and back. */
function typicalRoundTrip() {
  const sorted = samples.map((s) => s.roundTrip).sort((a, b) => a - b)
  return (sorted[Math.floor(sorted.length / 2)] ?? 0) / 1000
}
const snapshots = new Map<string, PlayerState[]>()

export function addSnapshot(id: string, state: PlayerState) {
  const list = snapshots.get(id)
  if (!list || state.t <= list[list.length - 1].t) return
  list.push(state)
  if (list.length > 20) list.shift()
}

export function updateRemoteViews() {
  // Adjust gradually, or everyone would visibly hop whenever it changes.
  const wanted = BASE_DELAY + Math.min(0.3, typicalRoundTrip())
  remoteDelay += (wanted - remoteDelay) * 0.02
  const time = roundTime() - remoteDelay
  for (const [id, list] of snapshots) {
    // Find the snapshots either side of `time`, dropping older ones.
    while (list.length > 2 && list[1].t <= time) list.shift()
    const a = list[0]
    const b = list[1] ?? a
    const blend = b.t > a.t ? Math.min(1, Math.max(0, (time - a.t) / (b.t - a.t))) : 0

    const view = views.get(id)!
    view.position.set(a.x + (b.x - a.x) * blend, a.y + (b.y - a.y) * blend, a.z + (b.z - a.z) * blend)
    view.facing = b.facing
    view.time = time
    view.landedAt = b.landedAt
    view.landingSpeed = b.landingSpeed
    view.slammedAt = b.slammedAt
  }
}

// --- Rounds ---

export function updateTiles(updates: TileUpdate[]) {
  for (const [key, wear, fellAt] of updates) Object.assign(world.tiles.get(key)!, { wear, fellAt })
}

export function beginRound(
  myId: string,
  startsAt: number,
  spawns: Record<string, Spawn>,
  tiles: TileUpdate[],
) {
  clock.startsAt = startsAt
  Object.assign(world, createWorld(spawns[myId]))
  updateTiles(tiles)
  renderTime.current = 0
  ghost.readyAt = 0
  current.set(world.player.x, world.player.y, world.player.z)
  previous.copy(current)

  views.clear()
  snapshots.clear()
  for (const [id, { x, z }] of Object.entries(spawns)) {
    const facing = Math.atan2(-x, -z)
    const landing = { landedAt: null, landingSpeed: 0, slammedAt: null }
    views.set(id, { position: new Vector3(x, SPAWN_HEIGHT, z), facing, time: 0, ...landing })
    if (id !== myId) snapshots.set(id, [{ t: 0, x, y: SPAWN_HEIGHT, z, facing, ...landing }])
  }
}
