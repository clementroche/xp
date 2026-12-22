// The shoe, as a signed distance field: negative inside, positive outside.
// x goes from heel to toe, y up, z across. `opening` digs the foot opening, from 0 to 1.

const clamp = (x, a, b) => Math.min(Math.max(x, a), b)
const mix = (a, b, t) => a + (b - a) * t
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

// union and subtraction with a fillet of size k
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - (h * h * k) / 4
}
const smax = (a, b, k) => -smin(-a, -b, k)

// smooth curve through [x, y] points
function curve(points) {
  const n = points.length
  const slopes = points.map((_, i) => {
    const [a, b] = [points[Math.max(i - 1, 0)], points[Math.min(i + 1, n - 1)]]
    return (b[1] - a[1]) / (b[0] - a[0])
  })
  return (x) => {
    if (x <= points[0][0]) return points[0][1]
    if (x >= points[n - 1][0]) return points[n - 1][1]
    let i = 0
    while (x > points[i + 1][0]) i++
    const [x0, y0] = points[i]
    const [x1, y1] = points[i + 1]
    const w = x1 - x0
    const t = (x - x0) / w
    const [t2, t3] = [t * t, t * t * t]
    return (
      y0 * (2 * t3 - 3 * t2 + 1) +
      slopes[i] * w * (t3 - 2 * t2 + t) +
      y1 * (3 * t2 - 2 * t3) +
      slopes[i + 1] * w * (t3 - t2)
    )
  }
}

const SOFTNESS = 0.15 // rounds the crease a footprint would have along its middle

// 2D shape wrapped around two circles
function pebble(px, pz, [ax, az, ar], [bx, bz, br]) {
  const [dx, dz] = [bx - ax, bz - az]
  const length = Math.hypot(dx, dz)
  const [ux, uz] = [dx / length, dz / length]
  const y = (px - ax) * ux + (pz - az) * uz
  const x = Math.hypot((px - ax) * -uz + (pz - az) * ux, SOFTNESS)
  const sin = (ar - br) / length
  const cos = Math.sqrt(1 - sin * sin)
  const k = y * cos - x * sin
  if (k < 0) return Math.hypot(x, y) - ar
  if (k > cos * length) return Math.hypot(x, y - length) - br
  return x * cos + y * sin - ar
}

function capsule(px, py, pz, a, b, r) {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const [qx, qy, qz] = [px - a[0], py - a[1], pz - a[2]]
  const t = clamp((qx * dx + qy * dy + qz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1)
  return Math.hypot(qx - dx * t, qy - dy * t, qz - dz * t) - r
}

// heel, waist, ball and toe of the footprint, as circles [x, z, radius]
const HEEL = [-1.1, 0.0, 0.42]
const WAIST = [-0.25, 0.05, 0.4]
const BALL = [0.58, 0.02, 0.54]
const TOE = [1.08, -0.07, 0.44]

function footprint(x, z) {
  const back = smin(pebble(x, z, HEEL, WAIST), pebble(x, z, WAIST, BALL), 0.15)
  return smin(back, pebble(x, z, BALL, TOE), 0.1) - 0.025 // what the softness took away
}

const ground = curve([
  [-1.6, 0.07],
  [-1.2, 0.0],
  [0.5, 0.0],
  [1.0, 0.06],
  [1.55, 0.24],
])
const soleHeight = curve([
  [-1.6, 0.44],
  [-1.0, 0.4],
  [0.0, 0.3],
  [0.9, 0.26],
  [1.55, 0.24],
])
const profile = curve([
  [-1.6, 1.34],
  [-1.35, 1.27],
  [-0.95, 1.13],
  [-0.55, 1.22],
  [-0.25, 1.2],
  [0.1, 1.06],
  [0.5, 0.85],
  [0.9, 0.74],
  [1.25, 0.75],
  [1.55, 0.68],
])

function upper(x, y, z) {
  // the footprint again, leaning inwards up to the top line
  const lean = mix(0.16, 0.5, smoothstep(-0.9, 0.1, x)) * Math.max(y - 0.35, 0)
  const wall = (footprint(x, z) + 0.05 + lean) / 1.08
  const body = smax(wall, (y - profile(x)) * 0.9, 0.42)

  // reinforcements around the toe and the heel, a layer thicker
  const toeCap = smoothstep(0.84, 0.94, x + 0.35 * (y - 0.5))
  const heelCap = smoothstep(0.96, 1.06, -x - 0.3 * (y - 0.6)) * smoothstep(1.06, 0.96, y)
  return smax(body - 0.028 * Math.max(toeCap, heelCap), ground(x) + 0.1 - y, 0.05)
}

// height of the upper at a given point, before the opening is dug
function surface(x, z) {
  let [low, high] = [0.3, 1.6]
  for (let i = 0; i < 30; i++) {
    const y = (low + high) / 2
    if (upper(x, y, z) < 0) low = y
    else high = y
  }
  return low
}

const TONGUE = [
  [0.4, surface(0.4, 0) - 0.045, 0],
  [0.05, surface(0.05, 0) - 0.03, 0],
  [-0.28, surface(-0.28, 0) - 0.01, 0],
  [-0.46, surface(-0.28, 0) + 0.17, 0],
]

const LACES = [0.36, 0.22, 0.08, -0.06, -0.2].map((x, i) => {
  const half = mix(0.21, 0.27, i / 4)
  return [-1, -0.5, 0, 0.5, 1].map((t) => {
    const onTongue = 0.03 * (1 - t * t)
    return [x - t * 0.03, surface(x - t * 0.03, t * half) + onTongue + 0.012, t * half]
  })
})

function path(x, y, z, points, radius) {
  let d = Infinity
  for (let i = 0; i < points.length - 1; i++)
    d = Math.min(d, capsule(x, y, z, points[i], points[i + 1], radius))
  return d
}

export function shoe(x, y, z, opening = 1) {
  const outline = footprint(x, z)
  const bottom = ground(x)
  const top = bottom + soleHeight(x)

  // sole: the footprint, thick and rounded, with a groove running around it
  const round = 0.09
  const middle = (bottom + top) / 2
  const groove = 0.022 * Math.exp(-(((y - middle - 0.03) / 0.035) ** 2))
  const side = outline - 0.05 + groove + round
  const height = Math.abs(y - middle) - (top - bottom) / 2 + round
  const sole =
    Math.hypot(Math.max(side, 0), Math.max(height, 0)) + Math.min(Math.max(side, height), 0) - round

  // padded collar, then the opening for the foot
  const cx = (x + 0.84) / 0.5
  const cz = (z - 0.01) / 0.25
  const ring = Math.hypot(cx, cz)
  const depth = mix(1.75, 0.62, opening)
  const hole = smax((ring - 1) * 0.27, depth - y, 0.3)
  let d = smax(upper(x, y, z), -hole, 0.1)

  // tongue, under the laces and sticking out in front of the opening
  if (y > 0.5 && x > -0.8 && x < 0.7) {
    d = smin(d, path(x, y, z * 0.4, TONGUE, 0.075), 0.06)
    for (const lace of LACES) d = smin(d, path(x, y, z, lace, 0.045), 0.02)
  }

  return smin(d, sole, 0.035)
}
