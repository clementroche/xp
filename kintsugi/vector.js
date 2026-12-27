export const add = (a, b, scale = 1) => a.map((v, i) => v + b[i] * scale)
export const subtract = (a, b) => a.map((v, i) => v - b[i])
export const mix = (a, b, amount) => a.map((v, i) => v + (b[i] - v) * amount)
export const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0)
export const normalize = (a) => a.map((v) => v / Math.hypot(...a))
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

// Quaternions are [x, y, z, w]
export const turn = (axis, angle) => [...axis.map((v) => v * Math.sin(angle / 2)), Math.cos(angle / 2)]
export const invert = ([x, y, z, w]) => [-x, -y, -z, w]

export function rotate(quaternion, v) {
  const t = cross(quaternion, v).map((value) => value * 2)
  return add(add(v, t, quaternion[3]), cross(quaternion, t))
}

export function multiply([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ]
}

// Good enough between two poses that are not opposite
export const blend = (a, b, amount) => normalize(mix(a, dot(a, b) < 0 ? b.map((v) => -v) : b, amount))

// Column by column, as the shaders want them
export function getMatrix({ position, rotation }) {
  const [x, y, z] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((axis) => rotate(rotation, axis))
  return [...x, 0, ...y, 0, ...z, 0, ...position, 1]
}

export function getInverse({ position, rotation }) {
  const back = invert(rotation)
  return getMatrix({ position: rotate(back, position).map((v) => -v), rotation: back })
}
