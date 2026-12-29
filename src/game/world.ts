// The whole game simulation. No React or Three.js in here, so the same code
// can run on a server later.
import {
  COYOTE_TIME,
  FLOOR_COUNT,
  FLOOR_GROWTH,
  FLOOR_RADIUS,
  FLOOR_SPACING,
  GRAVITY,
  JUMP_BUFFER,
  JUMP_SPEED,
  KILL_Y,
  MOVE_RESPONSE,
  MOVE_SPEED,
  OUTLAST_POINTS,
  POINTS_PER_SECOND,
  SLAMS_PER_ROUND,
  SLAM_SPEED,
  SPAWN_HEIGHT,
  STAR_POINTS,
  TILE_SIZE,
  WEAR_DOUBLES_EVERY,
  WIN_POINTS,
} from './config.ts'
import { hexDisc, hexKey, worldToHex, type Hex } from './hex.ts'

/** What a player wants to do this tick. x and z are a direction of any length. */
export type Input = { x: number; z: number; jump: boolean; slam: boolean }

export type Player = {
  // Position of the feet.
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  facing: number // radians around the y axis
  grounded: boolean
  tile: string | null // key of the last tile touched
  coyote: number // seconds left in which a jump is still allowed
  jumpBuffer: number // seconds left before a jump press is forgotten
  landedAt: number | null // world time of the last landing
  landingSpeed: number
  slamsLeft: number
  slamming: boolean // on the way down
  slammedAt: number | null // world time of the last slam's impact
  eliminatedAt: number | null // world time they fell out
}

export type Tile = Hex & {
  floor: number // 0 is the top
  wear: number // see TILE_FALL_AT
  fellAt: number | null // world time it dropped
}

export type World = {
  time: number // seconds since the round started
  tiles: Map<string, Tile> // keyed by tileKey
  player: Player
}

/** Where a player starts a round. */
export type Spawn = { x: number; z: number }

export const tileKey = (floor: number, hex: Hex) => `${floor}:${hexKey(hex)}`

/** Height of a floor's top surface. */
export const floorY = (floor: number) => -floor * FLOOR_SPACING

/** Without a spawn point, you are only watching. */
function spawnPlayer(spawn?: Spawn): Player {
  return {
    x: spawn?.x ?? 0,
    y: SPAWN_HEIGHT,
    z: spawn?.z ?? 0,
    vx: 0,
    vy: 0,
    vz: 0,
    facing: spawn ? Math.atan2(-spawn.x, -spawn.z) : 0, // towards the centre
    grounded: false,
    tile: null,
    coyote: 0,
    jumpBuffer: 0,
    landedAt: null,
    landingSpeed: 0,
    slamsLeft: SLAMS_PER_ROUND,
    slamming: false,
    slammedAt: null,
    eliminatedAt: spawn ? null : 0,
  }
}

export function createWorld(spawn?: Spawn): World {
  const tiles = new Map<string, Tile>()
  for (let floor = 0; floor < FLOOR_COUNT; floor++) {
    for (const hex of hexDisc(FLOOR_RADIUS + floor * FLOOR_GROWTH)) {
      tiles.set(tileKey(floor, hex), { ...hex, floor, wear: 0, fellAt: null })
    }
  }
  return { time: 0, tiles, player: spawnPlayer(spawn) }
}

/** How fast tiles wear at this point in the round. Speeding up means rounds always end. */
export const wearSpeed = (time: number) => 2 ** (time / WEAR_DOUBLES_EVERY)

/** What a round is worth to someone who survived this long. */
export const roundPoints = (time: number, outlasted: number, stars: number, won: boolean) =>
  Math.floor(time * POINTS_PER_SECOND) + outlasted * OUTLAST_POINTS + stars * STAR_POINTS + (won ? WIN_POINTS : 0)

/** Move the player by dt seconds. The server decides when tiles wear out and fall. */
export function step(world: World, input: Input, dt: number) {
  world.time += dt
  const p = world.player
  if (p.eliminatedAt !== null) return

  // Horizontal: ease velocity towards what the input asks for.
  // Dividing by the length stops diagonals from being faster.
  const length = Math.hypot(input.x, input.z) || 1
  const ease = 1 - Math.exp(-MOVE_RESPONSE * dt)
  const speed = p.slamming ? 0 : MOVE_SPEED // a slam goes straight down
  p.vx += ((input.x / length) * speed - p.vx) * ease
  p.vz += ((input.z / length) * speed - p.vz) * ease
  if (input.x || input.z) p.facing = Math.atan2(input.x, input.z)
  p.x += p.vx * dt
  p.z += p.vz * dt

  // Vertical: jump, then fall. Both timers must be running, so a press slightly
  // early or slightly late still counts.
  p.coyote = p.grounded ? COYOTE_TIME : Math.max(0, p.coyote - dt)
  p.jumpBuffer = input.jump ? JUMP_BUFFER : Math.max(0, p.jumpBuffer - dt)
  if (p.coyote > 0 && p.jumpBuffer > 0) {
    p.vy = JUMP_SPEED
    // Use both up, or the next tick would jump again in mid-air.
    p.coyote = 0
    p.jumpBuffer = 0
  }
  if (input.slam && !p.grounded && !p.slamming && p.slamsLeft > 0) {
    p.slamming = true
    p.vy = -SLAM_SPEED
    p.coyote = 0 // no jumping out of it
  }
  p.vy -= GRAVITY * dt
  const oldY = p.y
  p.y += p.vy * dt

  // Land only when the feet cross a floor's surface from above.
  const wasGrounded = p.grounded
  p.grounded = false
  const hex = worldToHex(p.x, p.z, TILE_SIZE)
  for (let floor = 0; floor < FLOOR_COUNT; floor++) {
    const surface = floorY(floor)
    if (oldY < surface || p.y > surface) continue
    const key = tileKey(floor, hex)
    const tile = world.tiles.get(key)
    if (!tile || tile.fellAt !== null) continue
    if (!wasGrounded) {
      p.landedAt = world.time
      p.landingSpeed = -p.vy
    }
    if (p.slamming) {
      // Used up on impact. The server does the damage.
      p.slamming = false
      p.slamsLeft--
      p.slammedAt = world.time
    }
    p.grounded = true
    p.tile = key
    p.y = surface
    p.vy = 0
    break
  }

  if (p.y < KILL_Y) p.eliminatedAt = world.time
}
