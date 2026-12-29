import { useEffect, useRef } from 'react'
import { HAUNT_COOLDOWN, OUTLAST_POINTS, SLAMS_PER_ROUND } from '../game/config'
import { EMOTES, type Room } from '../game/protocol'
import { roundPoints } from '../game/world'
import { send } from '../net'
import { ghost, roundTime, world } from '../session'
import { useGame } from '../store'
import { LiveText, useEveryFrame } from './LiveText'

/** Everything on screen during a round. */
export function Playing({ room }: { room: Room }) {
  const myId = useGame((s) => s.myId)
  const me = room.players.find((p) => p.id === myId)
  const inRound = room.players.filter((p) => p.alive || p.time !== null)
  const alive = inRound.filter((p) => p.alive)
  const out = inRound.length - alive.length
  const watching = !me?.alive

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const emote = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code)
      if (emote >= 0 && !e.repeat) send({ type: 'emote', emote })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // The server has the final say, but this matches it while we are still in.
  const readScore = () => String(watching ? (me?.points ?? 0) : roundPoints(Math.max(0, roundTime()), out, me.stars, false))

  return (
    <div className="hud">
      <section className="panel top left">
        <h2>Score</h2>
        <LiveText className="big" read={readScore} />
        {!watching && out > 0 && (
          <div key={out} className="bonus">
            +{OUTLAST_POINTS}
          </div>
        )}
      </section>

      <section className="panel top center">
        <LiveText className="big" read={readTimer} />
      </section>

      <section className="panel top right">
        <h2>Standing</h2>
        <div className="big">
          {alive.length}
          <small>/{inRound.length}</small>
        </div>
        <div className="dots">
          {inRound.map((p) => (
            <span key={p.id} className={p.alive ? 'swatch' : 'swatch out'} style={{ background: p.color }} />
          ))}
        </div>
      </section>

      {!watching && (
        <section className="panel bottom left emotes">
          {EMOTES.map((emote, i) => (
            <div key={emote}>
              <span>{emote}</span>
              <kbd>{i + 1}</kbd>
            </div>
          ))}
        </section>
      )}

      {watching ? <HauntPanel name={alive[0]?.name} /> : <SlamPanel />}

      <LiveText className="countdown" read={readCountdown} pop />
    </div>
  )
}

function SlamPanel() {
  const pips = useRef<HTMLDivElement>(null!)
  useEveryFrame(() => {
    ;[...pips.current.children].forEach((pip, i) => pip.classList.toggle('used', i >= world.player.slamsLeft))
  })

  return (
    <section className="panel bottom right">
      <h2>Slams</h2>
      <div className="pips" ref={pips}>
        {Array.from({ length: SLAMS_PER_ROUND }, (_, i) => (
          <span key={i} className="pip">
            <span />
          </span>
        ))}
      </div>
      <p>
        <kbd>Space</kbd> then <kbd>E</kbd>
      </p>
    </section>
  )
}

function HauntPanel({ name }: { name?: string }) {
  const bar = useRef<HTMLSpanElement>(null!)
  useEveryFrame(() => {
    const wait = Math.max(0, ghost.readyAt - roundTime())
    bar.current.style.transform = `scaleX(${Math.max(0, 1 - wait / HAUNT_COOLDOWN)})`
  })

  return (
    <section className="panel bottom right">
      <h2>👻 Haunt</h2>
      <div className="bar">
        <span ref={bar} />
      </div>
      <p>Click a tile to wear it down</p>
      {name && <p>Watching {name}</p>}
    </section>
  )
}

const readTimer = () => `${Math.max(0, roundTime()).toFixed(1)}s`

function readCountdown() {
  const time = roundTime()
  if (time < 0) return String(Math.ceil(-time))
  return time < 0.8 ? 'GO!' : ''
}
