import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { play, type Sound } from '../audio'
import { TILE_RED_AT, TILE_SIZE, TILE_YELLOW_AT } from '../game/config'
import { hexToWorld } from '../game/hex'
import { floorY, type Tile } from '../game/world'
import { focus, isAboveView, isFloorVisible, roundTime, topVisibleFloor, views, world } from '../session'
import { useGame } from '../store'

const HEARING_RANGE = 18 // metres
const TILE_SOUNDS_PER_WINDOW = 4
const TILE_WINDOW = 0.12 // seconds
const FRESH = 0.3 // seconds; older events are history, like when joining late

type Point = { x: number; y: number; z: number }

const distanceTo = (p: Point) => Math.hypot(p.x - focus.x, p.y - focus.y, p.z - focus.z)

/** Play a sound somewhere in the arena: quieter further away, and to one side. */
function playAt(sound: Sound, point: Point) {
  const distance = distanceTo(point)
  if (distance > HEARING_RANGE) return
  const volume = (1 - distance / HEARING_RANGE) ** 1.5
  const pan = Math.max(-0.8, Math.min(0.8, (point.x - focus.x) / 12))
  play(sound, volume, pan)
}

/** 0 normal, 1 yellow, 2 red, 3 fallen. */
function stageOf(tile: Tile) {
  if (tile.fellAt !== null) return 3
  return tile.wear >= TILE_RED_AT ? 2 : tile.wear >= TILE_YELLOW_AT ? 1 : 0
}
const STAGE_SOUNDS: Sound[] = ['tileYellow', 'tileRed', 'tileFall']

const tilePoint = (tile: Tile): Point => ({ ...hexToWorld(tile, TILE_SIZE), y: floorY(tile.floor) })

/** Watches the game and plays a sound when something changes. Draws nothing. */
export function SoundEffects() {
  const seen = useRef({
    tiles: null as Map<string, Tile> | null, // a new map means a new round
    stages: [] as number[],
    landings: new Map<string, number | null>(),
    slams: new Map<string, number | null>(),
    vy: 0,
    count: 0,
    tileWindow: 0,
    tileSounds: 0,
  }).current

  useFrame(() => {
    const { room, myId } = useGame.getState()
    if (room?.phase !== 'playing') return
    if (seen.tiles !== world.tiles) {
      seen.tiles = world.tiles
      seen.stages = [...world.tiles.values()].map(stageOf)
      seen.landings.clear()
      seen.slams.clear()
      seen.vy = 0
      seen.count = 4
    }

    // 3, 2, 1, go.
    const time = roundTime()
    const count = Math.max(0, Math.ceil(-time))
    if (count < seen.count && time < FRESH) play(count === 0 ? 'go' : 'beep')
    seen.count = count

    // Only a jump makes you suddenly go up.
    const { vy } = world.player
    if (vy > 0 && vy > seen.vy + 1) play('jump')
    seen.vy = vy

    for (const [id, view] of views) {
      const { landedAt, slammedAt } = view
      const slammed = slammedAt !== null && slammedAt !== seen.slams.get(id) && view.time >= slammedAt
      if (slammed) {
        seen.slams.set(id, slammedAt)
        if (view.time - slammedAt < FRESH && !isAboveView(view.position.y)) playAt('slam', view.position)
      }
      if (id === myId && landedAt !== null && landedAt !== seen.landings.get(id) && view.time >= landedAt) {
        seen.landings.set(id, landedAt)
        if (landedAt !== slammedAt) play('land', Math.min(1, 0.25 + view.landingSpeed / 25))
      }
    }

    // Late in a round dozens of tiles change at once, so play only the nearest.
    const changed: { sound: Sound; point: Point; distance: number }[] = []
    let i = 0
    for (const tile of world.tiles.values()) {
      const stage = stageOf(tile)
      if (stage > seen.stages[i] && isFloorVisible(tile.floor)) {
        const point = tilePoint(tile)
        changed.push({ sound: STAGE_SOUNDS[stage - 1], point, distance: distanceTo(point) })
      }
      seen.stages[i] = stage
      i++
    }
    if (time - seen.tileWindow > TILE_WINDOW || time < seen.tileWindow) {
      seen.tileWindow = time
      seen.tileSounds = 0
    }
    changed.sort((a, b) => a.distance - b.distance)
    for (const { sound, point } of changed.slice(0, TILE_SOUNDS_PER_WINDOW - seen.tileSounds)) {
      playAt(sound, point)
      seen.tileSounds++
    }
  })

  // Things the server announces.
  useEffect(
    () =>
      useGame.subscribe((now, before) => {
        if (now.room !== before.room && now.room && before.room?.phase === 'playing') {
          const { players, phase, winnerId } = now.room
          if (phase === 'over') {
            play(winnerId === now.myId ? 'win' : 'lose')
          } else {
            const wasAlive = new Set(before.room.players.filter((p) => p.alive).map((p) => p.id))
            if (players.some((p) => !p.alive && wasAlive.has(p.id))) play('out')
          }
        }

        for (const [player, { id }] of Object.entries(now.emotes)) {
          const view = views.get(player)
          if (id === before.emotes[player]?.id || !view || isAboveView(view.position.y)) continue
          playAt('emote', view.position)
        }

        const popup = now.popups.at(-1)
        if (popup && !before.popups.includes(popup)) {
          const tile = world.tiles.get(popup.tile)!
          if (popup.kind === 'star' && popup.player === now.myId) play('star')
          else if (isFloorVisible(tile.floor)) playAt(popup.kind, tilePoint(tile))
        }

        const star = now.stars.at(-1)
        if (star && !before.stars.includes(star)) {
          const tile = world.tiles.get(star.tile)!
          if (tile.floor === topVisibleFloor()) play('starDrop')
        }
      }),
    [],
  )

  return null
}
