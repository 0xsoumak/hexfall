// Decides what a bot wants to do. It returns the same Input a keyboard does,
// so bots follow exactly the same rules as people.
import { SLAM_WEAR, TILE_FALL_AT, TILE_SIZE, TILE_STAGE } from '../src/game/config.ts'
import { hexToWorld } from '../src/game/hex.ts'
import type { Star } from '../src/game/protocol.ts'
import { floorY, tileKey, wearSpeed, type Input, type Tile, type World } from '../src/game/world.ts'

export type Brain = {
  target: Tile | null // where it is heading
  nextThink: number // round time of its next decision
  patience: number // how much wear it puts up with before moving on
  jump: boolean
  slam: boolean // slam at the top of this jump
  star: number // the last star it noticed
  chasing: boolean // and whether it wants it
}

type Point = { x: number; y: number; z: number }

const random = (min: number, max: number) => min + Math.random() * (max - min)
const newPatience = () => random(0.2, 0.85) * TILE_FALL_AT

export const createBrain = (): Brain => ({ target: null, nextThink: 0, patience: newPatience(), jump: false, slam: false, star: 0, chasing: false })

export function botInput(brain: Brain, world: World, others: Point[], stars: (Star | null)[]): Input {
  // Thinking only a few times a second gives bots a human reaction time.
  if (world.time >= brain.nextThink) {
    brain.nextThink = world.time + random(0.15, 0.45)
    think(brain, world, others, stars)
  }

  const jump = brain.jump
  brain.jump = false
  const slam = brain.slam && !world.player.grounded && world.player.vy < 1
  if (slam) brain.slam = false
  if (!brain.target) return { x: 0, z: 0, jump, slam }
  const { x, z } = hexToWorld(brain.target, TILE_SIZE)
  const dx = x - world.player.x
  const dz = z - world.player.z
  return Math.hypot(dx, dz) < 0.3 ? { x: 0, z: 0, jump, slam } : { x: dx, z: dz, jump, slam }
}

function think(brain: Brain, world: World, others: Point[], stars: (Star | null)[]) {
  const p = world.player
  const { target } = brain

  if (!p.grounded) {
    // Falling past the target: steer for the closest tile below instead.
    const reachable = target && target.fellAt === null && floorY(target.floor) <= p.y
    if (p.vy < 0 && !reachable) brain.target = closestBelow(world)
    return
  }

  const tile = world.tiles.get(p.tile!)!
  const onTheWay = target && target !== tile && target.floor === tile.floor && target.fellAt === null
  if (onTheWay) return

  // Go for the star here, unless it doesn't feel like this one.
  const star = stars[tile.floor]
  if (star && star.id !== brain.star) {
    brain.star = star.id
    brain.chasing = Math.random() < 0.6
  }
  if (star && brain.chasing) {
    const goal = world.tiles.get(star.tile)!
    if (goal === tile) {
      brain.target = tile
      return
    }
    const step = closer(tilesAt(world, tile, 1), tile, goal)
    const leap = step ? null : closer(tilesAt(world, tile, 2), tile, goal)
    if (step || leap) {
      brain.target = step ?? leap
      brain.jump = leap !== null
      return
    }
  }

  // Now and then, slam next to someone, but not when it would drop us too.
  const near = others.some((o) => Math.abs(o.y - p.y) < 1 && Math.hypot(o.x - p.x, o.z - p.z) < 2.5)
  if (near && p.slamsLeft > 0 && tile.wear < TILE_FALL_AT - SLAM_WEAR * 1.5 && Math.random() < 0.04) {
    brain.target = tile
    brain.jump = true
    brain.slam = true
    return
  }

  // Happy here? Mostly stay, sometimes wander or hop.
  const secondsLeft = (TILE_FALL_AT - tile.wear) / wearSpeed(world.time)
  if (tile.wear < brain.patience && secondsLeft > 1 && Math.random() > 0.1) {
    brain.target = tile
    brain.jump = Math.random() < 0.03
    return
  }

  brain.patience = newPatience()
  const next = best(world, tilesAt(world, tile, 1))
  if (next) {
    brain.target = next
    return
  }
  // Nothing next door, so jump a gap if there is something to land on.
  const far = best(world, tilesAt(world, tile, 2))
  brain.target = far ?? tile
  brain.jump = far !== null
}

const hexDistance = (a: Tile, b: Tile) =>
  Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r))

/** The option that gets nearest to the goal, avoiding worn tiles where it can. */
function closer(options: Tile[], from: Tile, goal: Tile): Tile | null {
  const cost = (t: Tile) => hexDistance(t, goal) + (t.wear / TILE_FALL_AT) * 0.9
  const nearer = options.filter((t) => hexDistance(t, goal) < hexDistance(from, goal))
  return nearer.sort((a, b) => cost(a) - cost(b))[0] ?? null
}

/** Standing tiles exactly `distance` steps away on the same floor. */
function tilesAt(world: World, from: Tile, distance: number): Tile[] {
  const found: Tile[] = []
  for (let q = -distance; q <= distance; q++) {
    for (let r = -distance; r <= distance; r++) {
      if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) !== distance) continue
      const tile = world.tiles.get(tileKey(from.floor, { q: from.q + q, r: from.r + r }))
      if (tile && tile.fellAt === null) found.push(tile)
    }
  }
  return found
}

/** Prefer fresh tiles with plenty of floor around them, with some whim. */
function best(world: World, tiles: Tile[]): Tile | null {
  let winner: Tile | null = null
  let highest = -Infinity
  for (const tile of tiles) {
    const score = tilesAt(world, tile, 1).length - (tile.wear / TILE_STAGE) * 5 + random(0, 6)
    if (score > highest) {
      highest = score
      winner = tile
    }
  }
  return winner
}

function closestBelow(world: World): Tile | null {
  const p = world.player
  let closest: Tile | null = null
  let lowest = Infinity
  for (const tile of world.tiles.values()) {
    const drop = p.y - floorY(tile.floor)
    if (tile.fellAt !== null || drop < 0) continue
    const { x, z } = hexToWorld(tile, TILE_SIZE)
    // Counting the drop too makes it prefer the next floor down.
    const cost = Math.hypot(x - p.x, z - p.z) + drop
    if (cost < lowest) {
      lowest = cost
      closest = tile
    }
  }
  return closest
}
