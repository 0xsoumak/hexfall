import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, DoubleSide, ExtrudeGeometry, Shape, type Group } from 'three'
import { STAR_DROP_TIME, TILE_SIZE } from '../game/config'
import { hexToWorld } from '../game/hex'
import type { Star } from '../game/protocol'
import { floorY } from '../game/world'
import { renderTime, topVisibleFloor, views, world } from '../session'
import { useGame } from '../store'

const GOLD = '#ffd60a'
const CYAN = '#00f5ff' // also gives back a slam
const BEAM_HEIGHT = 9
const DROP_HEIGHT = 14

const starShape = new Shape()
for (let i = 0; i < 10; i++) {
  const radius = i % 2 ? 0.24 : 0.55
  const angle = (i / 10) * Math.PI * 2
  starShape.lineTo(Math.sin(angle) * radius, Math.cos(angle) * radius)
}
const starGeometry = new ExtrudeGeometry(starShape, { depth: 0.18, bevelEnabled: false }).center()

export function Stars() {
  const playing = useGame((s) => s.room?.phase === 'playing')
  const stars = useGame((s) => s.stars)
  if (!playing) return null
  return (
    <>
      {stars.map((star) => (
        <FallingStar key={star.id} star={star} />
      ))}
      <StarArrow />
    </>
  )
}

function FallingStar({ star }: { star: Star }) {
  const group = useRef<Group>(null!)
  const body = useRef<Group>(null!)
  const color = star.slam ? CYAN : GOLD
  const tile = world.tiles.get(star.tile)!
  const { x, z } = hexToWorld(tile, TILE_SIZE)

  useFrame(({ clock }) => {
    // Beams from lower floors would poke through the one we are on.
    group.current.visible = tile.floor === topVisibleFloor()
    const falling = Math.min(1, Math.max(0, (star.landsAt - renderTime.current) / STAR_DROP_TIME))
    body.current.position.y = 1 + falling * DROP_HEIGHT + Math.sin(clock.elapsedTime * 3) * 0.12
    body.current.rotation.y = clock.elapsedTime * 2.5
  })

  return (
    <group ref={group} position={[x, floorY(tile.floor), z]}>
      <group ref={body}>
        <mesh geometry={starGeometry} castShadow>
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
        </mesh>
      </group>
      <mesh position-y={BEAM_HEIGHT / 2}>
        <cylinderGeometry args={[0.55, 0.75, BEAM_HEIGHT, 24, 1, true]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.28}
          blending={AdditiveBlending}
          side={DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}

/** Points from our feet to the star on our floor, for when it is off screen. */
function StarArrow() {
  const arrow = useRef<Group>(null!)

  useFrame(() => {
    const { stars, room, myId } = useGame.getState()
    const me = room?.players.find((p) => p.id === myId)
    const view = me?.alive ? views.get(me.id) : undefined
    const floor = topVisibleFloor()
    const target = stars.map((s) => world.tiles.get(s.tile)!).find((t) => t.floor === floor)
    arrow.current.visible = false
    if (!view || !target) return

    const { x, z } = hexToWorld(target, TILE_SIZE)
    const dx = x - view.position.x
    const dz = z - view.position.z
    const distance = Math.hypot(dx, dz)
    if (distance < 3) return
    arrow.current.visible = true
    arrow.current.position.set(
      view.position.x + (dx / distance) * 1.2,
      view.position.y + 0.15,
      view.position.z + (dz / distance) * 1.2,
    )
    arrow.current.rotation.y = Math.atan2(dx, dz)
  })

  return (
    <group ref={arrow} visible={false}>
      <mesh rotation-x={Math.PI / 2} scale={[1, 1, 0.3]}>
        <coneGeometry args={[0.22, 0.5, 4]} />
        <meshBasicMaterial color={GOLD} />
      </mesh>
    </group>
  )
}
