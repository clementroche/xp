export const add = (a, b, scale = 1) => a.map((v, i) => v + b[i] * scale)
export const subtract = (a, b) => a.map((v, i) => v - b[i])
export const scale = (a, amount) => a.map((v) => v * amount)
export const mix = (a, b, amount) => a.map((v, i) => v + (b[i] - v) * amount)
export const normalize = (a) => scale(a, 1 / Math.hypot(...a))
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

// Quaternions are [x, y, z, w]
export function rotate(quaternion, v) {
  const t = scale(cross(quaternion, v), 2)
  return add(add(v, t, quaternion[3]), cross(quaternion, t))
}

export const conjugate = ([x, y, z, w]) => [-x, -y, -z, w]

export const turn = (axis, angle) => [...scale(axis, Math.sin(angle / 2)), Math.cos(angle / 2)]

export function multiply([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ]
}
