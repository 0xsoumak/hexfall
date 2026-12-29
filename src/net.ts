import { SLAMS_PER_ROUND, STAR_POINTS } from './game/config'
import type { ClientMessage, Room, ServerMessage, Star } from './game/protocol'
import { addSnapshot, beginRound, resetClock, syncClock, updateTiles, world } from './session'
import { useGame } from './store'

let socket: WebSocket | null = null

export function send(message: ClientMessage) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}

const ping = () => send({ type: 'ping', sent: performance.now() })

function setRoomInUrl(code: string | null) {
  history.replaceState(null, '', code ? `?room=${code}` : location.pathname)
}

/** Join a room, or create one (perhaps with bots) when code is null. */
export function connect(name: string, code: string | null, bots = 0) {
  leaveRoom()
  useGame.setState({ name, connecting: true, error: null })
  resetClock()

  const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
  const ws = new WebSocket(`${scheme}://${location.host}/ws${code ? `?room=${encodeURIComponent(code)}` : ''}`)
  socket = ws
  let pingTimer = 0

  ws.onopen = () => {
    ping() // answered before the join, so the clock is ready in time
    pingTimer = window.setInterval(ping, 1000)
    send({ type: 'join', name, bots })
  }
  ws.onmessage = (event) => {
    if (socket === ws) receive(JSON.parse(event.data))
  }
  ws.onclose = () => {
    clearInterval(pingTimer)
    if (socket !== ws) return // we left on purpose
    socket = null
    useGame.setState((s) => ({
      room: null,
      myId: null,
      connecting: false,
      error: s.error ?? 'Lost the connection to the game server.',
    }))
  }
}

export function leaveRoom() {
  const old = socket
  socket = null
  old?.close()
  useGame.setState({ room: null, myId: null, connecting: false, error: null })
  setRoomInUrl(null)
}

function receive(message: ServerMessage) {
  switch (message.type) {
    case 'pong':
      return syncClock(message.sent, message.now)
    case 'joined':
      return useGame.setState({ myId: message.id, connecting: false })
    case 'error':
      return useGame.setState({ error: message.message })
    case 'round':
      useGame.setState({ isNewBest: false, stars: message.stars })
      return beginRound(useGame.getState().myId!, message.startsAt, message.spawns, message.tiles)
    case 'state':
      return addSnapshot(message.id, message.state)
    case 'tiles':
      return updateTiles(message.tiles)
    case 'emote':
      return showEmote(message.id, message.emote)
    case 'haunted':
      return showPopup('haunt', message.id, message.tile)
    case 'star':
      return useGame.setState((s) => ({ stars: [...s.stars, message.star] }))
    case 'starGone':
      return removeStar(message.star, message.takenBy)
    case 'room':
      return updateRoom(message.room)
  }
}

let nextEffect = 1

function showEmote(player: string, emote: number) {
  const id = nextEffect++
  useGame.setState((s) => ({ emotes: { ...s.emotes, [player]: { id, emote } } }))
  setTimeout(() => {
    const { [player]: showing, ...others } = useGame.getState().emotes
    if (showing?.id === id) useGame.setState({ emotes: others }) // unless a newer one replaced it
  }, 2000)
}

function showPopup(kind: 'haunt' | 'star', player: string, tile: string) {
  const id = nextEffect++
  const name = useGame.getState().room?.players.find((p) => p.id === player)?.name ?? ''
  const text = kind === 'haunt' ? `👻 ${name}` : `+${STAR_POINTS} ${name}`
  useGame.setState((s) => ({ popups: [...s.popups, { id, kind, tile, player, text }] }))
  setTimeout(() => useGame.setState((s) => ({ popups: s.popups.filter((p) => p.id !== id) })), 1200)
}

function removeStar(star: Star, takenBy: string | null) {
  useGame.setState((s) => ({ stars: s.stars.filter((other) => other.id !== star.id) }))
  if (!takenBy) return
  showPopup('star', takenBy, star.tile)
  if (star.slam && takenBy === useGame.getState().myId) {
    world.player.slamsLeft = Math.min(SLAMS_PER_ROUND, world.player.slamsLeft + 1)
  }
}

function updateRoom(room: Room) {
  const { myId, room: oldRoom, bestTime } = useGame.getState()
  if (!oldRoom) setRoomInUrl(room.code)

  const me = room.players.find((p) => p.id === myId)
  const before = oldRoom?.players.find((p) => p.id === myId)

  // The server can also rule us out, for example after a long freeze.
  if (room.phase === 'playing' && !me?.alive) world.player.eliminatedAt ??= world.time

  // Our time appears once, when our round is over.
  const finished = me && me.time !== null && before?.time === null
  if (finished && me.time! > bestTime) {
    useGame.setState({ room, bestTime: me.time!, isNewBest: true })
  } else {
    useGame.setState({ room })
  }
}
