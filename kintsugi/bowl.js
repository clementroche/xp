// The shape of the bowl, in centimetres, and how it broke. It was measured on photos of the real one, that
// has only one big shard: the first one here. The other cracks are made up.
//
// The wall is a sheet with two sides. A point of it is given on a disk, as if the bowl was opened flat:
// the middle is under the foot, and the edge is the rim. bowl.bin holds triangles that cover the disk,
// cut along the seams, and the drawings in ./images are laid out the same way.

export const ARC = 10.2 // from the middle to the rim, along the wall
export const INSIDE = 0
export const OUTSIDE = 1
export const EDGE = 2 // where it broke
export const BODY = 0 // the piece with the foot, the others are shards
const LONGEST = 16 // centimetres, more than any seam
const ACROSS = 7 // points through the thickness of the break
const ROUND = 0.015 // of the disk, where the rim turns

// The middle of the wall, from the centre to the rim: [distance to the axis, height]
const WALL = [
  [0, 1.2],
  [1.2, 1.2],
  [2.4, 1.26],
  [3.25, 1.5],
  [4, 2],
  [4.65, 2.7],
  [5.2, 3.58],
  [5.72, 4.65],
  [6.2, 5.8],
  [6.55, 6.65],
  [6.82, 7.3],
]

// Under the bowl, the outside follows the foot: [place on the disk, distance to the axis, height]
const FOOT = [
  [0, 0, 0.86],
  [0.2, 2.04, 0.86],
  [0.218, 2.2, 0.82],
  [0.2255, 2.27, 0.7],
  [0.236, 2.33, 0.28],
  [0.245, 2.37, 0.06],
  [0.2525, 2.45, 0],
  [0.262, 2.56, 0],
  [0.27, 2.64, 0.06],
  [0.284, 2.7, 0.35],
  [0.303, 2.78, 0.78],
  [0.315, 2.92, 0.98],
  [0.335, 3.2, 1.14],
]

// A smooth curve through the rows of a table, by its first column
function createCurve(table) {
  const xs = table.map(([x]) => x)
  const slope = (i, k) => {
    const a = table[Math.max(i - 1, 0)]
    const b = table[Math.min(i + 1, table.length - 1)]
    return (b[k] - a[k]) / (b[0] - a[0])
  }
  return (x) => {
    let i = xs.findIndex((value) => value > x) - 1
    if (i < 0) i = x < xs[0] ? 0 : xs.length - 2
    const h = xs[i + 1] - xs[i]
    const t = (x - xs[i]) / h
    return [1, 2].map((k) => {
      const [p, q] = [table[i][k], table[i + 1][k]]
      return (
        p * (1 + 2 * t) * (1 - t) ** 2 +
        slope(i, k) * h * t * (1 - t) ** 2 +
        q * t * t * (3 - 2 * t) -
        slope(i + 1, k) * h * t * t * (1 - t)
      )
    })
  }
}

function createProfile() {
  // By the length along the curve, measured on short steps
  const rough = createCurve(WALL.map(([x, y], i) => [i / (WALL.length - 1), x, y]))
  const steps = Array.from({ length: 401 }, (_, i) => rough(Math.min(i / 400, 0.99999)))
  const lengths = [0]
  for (let i = 1; i < steps.length; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(steps[i][0] - steps[i - 1][0], steps[i][1] - steps[i - 1][1]))
  }
  const middle = createCurve(steps.filter((_, i) => i % 8 === 0).map((p, i) => [lengths[i * 8] / lengths[400], ...p]))
  const foot = createCurve(FOOT)

  return (r, side) => {
    const e = 0.002
    const [x, y] = middle(r)
    const [ax, ay] = middle(Math.max(r - e, 0))
    const [bx, by] = middle(Math.min(r + e, 1))
    const length = Math.hypot(bx - ax, by - ay)
    const turn = Math.max(0, (r - 1 + ROUND) / ROUND)
    const half = (0.17 + 0.05 * Math.max(0, 1 - r / 0.4)) * Math.sqrt(Math.max(0, 1 - turn * turn)) * side
    const wall = [x - ((by - ay) / length) * half, y + ((bx - ax) / length) * half]
    if (side > 0 || r > 0.4) return wall
    const under = foot(Math.min(r, 0.335))
    under[1] = Math.max(under[1], 0.015) // the curve would go through the table
    const t = Math.min(Math.max((r - 0.3) / 0.1, 0), 1)
    const amount = t * t * (3 - 2 * t)
    return r < 0.3 ? under : [0, 1].map((k) => mix(under[k] + (r - 0.335) * (k ? 6 : 13) * Number(r > 0.335), wall[k], amount))
  }
}

const mix = (a, b, t) => a + (b - a) * t

// Repeatable, between -1 and 1
const wave = (x, y) => {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return (value - Math.floor(value)) * 2 - 1
}

