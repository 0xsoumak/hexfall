import { useEffect } from 'react'
import { useGame } from '../store'

const toggleMute = () => useGame.setState((s) => ({ muted: !s.muted }))

export function SoundControl() {
  const volume = useGame((s) => s.volume)
  const muted = useGame((s) => s.muted)
  const musicOn = useGame((s) => s.musicOn)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Not while typing a name that has an M in it.
      if (e.code === 'KeyM' && !e.repeat && !(e.target instanceof HTMLInputElement)) toggleMute()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    // Stop clicks here from also slamming or haunting. Give up focus afterwards,
    // so Space and the arrow keys go back to controlling the player.
    <div className="sound" onPointerDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={muted ? 'Unmute' : 'Mute'}
        onClick={(e) => {
          toggleMute()
          e.currentTarget.blur()
        }}
      >
        {muted || volume === 0 ? '🔇' : '🔊'}
      </button>
      <input
        type="range"
        aria-label="Volume"
        min={0}
        max={1}
        step={0.05}
        value={muted ? 0 : volume}
        onChange={(e) => useGame.setState({ volume: Number(e.target.value), muted: false })}
        onPointerUp={(e) => e.currentTarget.blur()}
      />
      <kbd>M</kbd>
      <button
        type="button"
        aria-label={musicOn ? 'Turn music off' : 'Turn music on'}
        className={musicOn ? undefined : 'off'}
        onClick={(e) => {
          useGame.setState({ musicOn: !musicOn })
          e.currentTarget.blur()
        }}
      >
        🎵
      </button>
    </div>
  )
}
