import type { Input } from '../game/world'

const held = new Set<string>()
window.addEventListener('keydown', (e) => held.add(e.code))
window.addEventListener('keyup', (e) => held.delete(e.code))
// Otherwise a key held while switching windows stays stuck down.
window.addEventListener('blur', () => held.clear())

// A slam needs a fresh press, so holding the key doesn't slam on every jump.
let slamPressedAt = -Infinity
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyE' && !e.repeat) slamPressedAt = performance.now()
})
window.addEventListener('pointerdown', (e) => {
  if (e.button === 0) slamPressedAt = performance.now()
})

/** True once per press. Old presses, like clicking Start, don't count. */
function takeSlam() {
  const pressed = performance.now() - slamPressedAt < 100
  slamPressedAt = -Infinity
  return pressed
}

const axis = (negative: string[], positive: string[]) =>
  Number(positive.some((k) => held.has(k))) - Number(negative.some((k) => held.has(k)))

export function readInput(): Input {
  return {
    x: axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']),
    z: axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']),
    jump: held.has('Space'),
    slam: takeSlam(),
  }
}
