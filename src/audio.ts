// Sound effects are generated here from two ingredients: a sliding tone and
// filtered noise. Only the music is an audio file.
import { useGame } from './store'

let context: AudioContext | null = null
let master: GainNode
let noiseBuffer: AudioBuffer

const MUSIC_VOLUME = 0.2 // compared to the sound effects; the track itself is loud
const music = new Audio('/sound/the_mountain-retro-game-593063.mp3')
music.loop = true
let musicGain: GainNode

const masterVolume = () => {
  const { volume, muted } = useGame.getState()
  return muted ? 0 : volume
}

/** Browsers only allow sound after a click or key press, so start on the first one. */
function unlock() {
  if (!context) context = createAudio()
  if (context.state === 'suspended') void context.resume()
  updateMusic()
}

/** Pause the music when it can't be heard or the tab is hidden. */
function updateMusic() {
  if (!context) return
  const wanted = useGame.getState().musicOn && masterVolume() > 0 && !document.hidden
  if (!wanted) music.pause()
  // The browser may refuse until a real click. The next one tries again.
  else if (music.paused) music.play().catch(() => {})
}
document.addEventListener('visibilitychange', updateMusic)

function createAudio() {
  const context = new AudioContext()
  // The compressor stops many sounds at once from distorting.
  master = new GainNode(context, { gain: masterVolume() })
  master.connect(new DynamicsCompressorNode(context)).connect(context.destination)
  // Music skips the compressor, so loud effects don't make it dip.
  musicGain = new GainNode(context, { gain: masterVolume() * MUSIC_VOLUME })
  context.createMediaElementSource(music).connect(musicGain).connect(context.destination)

  noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate)
  const samples = noiseBuffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  return context
}
// Capture, so this runs even if something stops the event from spreading.
window.addEventListener('pointerdown', unlock, true)
window.addEventListener('keydown', unlock, true)

useGame.subscribe((now, before) => {
  const same = now.volume === before.volume && now.muted === before.muted && now.musicOn === before.musicOn
  if (!context || same) return
  master.gain.setTargetAtTime(masterVolume(), context.currentTime, 0.02)
  musicGain.gain.setTargetAtTime(masterVolume() * MUSIC_VOLUME, context.currentTime, 0.02)
  updateMusic()
})

// --- Ingredients ---

/** Where a sound goes, when it starts, and a slight random pitch change. */
type Voice = { ctx: AudioContext; out: AudioNode; start: number; pitch: number }

/** A quick fade in, then a fade out over `time` seconds. */
function envelope({ ctx, out }: Voice, start: number, time: number, volume: number) {
  const gain = new GainNode(ctx, { gain: 0 })
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(volume, start + 0.005)
  gain.gain.exponentialRampToValueAtTime(0.001, start + time)
  gain.connect(out)
  return gain
}

type Tone = {
  shape?: OscillatorType
  from: number // Hz
  to?: number
  time: number
  volume: number
  delay?: number
  wobble?: number // Hz of vibrato
}

function tone(voice: Voice, { shape = 'sine', from, to = from, time, volume, delay = 0, wobble }: Tone) {
  const { ctx, pitch } = voice
  const start = voice.start + delay
  const oscillator = new OscillatorNode(ctx, { type: shape })
  oscillator.frequency.setValueAtTime(from * pitch, start)
  oscillator.frequency.exponentialRampToValueAtTime(to * pitch, start + time)
  if (wobble) {
    const vibrato = new OscillatorNode(ctx, { frequency: wobble })
    vibrato.connect(new GainNode(ctx, { gain: from * 0.08 })).connect(oscillator.frequency)
    vibrato.start(start)
    vibrato.stop(start + time)
  }
  oscillator.connect(envelope(voice, start, time, volume))
  oscillator.start(start)
  oscillator.stop(start + time)
}

type Noise = { filter: BiquadFilterType; from: number; to?: number; time: number; volume: number }

