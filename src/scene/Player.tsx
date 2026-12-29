import { useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { Vector3, type Group, type Mesh, type MeshBasicMaterial } from 'three'
import { PLAYER_HEIGHT, PLAYER_RADIUS } from '../game/config'
import { EMOTES } from '../game/protocol'
import { isAboveView, views, type View } from '../session'
import { useGame } from '../store'

const SQUASH_SIZE = 0.5
const FULL_SQUASH_SPEED = 18 // about the speed of dropping a whole floor

/** How flattened the player is: a quick dip after landing that springs back. */
function landingSquash({ landedAt, landingSpeed, time }: View) {
  if (landedAt === null) return 0
  const age = Math.max(0, time - landedAt)
  const strength = Math.min(landingSpeed / FULL_SQUASH_SPEED, 1)
  return SQUASH_SIZE * strength * Math.sin(age * 25) * Math.exp(-age * 10)
}

const SHOCKWAVE_TIME = 0.4
const SHOCKWAVE_SIZE = 2.6 // reaches the far side of the neighbouring tiles

/** A ring that spreads out from where the player slammed. */
function Shockwave({ id, color }: { id: string; color: string }) {
  const ring = useRef<Mesh>(null!)
  const impact = useRef({ at: null as number | null, position: new Vector3() })

  useFrame(() => {
    const view = views.get(id)
    const age = view && view.slammedAt !== null ? view.time - view.slammedAt : -1
    ring.current.visible = age >= 0 && age < SHOCKWAVE_TIME && !isAboveView(view!.position.y)
    if (!view || !ring.current.visible) return

    // Stay at the point of impact, even if the player moves on.
    if (impact.current.at !== view.slammedAt) {
      impact.current.at = view.slammedAt
      impact.current.position.copy(view.position)
    }
    const progress = age / SHOCKWAVE_TIME
    ring.current.position.copy(impact.current.position)
    ring.current.position.y += 0.05
    ring.current.scale.setScalar(0.4 + (SHOCKWAVE_SIZE - 0.4) * progress)
    ;(ring.current.material as MeshBasicMaterial).opacity = 1 - progress
  })

  return (
    <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false}>
      <ringGeometry args={[0.8, 1, 48]} />
      <meshBasicMaterial color={color} transparent depthWrite={false} />
    </mesh>
  )
}

/** Everyone still in the round, including us. */
export function Players() {
  const room = useGame((s) => s.room)
  const myId = useGame((s) => s.myId)
  if (!room || room.phase === 'lobby') return null
  return room.players
    .filter((p) => p.alive)
    .map((p) => <Player key={p.id} id={p.id} color={p.color} label={p.id === myId ? null : p.name} />)
}

function Player({ id, color, label }: { id: string; color: string; label: string | null }) {
  const emote = useGame((s) => s.emotes[id])
  const [hidden, setHidden] = useState(false)
  const group = useRef<Group>(null!)

  useFrame((_, delta) => {
    const view = views.get(id)
    if (!view) return
    group.current.position.copy(view.position)
    setHidden(isAboveView(view.position.y)) // only re-renders when it changes

    // Get wider as we get shorter, so the volume stays the same.
    const height = 1 - landingSquash(view)
    const width = 1 / Math.sqrt(height)
    group.current.scale.set(width, height, width)

    // Turn smoothly, taking the short way round.
    const turn = view.facing - group.current.rotation.y
    const shortest = Math.atan2(Math.sin(turn), Math.cos(turn))
    group.current.rotation.y += shortest * (1 - Math.exp(-15 * delta))
  })

  // The group's origin is at the feet, matching the simulation.
  return (
    <>
      <Shockwave id={id} color={color} />
      <group ref={group} visible={!hidden}>
        <mesh castShadow position-y={PLAYER_HEIGHT / 2}>
          <capsuleGeometry args={[PLAYER_RADIUS, PLAYER_HEIGHT - PLAYER_RADIUS * 2, 8, 16]} />
          <meshStandardMaterial color={color} />
        </mesh>
        {/* Visor, to show which way the player faces. */}
        <mesh position={[0, PLAYER_HEIGHT * 0.72, PLAYER_RADIUS * 0.8]}>
          <boxGeometry args={[0.5, 0.2, 0.25]} />
          <meshStandardMaterial color="#222" />
        </mesh>
        {/* These are page elements, which ignore the group's visibility. */}
        {emote && !hidden && (
          <Html center position-y={PLAYER_HEIGHT + 1.3} zIndexRange={[10, 0]}>
            <div key={emote.id} className="emote">
              {EMOTES[emote.emote]}
            </div>
          </Html>
        )}
        {label && !hidden && (
          <Html center position-y={PLAYER_HEIGHT + 0.5} zIndexRange={[10, 0]} className="name-tag">
            {label}
          </Html>
        )}
      </group>
    </>
  )
}
