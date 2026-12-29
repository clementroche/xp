export const add = (...vectors) =>
  vectors[0].map((_, i) => vectors.reduce((sum, v) => sum + v[i], 0))
export const subtract = (a, b) => a.map((v, i) => v - b[i])
export const scale = (v, s) => v.map((x) => x * s)
export const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0)
export const cross = ([ax, ay, az], [bx, by, bz]) => [
  ay * bz - az * by,
  az * bx - ax * bz,
  ax * by - ay * bx,
]
export const normalize = (v) => scale(v, 1 / (Math.hypot(...v) || 1))

export const clamp = (v, min, max) => Math.min(Math.max(v, min), max)
export const mix = (a, b, t) => a + (b - a) * t
export const mixPoints = (a, b, t) => a.map((v, i) => mix(v, b[i], t))
export const smooth = (t) => clamp(t, 0, 1) ** 2 * (3 - 2 * clamp(t, 0, 1))

// Three axes, the last one along a direction, turned around it by an angle
export function frameAlong(direction, turn = 0) {
  const z = normalize(direction)
  const side = normalize(cross(Math.abs(z[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1], z))
  const other = cross(z, side)
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  return [add(scale(side, c), scale(other, s)), add(scale(other, c), scale(side, -s)), z]
}
