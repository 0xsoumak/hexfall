import {
  FLOOR_COUNT,
  STAR_DROP_TIME,
  STAR_REACH,
  STAR_SLAM_CHANCE,
  TILE_RED_AT,
  TILE_SIZE,
} from '../src/game/config.ts'
import { hexToWorld } from '../src/game/hex.ts'
import type { Star } from '../src/game/protocol.ts'
import { floorY, type Tile } from '../src/game/world.ts'

type Point = { x: number; y: number; z: number }

/** At most one star per floor. nextAt says when each floor may get another. */
export type Stars = { onFloor: (Star | null)[]; nextAt: number[] }

export const createStars = (): Stars => ({
  onFloor: Array(FLOOR_COUNT).fill(null),
  nextAt: Array(FLOOR_COUNT).fill(2),
})

let nextId = 1
const FAIR_DISTANCE = 4 // metres; try not to drop a star right on someone

/** Drop a star on a random healthy tile of a floor, if it has any tiles left. */
export function dropStar(tiles: Map<string, Tile>, floor: number, time: number, players: Point[]): Star | null {
  const standing = [...tiles].filter(([, t]) => t.floor === floor && t.fellAt === null)
  const healthy = standing.filter(([, t]) => t.wear < TILE_RED_AT)
  const choices = healthy.length ? healthy : standing
  if (!choices.length) return null

  let pick = choices[0]
  for (let attempt = 0; attempt < 10; attempt++) {
    pick = choices[Math.floor(Math.random() * choices.length)]
    const { x, z } = hexToWorld(pick[1], TILE_SIZE)
    if (players.every((p) => Math.hypot(p.x - x, p.z - z) >= FAIR_DISTANCE)) break
  }
  return { id: nextId++, tile: pick[0], landsAt: time + STAR_DROP_TIME, slam: Math.random() < STAR_SLAM_CHANCE }
}

export function canReach(star: Star, tile: Tile, time: number, p: Point) {
  const { x, z } = hexToWorld(tile, TILE_SIZE)
  const height = p.y - floorY(tile.floor)
  return time >= star.landsAt && height > -0.3 && height < 2 && Math.hypot(p.x - x, p.z - z) < STAR_REACH
}
