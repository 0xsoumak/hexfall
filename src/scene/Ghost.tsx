import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import type { Mesh, MeshBasicMaterial, Ray } from 'three'
import { FLOOR_COUNT, HAUNT_COOLDOWN, TILE_SIZE } from '../game/config'
import { hexToWorld, worldToHex } from '../game/hex'
import { floorY, tileKey } from '../game/world'
import { send } from '../net'
import { ghost, isFloorVisible, roundTime, world } from '../session'
import { useGame } from '../store'

/** The first standing tile a ray hits. Looking it up on the grid beats testing 1,700 meshes. */
function tileUnder({ origin, direction }: Ray): string | null {
  for (let floor = 0; floor < FLOOR_COUNT; floor++) {
    if (!isFloorVisible(floor)) continue
    const distance = (floorY(floor) - origin.y) / direction.y
    if (distance <= 0) continue
    const x = origin.x + direction.x * distance
    const z = origin.z + direction.z * distance
    const key = tileKey(floor, worldToHex(x, z, TILE_SIZE))
    if (world.tiles.get(key)?.fellAt === null) return key // else look through the hole
  }
  return null
}

/** Lets players who are out pick a tile to wear down. */
export function Ghost() {
  const watching = useGame(
    ({ room, myId }) =>
      room?.phase === 'playing' && !room.players.some((p) => p.id === myId && p.alive),
  )
  return watching ? <TilePicker /> : null
}

function TilePicker() {
  const outline = useRef<Mesh>(null!)
  const hovered = useRef<string | null>(null)

  useFrame(({ raycaster, pointer, camera }) => {
    raycaster.setFromCamera(pointer, camera)
    hovered.current = tileUnder(raycaster.ray)
    outline.current.visible = hovered.current !== null
    if (!hovered.current) return

    const tile = world.tiles.get(hovered.current)!
    const { x, z } = hexToWorld(tile, TILE_SIZE)
    outline.current.position.set(x, floorY(tile.floor) + 0.04, z)
    const ready = roundTime() >= ghost.readyAt
    ;(outline.current.material as MeshBasicMaterial).opacity = ready ? 1 : 0.25
  })

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || !hovered.current || roundTime() < ghost.readyAt) return
      ghost.readyAt = roundTime() + HAUNT_COOLDOWN
      send({ type: 'haunt', tile: hovered.current })
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [])

  return (
    <mesh ref={outline} rotation-x={-Math.PI / 2} visible={false}>
      <ringGeometry args={[TILE_SIZE * 0.8, TILE_SIZE * 0.97, 6, 1, Math.PI / 6]} />
      <meshBasicMaterial color="white" transparent depthWrite={false} />
    </mesh>
  )
}

/** Text rising from tiles that were just haunted or had their star taken. */
export function Popups() {
  const popups = useGame((s) => s.popups)
  return popups.map(({ id, kind, tile: key, text }) => {
    const tile = world.tiles.get(key)!
    if (!isFloorVisible(tile.floor)) return null
    const { x, z } = hexToWorld(tile, TILE_SIZE)
    return (
      <Html key={id} center position={[x, floorY(tile.floor) + 0.5, z]} zIndexRange={[10, 0]}>
        <div className={`popup ${kind}`}>{text}</div>
      </Html>
    )
  })
}