function noise(voice: Voice, { filter, from, to = from, time, volume }: Noise) {
  const { ctx, start, pitch } = voice
  const source = new AudioBufferSourceNode(ctx, { buffer: noiseBuffer, loop: true })
  const shaped = new BiquadFilterNode(ctx, { type: filter })
  shaped.frequency.setValueAtTime(from * pitch, start)
  shaped.frequency.exponentialRampToValueAtTime(to * pitch, start + time)
  source.connect(shaped).connect(envelope(voice, start, time, volume))
  source.start(start, Math.random())
  source.stop(start + time)
}

// --- Recipes ---

const SOUNDS = {
  jump: (v: Voice) => tone(v, { shape: 'triangle', from: 220, to: 520, time: 0.18, volume: 0.35 }),
  land: (v: Voice) => {
    tone(v, { from: 140, to: 50, time: 0.14, volume: 0.7 })
    noise(v, { filter: 'lowpass', from: 500, time: 0.07, volume: 0.3 })
  },
  slam: (v: Voice) => {
    tone(v, { from: 130, to: 32, time: 0.55, volume: 1 })
    tone(v, { shape: 'square', from: 75, to: 40, time: 0.15, volume: 0.25 })
    noise(v, { filter: 'lowpass', from: 2000, to: 100, time: 0.4, volume: 0.7 })
  },
  tileYellow: (v: Voice) => {
    tone(v, { shape: 'triangle', from: 900, to: 600, time: 0.06, volume: 0.25 })
    noise(v, { filter: 'highpass', from: 2500, time: 0.03, volume: 0.12 })
  },
  tileRed: (v: Voice) => {
    noise(v, { filter: 'bandpass', from: 1800, to: 900, time: 0.1, volume: 0.6 })
    tone(v, { shape: 'square', from: 320, to: 120, time: 0.08, volume: 0.12 })
  },
  tileFall: (v: Voice) => {
    tone(v, { from: 260, to: 55, time: 0.45, volume: 0.45 })
    noise(v, { filter: 'lowpass', from: 900, to: 150, time: 0.35, volume: 0.25 })
  },
  beep: (v: Voice) => tone(v, { shape: 'triangle', from: 440, time: 0.2, volume: 0.5 }),
  go: (v: Voice) => tone(v, { shape: 'triangle', from: 880, time: 0.5, volume: 0.5 }),
  out: (v: Voice) => tone(v, { shape: 'triangle', from: 520, to: 110, time: 0.6, volume: 0.35 }),
  win: (v: Voice) =>
    [523, 659, 784, 1047].forEach((from, i) =>
      tone(v, { shape: 'triangle', from, time: i === 3 ? 0.7 : 0.2, volume: 0.45, delay: i * 0.13 }),
    ),
  lose: (v: Voice) => {
    tone(v, { shape: 'triangle', from: 247, to: 208, time: 0.4, volume: 0.5 })
    tone(v, { shape: 'triangle', from: 185, to: 110, time: 0.8, volume: 0.5, delay: 0.4, wobble: 6 })
  },
  emote: (v: Voice) => tone(v, { from: 420, to: 950, time: 0.12, volume: 0.4 }),
  starDrop: (v: Voice) => tone(v, { from: 1800, to: 700, time: 0.7, volume: 0.15, wobble: 12 }),
  star: (v: Voice) => {
    tone(v, { shape: 'triangle', from: 988, time: 0.09, volume: 0.4 })
    tone(v, { shape: 'triangle', from: 1319, time: 0.4, volume: 0.4, delay: 0.08 })
  },
  haunt: (v: Voice) => tone(v, { from: 480, to: 330, time: 0.9, volume: 0.3, wobble: 7 }),
}

export type Sound = keyof typeof SOUNDS

/** Tunes should stay in key. Everything else varies a little each time. */
const EXACT_PITCH = new Set<Sound>(['beep', 'go', 'win', 'lose', 'star'])

/** Play a sound. `pan` runs from -1 (left) to 1 (right). */
export function play(sound: Sound, volume = 1, pan = 0) {
  if (context?.state !== 'running' || masterVolume() === 0) return
  const out = new GainNode(context, { gain: volume })
  out.connect(new StereoPannerNode(context, { pan })).connect(master)
  const pitch = EXACT_PITCH.has(sound) ? 1 : 0.94 + Math.random() * 0.12
  SOUNDS[sound]({ ctx: context, out, start: context.currentTime, pitch })
}
