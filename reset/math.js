// 4x4 matrices are arrays of 16 numbers, column by column.

export const subtract = (a, b) => a.map((v, i) => v - b[i])
export const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0)
export const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x]
export const normalize = (v) => {
  const length = Math.hypot(...v) || 1
  return v.map((x) => x / length)
}

export function multiply(a, b, out = new Array(16)) {
  for (let column = 0; column < 16; column += 4) {
    for (let row = 0; row < 4; row++) {
      out[column + row] =
        a[row] * b[column] +
        a[row + 4] * b[column + 1] +
        a[row + 8] * b[column + 2] +
        a[row + 12] * b[column + 3]
    }
  }
  return out
}

export function compose([x, y, z], [i, j, k, w], [sx, sy, sz]) {
  return [
    (1 - 2 * (j * j + k * k)) * sx,
    2 * (i * j + k * w) * sx,
    2 * (i * k - j * w) * sx,
    0,
    2 * (i * j - k * w) * sy,
    (1 - 2 * (i * i + k * k)) * sy,
    2 * (j * k + i * w) * sy,
    0,
    2 * (i * k + j * w) * sz,
    2 * (j * k - i * w) * sz,
    (1 - 2 * (i * i + j * j)) * sz,
    0,
    x,
    y,
    z,
    1,
  ]
}

export const transform = (m, [x, y, z], w = 1) =>
  [0, 1, 2].map((i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12] * w)

export function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2)
  const depth = far / (near - far)
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, depth, -1, 0, 0, near * depth, 0]
}

export function lookAt(eye, target) {
  const z = normalize(subtract(eye, target))
  const x = normalize(cross([0, 1, 0], z))
  const y = cross(z, x)
  return [
    ...[0, 1, 2].flatMap((i) => [x[i], y[i], z[i], 0]),
    -dot(x, eye),
    -dot(y, eye),
    -dot(z, eye),
    1,
  ]
}
