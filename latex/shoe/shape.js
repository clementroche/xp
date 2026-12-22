// A running shoe, as a signed distance field: negative inside, positive outside.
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
const HEEL = [-1.12, 0.0, 0.41]
const WAIST = [-0.3, 0.04, 0.37]
const BALL = [0.55, 0.02, 0.5]
const TOE = [1.12, -0.05, 0.42]

function footprint(x, z) {
  const back = smin(pebble(x, z, HEEL, WAIST), pebble(x, z, WAIST, BALL), 0.2)
  return smin(back, pebble(x, z, BALL, TOE), 0.15) - 0.025 // what the softness took away
}

// Side view. The sole curls up at both ends, and is thickest under the heel.
const ground = curve([
  [-1.75, 0.3],
  [-1.5, 0.12],
  [-1.15, 0.01],
  [-0.7, 0.0],
  [0.5, 0.0],
  [0.95, 0.04],
  [1.35, 0.14],
  [1.65, 0.27],
])
const soleTop = curve([
  [-1.75, 0.68],
  [-1.45, 0.6],
  [-1.0, 0.5],
  [-0.4, 0.42],
  [0.3, 0.38],
  [0.9, 0.4],
  [1.3, 0.47],
  [1.65, 0.58],
])
// line carved in the side of the sole, diving from the heel to the ball
const swoop = curve([
  [-1.75, 0.56],
  [-1.2, 0.4],
  [-0.6, 0.22],
  [0.1, 0.17],
  [0.8, 0.21],
  [1.65, 0.42],
])
const profile = curve([
  [-1.6, 1.5],
  [-1.4, 1.46],
  [-1.15, 1.24],
  [-0.85, 1.12],
  [-0.55, 1.18],
  [-0.25, 1.24],
  [0.1, 1.11],
  [0.5, 0.92],
  [0.9, 0.79],
  [1.25, 0.77],
  [1.6, 0.74],
])
// band of the upper that holds the laces, seen from the side
const saddle = curve([
  [-0.75, 0.42],
  [-0.45, 0.62],
  [-0.15, 0.9],
  [0.1, 1.2],
])

const bump = (x, width) => Math.exp(-((x / width) ** 2))

function upper(x, y, z) {
  const base = soleTop(x) - 0.12
  const height = profile(x) - base
  const v = Math.max(y - base, 0) / height

  // tucked in above the heel, then flaring out at the tab
  const achilles = smoothstep(-0.9, -1.5, x) * (0.09 * bump(y - 1.05, 0.2) - 0.07 * smoothstep(1.2, 1.5, y))
  const outline = footprint(x - achilles, z) + 0.035

  // straight walls at the heel, a dome over the toes
  const width = mix(0.36, 0.44, smoothstep(-0.8, 0.4, x))
  const across = Math.max((width + outline) / width, 0)
  const roundness = mix(12, 2.4, smoothstep(-0.9, 0.2, x))
  const radius = Math.sqrt(across * across + v ** roundness)
  let d = (radius - 1) * width

  // overlays, a layer thicker: bumper around the toes, heel cup, and the saddle for the laces
  const bumper = smoothstep(0.03, -0.03, y - (base + 0.1 + 0.2 * smoothstep(0.7, 1.45, x)))
  const cup =
    smoothstep(0.03, -0.03, y - (0.55 + 0.75 * smoothstep(-0.75, -1.45, x))) * smoothstep(-0.55, -1, x)
  const front =
    smoothstep(-0.03, 0.03, y - saddle(x) + 0.1) * smoothstep(-0.03, 0.03, 0.72 - x - 0.6 * (y - 0.6))
  d -= 0.026 * Math.max(bumper * smoothstep(0.3, 0.6, x), cup, front * smoothstep(-0.95, -0.55, x))

  // slanted ribs that hold the middle of the foot, fading out towards the laces
  const slant = x + (y - 0.6) * 0.5
  const cage = smoothstep(-0.62, -0.4, slant) * smoothstep(0.62, 0.35, slant)
  const reach = smoothstep(
    0.02,
    0.22,
    mix(0.75, 1.0, smoothstep(-0.4, 0, x)) - 0.3 * smoothstep(0, 0.6, x) - y,
  )
  d -= 0.03 * (0.5 + 0.5 * Math.sin(slant * 27)) ** 1.5 * cage * reach
  return smax(d, base - y, 0.05)
}

// height of the upper at a given point, before the opening is dug
function surface(x, z) {
  let [low, high] = [0.3, 1.7]
  for (let i = 0; i < 30; i++) {
    const y = (low + high) / 2
    if (upper(x, y, z) < 0) low = y
    else high = y
  }
  return low
}

const TONGUE = [
  [0.45, surface(0.45, 0) - 0.05, 0],
  [0.1, surface(0.1, 0) - 0.035, 0],
  [-0.25, surface(-0.25, 0) - 0.02, 0],
  [-0.38, surface(-0.25, 0) + 0.06, 0],
  [-0.47, surface(-0.25, 0) + 0.15, 0],
]

const LACES = [0.5, 0.36, 0.22, 0.08, -0.06, -0.2].map((x, i) => {
  const half = mix(0.15, 0.22, i / 5)
  return [-1, -0.5, 0, 0.5, 1].map((t) => {
    const lx = x + Math.abs(t) * 0.05
    return [lx, surface(lx, t * half) + 0.03 * (1 - t * t) + 0.008, t * half]
  })
})

function path(x, y, z, points, radius) {
  let d = Infinity
  for (let i = 0; i < points.length - 1; i++)
    d = Math.min(d, capsule(x, y, z, points[i], points[i + 1], radius))
  return d
}

function sole(x, y, z) {
  const bottom = ground(x)
  const top = soleTop(x)
  const v = (y - bottom) / (top - bottom)

  // pinched below the upper, wider on the ground, and sticking out behind the heel
  const flare =
    0.015 + 0.075 * smoothstep(0.75, 0.15, v) + 0.1 * smoothstep(-1.15, -1.6, x) * smoothstep(0.2, 0.8, v)
  const carved = 0.05 * bump(y - swoop(x), 0.045)
  // slanted cuts under the heel, treads along the ground
  const cuts = 0.03 * smoothstep(0.55, 0.9, Math.sin((x + y * 0.8) * 17)) * smoothstep(-0.25, -0.5, x)
  const cutArea = smoothstep(0.02, 0.09, swoop(x) - y) * smoothstep(0.02, 0.09, y - bottom - 0.05)
  const tread = 0.03 * bump(y - bottom - 0.075, 0.022)

  const round = 0.1
  const side = footprint(x, z) - flare + carved + cuts * cutArea + tread + round
  const height = Math.abs(y - (bottom + top) / 2) - (top - bottom) / 2 + round
  return Math.hypot(Math.max(side, 0), Math.max(height, 0)) + Math.min(Math.max(side, height), 0) - round
}

export function shoe(x, y, z, opening = 1) {
  // opening for the foot, with a padded collar around it
  const ring = Math.hypot((x + 0.8) / 0.47, z / 0.235)
  const hole = smax((ring - 1) * 0.24, mix(1.75, 0.66, opening) - y, 0.3)
  let d = smax(upper(x, y, z), -hole, 0.12)

  // tongue, under the laces and sticking out in front of the opening
  if (y > 0.5 && x > -0.9 && x < 0.8) {
    d = smin(d, path(x, y, z * 0.34, TONGUE, 0.06), 0.05)
    for (const lace of LACES) d = smin(d, path(x, y, z, lace, 0.04), 0.02)
  }
  return smin(d, sole(x, y, z), 0.05)
}
