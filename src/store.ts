import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Room, Star } from './game/protocol'

/** Text that floats up from a tile. */
type Popup = { id: number; kind: 'haunt' | 'star'; tile: string; player: string; text: string }

type GameStore = {
  name: string
  bestTime: number
  volume: number // 0 to 1
  muted: boolean
  musicOn: boolean
  isNewBest: boolean
  connecting: boolean
  error: string | null
  myId: string | null
  room: Room | null // null means we are on the menu
  emotes: Record<string, { id: number; emote: number }> // showing now, by player
  popups: Popup[] // showing now
  stars: Star[]
}

/** Only things that change rarely live here, because each change re-renders the UI. */
export const useGame = create<GameStore>()(
  persist(
    (): GameStore => ({
      name: '',
      bestTime: 0,
      volume: 0.5,
      muted: false,
      musicOn: true,
      isNewBest: false,
      connecting: false,
      error: null,
      myId: null,
      room: null,
      emotes: {},
      popups: [],
      stars: [],
    }),
    // Remember only these between visits.
    {
      name: 'falling-floor',
      partialize: ({ name, bestTime, volume, muted, musicOn }) => ({ name, bestTime, volume, muted, musicOn }),
    },
  ),
)
