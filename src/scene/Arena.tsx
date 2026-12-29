import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, Matrix4, type InstancedMesh } from 'three'
import {
  FLOOR_COUNT,
  TILE_FALL_AT,
  TILE_FALL_TIME,
  TILE_GAP,
  TILE_HEIGHT,
  TILE_RED_AT,
  TILE_SIZE,
  TILE_YELLOW_AT,
} from '../game/config'
import { hexToWorld } from '../game/hex'
import { floorY, type Tile } from '../game/world'
import { isFloorVisible, renderTime, world } from '../session'

// One palette per floor. Neighbouring hexes always get different shades.
const PALETTES = [
  ['#4cc9f0', '#4895ef', '#4361ee'],
  ['#c77dff', '#9d4edd', '#7b2cbf'],
  ['#80ed99', '#57cc99', '#38a3a5'],
  ['#ffc8dd', '#ffafcc', '#f28fb5'],
].map((shades) => shades.map((c) => new Color(c)))
const YELLOW = new Color('#ffb703')
const RED = new Color('#e63946')

const SHAKE_SIZE = 0.05
const SHAKE_SPEED = 60
const FALL_GRAVITY = 25

// Reused every frame, so we don't create garbage.
const matrix = new Matrix4()
const color = new Color()

/** Work out how a tile looks right now, writing to `matrix` and `color`. */
function drawTile(tile: Tile, time: number, floorScale: number) {
  let { x, z } = hexToWorld(tile, TILE_SIZE)
  let y = floorY(tile.floor) - TILE_HEIGHT / 2 // puts the top surface at floorY
  let scale = floorScale
  color.copy(PALETTES[tile.floor % PALETTES.length][(((tile.q - tile.r) % 3) + 3) % 3])

  if (tile.wear >= TILE_RED_AT) color.copy(RED)
  else if (tile.wear >= TILE_YELLOW_AT) color.copy(YELLOW)

  if (tile.fellAt !== null) {
    // Drop and shrink away.
    const falling = Math.max(0, time - tile.fellAt)
    y -= 0.5 * FALL_GRAVITY * falling * falling
    scale *= Math.max(0, 1 - falling / TILE_FALL_TIME)
  } else if (tile.wear > TILE_RED_AT) {
    // Shake harder as the drop gets closer.
    const danger = (tile.wear - TILE_RED_AT) / (TILE_FALL_AT - TILE_RED_AT)
    x += Math.sin(time * SHAKE_SPEED) * SHAKE_SIZE * danger
    z += Math.cos(time * SHAKE_SPEED * 1.3) * SHAKE_SIZE * danger
  }

  matrix.makeScale(scale, scale, scale).setPosition(x, y, z)
}

export function Arena() {
  const mesh = useRef<InstancedMesh>(null!)
  const floorScales = useRef<number[]>(Array(FLOOR_COUNT).fill(1))

  // One mesh, many copies: each tile is just a matrix and a colour.
  useFrame((_, delta) => {
    // Shrink hidden floors away instead of blinking them out.
    floorScales.current.forEach((scale, floor) => {
      const target = isFloorVisible(floor) ? 1 : 0
      floorScales.current[floor] = scale + (target - scale) * (1 - Math.exp(-15 * delta))
    })

    let i = 0
    for (const tile of world.tiles.values()) {
      drawTile(tile, renderTime.current, floorScales.current[tile.floor])
      mesh.current.setMatrixAt(i, matrix)
      mesh.current.setColorAt(i, color)
      i++
    }
    mesh.current.instanceMatrix.needsUpdate = true
    mesh.current.instanceColor!.needsUpdate = true
  })

  const radius = TILE_SIZE - TILE_GAP / 2
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, world.tiles.size]}
      castShadow
      receiveShadow
      frustumCulled={false} // tiles move, so Three's cached bounds would be wrong
    >
      <cylinderGeometry args={[radius, radius, TILE_HEIGHT, 6]} />
      <meshStandardMaterial flatShading />
    </instancedMesh>
  )
}
