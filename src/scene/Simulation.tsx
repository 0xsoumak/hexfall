import { useEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import { TICK } from '../game/config'
import { step } from '../game/world'
import { send } from '../net'
import {
  current,
  focus,
  previous,
  renderTime,
  roundTime,
  updateRemoteViews,
  views,
  world,
} from '../session'
import { useGame } from '../store'
import { readInput } from './keyboard'

const SEND_INTERVAL = 50 // ms between position reports
let lastSent = 0

function sendState() {
  const { x, y, z, facing, landedAt, landingSpeed, slammedAt, tile, grounded } = world.player
  const state = { t: world.time, x, y, z, facing, landedAt, landingSpeed, slammedAt }
  send({ type: 'state', state, tile, grounded })
  lastSent = performance.now()
}

/** Step our own player until the world catches up with the shared clock. */
function advance(maxCatchUp: number) {
  const { room, myId } = useGame.getState()
  if (room?.phase !== 'playing' || !myId) return
  const now = roundTime()
  if (now < 0) return // countdown

  let behind = now - world.time
  if (behind > maxCatchUp) {
    world.time += behind - maxCatchUp
    behind = maxCatchUp
  }
  while (behind >= TICK) {
    const wasPlaying = world.player.eliminatedAt === null
    previous.copy(current)
    step(world, readInput(), TICK)
    current.set(world.player.x, world.player.y, world.player.z)
    behind -= TICK

    if (wasPlaying && world.player.eliminatedAt !== null) send({ type: 'out' })
  }
  if (world.player.eliminatedAt === null && performance.now() - lastSent >= SEND_INTERVAL) sendState()

  // Blend the last two steps so motion is smooth between ticks.
  const blend = Math.max(0, behind / TICK)
  renderTime.current = Math.max(0, world.time - TICK + blend * TICK)
  const mine = views.get(myId)
  if (mine) {
    mine.position.lerpVectors(previous, current, blend)
    mine.facing = world.player.facing
    mine.time = renderTime.current
    mine.landedAt = world.player.landedAt
    mine.landingSpeed = world.player.landingSpeed
    mine.slammedAt = world.player.slammedAt
  }
  updateRemoteViews()
}

function updateFocus() {
  const { room, myId } = useGame.getState()
  const alive = room?.players.filter((p) => p.alive) ?? []
  const watched = alive.find((p) => p.id === myId) ?? alive[0]
  const view = watched && views.get(watched.id)
  if (view) focus.copy(view.position)
}

/** Runs the game in fixed steps, whatever the monitor's refresh rate. */
export function Simulation() {
  // Priority -1 runs this before the components that draw the result.
  useFrame(() => {
    advance(0.1)
    updateFocus()
  }, -1)

  // Browsers stop drawing hidden tabs. Keep simulating, so switching tabs
  // can't be used to hover safely in place.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) advance(2)
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  return null
}
