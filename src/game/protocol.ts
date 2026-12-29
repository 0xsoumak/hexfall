// Every message sent between browser and server. Both sides import these types.
import type { Spawn } from './world.ts'

export const COUNTDOWN = 3 // seconds between pressing start and the drop

export const EMOTES = ['👋', '😂', '💃', '😱'] // keys 1 to 4

/** One per player, so this is also the room's size limit. */
export const COLORS = [
  '#ffd60a', '#ff70a6', '#ffffff', '#06d6a0', '#ff7b00', '#d62828',
  '#3a86ff', '#b5e48c', '#8d5524', '#a2d2ff', '#cdb4db', '#343a40',
]

export type RoomPlayer = {
  id: string
  name: string
  color: string
  bot: boolean
  alive: boolean
  time: number | null // seconds survived, once known
  stars: number // collected this round
  points: number // this round, once their time is known
  total: number // every round in this room
}

export type Room = {
  code: string
  hostId: string
  phase: 'lobby' | 'playing' | 'over'
  winnerId: string | null
  players: RoomPlayer[]
}

/** A player's position at one moment. All times are in round time. */
export type PlayerState = {
  t: number
  x: number
  y: number
  z: number
  facing: number
  landedAt: number | null
  landingSpeed: number
  slammedAt: number | null
}

/** landsAt is in round time. A slam star also gives back a slam. */
export type Star = { id: number; tile: string; landsAt: number; slam: boolean }

/** A tile's current condition. */
export type TileUpdate = [key: string, wear: number, fellAt: number | null]

export type ClientMessage =
  | { type: 'ping'; sent: number }
  | { type: 'join'; name: string; code: string | null; bots: number } // null creates a room
  | { type: 'bots'; count: number }
  | { type: 'start' }
  // tile is the last one touched, and grounded says whether they are still on it.
  | { type: 'state'; state: PlayerState; tile: string | null; grounded: boolean }
  | { type: 'out' }
  | { type: 'emote'; emote: number } // index into EMOTES
  | { type: 'haunt'; tile: string } // only from players who are out

export type ServerMessage =
  | { type: 'pong'; sent: number; now: number }
  | { type: 'joined'; id: string }
  | { type: 'error'; message: string }
  | { type: 'room'; room: Room }
  | {
      type: 'round'
      startsAt: number // server clock, milliseconds
      spawns: Record<string, Spawn>
      tiles: TileUpdate[] // already worn, for late joiners
      stars: Star[]
    }
  | { type: 'state'; id: string; state: PlayerState }
  | { type: 'tiles'; tiles: TileUpdate[] }
  | { type: 'emote'; id: string; emote: number }
  | { type: 'haunted'; id: string; tile: string }
  | { type: 'star'; star: Star }
  | { type: 'starGone'; star: Star; takenBy: string | null } // null if its tile fell
