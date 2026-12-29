import { useEffect, useState, type FormEvent } from 'react'
import { COLORS, type Room } from '../game/protocol'
import { connect, leaveRoom, send } from '../net'
import { useGame } from '../store'
import { Playing } from './Playing'

const format = (seconds: number) => `${seconds.toFixed(1)}s`
const DEFAULT_BOTS = 4
const start = () => send({ type: 'start' })

export function Hud() {
  const room = useGame((s) => s.room)
  if (!room) return <Menu />
  if (room.phase === 'playing') return <Playing room={room} />
  return <Lobby room={room} />
}

function Menu() {
  const { name: savedName, connecting, error, bestTime } = useGame()
  const [name, setName] = useState(savedName)
  // An invite link fills in the code.
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('room') ?? '')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const { submitter } = e.nativeEvent as SubmitEvent
    if (submitter?.id === 'play-bots') connect(name.trim(), null, DEFAULT_BOTS)
    else connect(name.trim(), code.trim() || null)
  }

  return (
    <form className="overlay" onSubmit={submit}>
      <h1>Hexfall</h1>
      <p>Stand on a tile too long and it turns yellow, then red, then falls. Race for stars and be the last one standing.</p>
      <p>WASD or arrows to move, Space to jump, E or click in mid-air to slam the floor</p>
      <label>
        Your name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} required autoFocus />
      </label>
      <label>
        Room code
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={4}
          placeholder="Leave empty to create a room"
        />
      </label>
      <button disabled={connecting}>
        {connecting ? 'Connecting…' : code.trim() ? 'Join room' : 'Create room'}
      </button>
      <button className="secondary" id="play-bots" disabled={connecting}>
        Play with bots
      </button>
      {error && <p className="error">{error}</p>}
      {bestTime > 0 && <p>Your best: {format(bestTime)}</p>}
    </form>
  )
}

/** Before the first round, and the results between rounds. */
function Lobby({ room }: { room: Room }) {
  const { myId, isNewBest, bestTime } = useGame()
  const isHost = room.hostId === myId
  const isOver = room.phase === 'over'
  const bots = room.players.filter((p) => p.bot)
  const setBots = (count: number) => send({ type: 'bots', count })
  const host = room.players.find((p) => p.id === room.hostId)
  const winner = room.players.find((p) => p.id === room.winnerId)

  // Enter rather than Space: players are often mashing Space as they fall.
  useEffect(() => {
    if (!isHost) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' && !e.repeat) start()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isHost])

  // Best score first. Being last standing helps, but stars can beat it.
  const players = isOver
    ? [...room.players].sort(
        (a, b) => b.points - a.points,
      )
    : room.players

  return (
    <div className="overlay">
      <h1>
        {!isOver ? `Room ${room.code}` : !winner ? (bots.some((p) => p.alive) ? 'The bots win!' : 'Round over') : winner.id === myId ? 'You win!' : `${winner.name} wins!`}
      </h1>
      {isOver && bestTime > 0 && <p>{isNewBest ? 'New personal best!' : `Your best: ${format(bestTime)}`}</p>}
      <table className="players">
        {isOver && (
          <thead>
            <tr>
              <th>Player</th>
              <th>Time</th>
              <th>Stars</th>
              <th>Points</th>
              <th>Total</th>
            </tr>
          </thead>
        )}
        <tbody>
          {players.map((p) => (
            <tr key={p.id} className={p.id === myId ? 'me' : undefined}>
              <td>
                <span className="swatch" style={{ background: p.color }} /> {p.name}
                {p.id === room.hostId && <small> host</small>}
                {p.bot && <small> bot</small>}
              </td>
              {isOver && <td>{p.time === null ? '–' : format(p.time)}</td>}
              {isOver && <td>{p.time === null ? '–' : p.stars}</td>}
              {isOver && <td>{p.time === null ? '–' : p.points}</td>}
              {isOver && <td>{p.total}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {isHost && (
        <div className="bots">
          <button className="secondary" onClick={() => setBots(bots.length - 1)} disabled={!bots.length}>
            − Remove bot
          </button>
          <button
            className="secondary"
            onClick={() => setBots(bots.length + 1)}
            disabled={room.players.length >= COLORS.length}
          >
            + Add bot
          </button>
        </div>
      )}
      <label>
        Invite link
        <input readOnly value={`${location.origin}/?room=${room.code}`} onFocus={(e) => e.target.select()} />
      </label>
      {isHost ? (
        <button onClick={start}>{isOver ? 'Play again' : 'Start'} (Enter)</button>
      ) : (
        <p>Waiting for {host?.name ?? 'the host'} to start…</p>
      )}
      <button className="secondary" onClick={leaveRoom}>
        Leave room
      </button>
    </div>
  )
}
