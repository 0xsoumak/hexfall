// Hex grid maths using axial coordinates (q, r).
// Pointy-top hexes: a corner points along the z axis.

export type Hex = { q: number; r: number }

/** Every hex within `radius` rings of the centre, forming a big hexagon. */
export function hexDisc(radius: number): Hex[] {
  const hexes: Hex[] = []
  for (let q = -radius; q <= radius; q++) {
    const rMin = Math.max(-radius, -q - radius)
    const rMax = Math.min(radius, -q + radius)
    for (let r = rMin; r <= rMax; r++) hexes.push({ q, r })
  }
  return hexes
}

/** Centre of a hex in world space. */
export function hexToWorld({ q, r }: Hex, size: number): { x: number; z: number } {
  return { x: size * Math.sqrt(3) * (q + r / 2), z: size * 1.5 * r }
}

/** The hex containing a world position. The inverse of hexToWorld. */
export function worldToHex(x: number, z: number, size: number): Hex {
  const r = z / (1.5 * size)
  const q = x / (Math.sqrt(3) * size) - r / 2
  const s = -q - r

  // Round all three, then recompute the one with the largest rounding error
  // so that q + r + s = 0 still holds.
  let rq = Math.round(q)
  let rr = Math.round(r)
  const rs = Math.round(s)
  const dq = Math.abs(rq - q)
  const dr = Math.abs(rr - r)
  const ds = Math.abs(rs - s)
  if (dq > dr && dq > ds) rq = -rr - rs
  else if (dr > ds) rr = -rq - rs
  return { q: rq, r: rr }
}

/** A string id, so hexes can be used in a Set or Map. */
export function hexKey({ q, r }: Hex): string {
  return `${q},${r}`
}