export async function loadBowl() {
  const data = await (await fetch(new URL('./bowl.bin', import.meta.url))).arrayBuffer()
  const [pointCount, triangleCount, pieceCount, seamCount] = new Uint32Array(data, 0, 4)
  const counts = new Uint32Array(data, 16, pieceCount)
  const sides = new Uint32Array(data, 16 + pieceCount * 4, seamCount * 3)
  let offset = 16 + pieceCount * 4 + seamCount * 12
  const read = (count) => {
    const numbers = new Uint16Array(data, offset, count)
    offset += count * 2
    return numbers
  }
  // A seam is where two pieces meet: the points that it follows, and the pieces on its left and on its right
  const seams = Array.from({ length: seamCount }, (_, i) => {
    const [left, right, count] = sides.subarray(i * 3, i * 3 + 3)
    return { left, right, points: [...read(count)] }
  })
  offset = Math.ceil(offset / 4) * 4
  const places = read(pointCount * 2)
  const triangles = read(triangleCount * 3)
  const profile = createProfile()

  // Each vertex is [x, y, z, u, normal x, y, z, v]
  const vertices = []
  const disk = Array.from({ length: pointCount }, (_, i) => [
    (places[i * 2] / 65535) * 2 - 1,
    (places[i * 2 + 1] / 65535) * 2 - 1,
  ])

  function place([px, py], side) {
    const r = Math.min(Math.hypot(px, py), 1)
    const [x, y] = profile(r, side)
    const scale = r > 1e-6 ? x / r : ARC
    return [px * scale, y, py * scale]
  }

  for (const side of [1, -1]) {
    for (const point of disk) {
      const r = Math.min(Math.hypot(...point), 1)
      // From the slope of the profile, turned around the axis
      const e = r > 1 - ROUND ? 0.0004 : 0.0015
      const [ax, ay] = profile(Math.max(r - e, 0), side)
      const [bx, by] = profile(Math.min(r + e, 1), side)
      const length = Math.hypot(bx - ax, by - ay) || 1
      let [nx, ny] = [(-(by - ay) / length) * side, ((bx - ax) / length) * side]
      if (r > 0.9995) [nx, ny] = [0.26, 0.966] // the top of the rim, the same on both sides
      const [cos, sin] = r > 1e-6 ? [point[0] / r, point[1] / r] : [1, 0]
      const [x, y, z] = place(point, side)
      vertices.push(x, y, z, point[0] * 0.5 + 0.5, nx * cos, ny, nx * sin, point[1] * 0.5 + 0.5)
    }
  }

  // Indices for each part and each layer
  const groups = []
  let first = 0
  counts.forEach((count, part) => {
    const own = triangles.subarray(first * 3, (first + count) * 3)
    first += count
    const inside = []
    const outside = []
    for (let i = 0; i < own.length; i += 3) {
      inside.push(own[i], own[i + 2], own[i + 1])
      outside.push(own[i] + pointCount, own[i + 1] + pointCount, own[i + 2] + pointCount)
    }
    groups.push({ part, layer: INSIDE, indices: inside }, { part, layer: OUTSIDE, indices: outside })
  })

  // The seams go through the wall, a bit rough. Each has a face on both of its pieces, drawn on a strip of its own:
  // u is the length along the seam, v is twice the number of the strip, plus the place through the wall.
  const edges = Array.from(counts, () => [])
  let strip = 0
  for (const seam of seams) {
    const points = (seam.points = seam.points.map((index) => disk[index]))
    const count = points.length
    seam.lengths = [0]
    for (let i = 1; i < count; i++) {
      seam.lengths.push(seam.lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) * ARC)
    }
    seam.length = seam.lengths[count - 1]
    const lefts = []
    const faces = points.map((point, i) => {
      const [a, b] = [points[Math.max(i - 1, 0)], points[Math.min(i + 1, count - 1)]]
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      const [ox, oy] = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length]
      const here = place(point, -1)
      lefts.push(place([point[0] + ox * 0.004, point[1] + oy * 0.004], -1).map((v, k) => v - here[k]))
      // Straight where it meets other seams
      const end = Math.min(1, Math.min(seam.lengths[i], seam.length - seam.lengths[i]) / 0.4)
      return Array.from({ length: ACROSS }, (_, j) => {
        const t = (j / (ACROSS - 1)) * 2 - 1
        const rough =
          end * (1 - t * t) * (0.0022 * wave(i, j) + 0.0035 * Math.sin(i * 0.19 + t * 1.3) + 0.0018 * Math.sin(i * 0.53 - t * 2))
        const moved = [point[0] + ox * rough, point[1] + oy * rough]
        const [from, to] = [place(moved, 1), place(moved, -1)]
        return from.map((v, k) => mix(v, to[k], (t + 1) / 2))
      })
    })
    for (const part of [seam.left, seam.right]) {
      const base = vertices.length / 8
      const indices = edges[part]
      faces.forEach((across, i) => {
        across.forEach((point, j) => {
          const before = faces[Math.max(i - 1, 0)][j]
          const after = faces[Math.min(i + 1, count - 1)][j]
          const up = across[Math.max(j - 1, 0)]
          const down = across[Math.min(j + 1, ACROSS - 1)]
          const u = after.map((v, k) => v - before[k])
          const w = down.map((v, k) => v - up[k])
          const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
          // Away from its piece
          const isLeft = normal.reduce((sum, v, k) => sum + v * lefts[i][k], 0) > 0
          const length = (Math.hypot(...normal) || 1) * (isLeft === (part === seam.left) ? -1 : 1)
          const [nx, ny, nz] = normal.map((v) => v / length)
          vertices.push(...point, seam.lengths[i] / LONGEST, nx, ny, nz, strip * 2 + j / (ACROSS - 1))
          if (i === count - 1 || j === ACROSS - 1) return
          const [a, b] = [base + i * ACROSS + j, base + (i + 1) * ACROSS + j]
          indices.push(a, b, a + 1, a + 1, b, b + 1)
        })
      })
      strip++
    }
  }
  edges.forEach((indices, part) => groups.push({ part, layer: EDGE, indices }))

  return { vertices: new Float32Array(vertices), groups, seams, count: pieceCount }
}
