// The objects, about 2 units wide, that spin around their y axis. None of them is ever drawn: they only hide the text behind them.
//
// Round ones are closed meshes, whose outline moves over the surface as they turn (contour.js finds
// it). They can overlap, since the lines that end up inside another part are hidden. Flat ones have
// no such outline, so they come with fixed lines along their edges.

import { add, cross, mix, normalize, rotate, scale, subtract, turn } from './vector.js'

const TAU = Math.PI * 2
const STEP = 0.02 // between the points of a fixed line

function createMesh(positions, triangles) {
  const face = ([a, b, c]) =>
    cross(subtract(positions[b], positions[a]), subtract(positions[c], positions[a]))
  // The volume is negative when the triangles face inwards
  const volume = triangles.reduce((sum, triangle) => {
    const normal = face(triangle)
    return sum + normal.reduce((dot, v, i) => dot + v * positions[triangle[0]][i], 0)
  }, 0)
  if (volume < 0) triangles = triangles.map(([a, b, c]) => [a, c, b])

  const normals = positions.map(() => [0, 0, 0])
  for (const triangle of triangles) {
    const normal = face(triangle)
    for (const vertex of triangle) normals[vertex] = add(normals[vertex], normal)
  }
  return { positions, normals: normals.map(normalize), triangles }
}

// Rings of points joined into a skin, closed by a point at both ends unless it loops
function skin(rings, ends) {
  const sides = rings[0].length
  const positions = rings.flat()
  const triangles = []
  const last = ends ? rings.length - 1 : rings.length
  for (let i = 0; i < last; i++)
    for (let j = 0; j < sides; j++) {
      const next = (i + 1) % rings.length
      const [a, b] = [i * sides + j, i * sides + ((j + 1) % sides)]
      const [c, d] = [next * sides + j, next * sides + ((j + 1) % sides)]
      triangles.push([a, b, d], [a, d, c])
    }
  ends?.forEach((end, side) => {
    const ring = side * (rings.length - 1) * sides
    positions.push(end)
    for (let j = 0; j < sides; j++) {
      const pair = [ring + j, ring + ((j + 1) % sides)]
      if (side === 0) pair.reverse()
      triangles.push([...pair, positions.length - 1])
    }
  })
  return createMesh(positions, triangles)
}

// The profile is [radius, height], and starts and ends on the axis
function lathe(profile, sides = 128, shape = (point) => point) {
  const ends = [profile[0], profile.at(-1)].map(([, y]) => shape([0, y, 0]))
  const rings = profile.slice(1, -1).map(([radius, y]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * TAU
      return shape([Math.cos(angle) * radius, y, Math.sin(angle) * radius])
    }),
  )
  return skin(rings, ends)
}

function ellipsoid(center, radii, { shape = (point) => point, detail = 48 } = {}) {
  const profile = Array.from({ length: detail + 1 }, (_, i) => {
    const angle = (i / detail) * Math.PI
    return [i % detail ? Math.sin(angle) : 0, Math.cos(angle)]
  })
  return lathe(profile, detail * 2, (point) =>
    add(center, shape(point.map((v, i) => v * radii[i]))),
  )
}

function tube(curve, radius, segments, { closed, center = [0, 0, 0], sides = 32 }) {
  const count = closed ? segments : segments + 1
  const rings = Array.from({ length: count }, (_, i) => {
    const point = curve(i / segments)
    const tangent = normalize(subtract(curve(i / segments + 1e-3), curve(i / segments - 1e-3)))
    const side = normalize(cross(tangent, subtract(point, center)))
    const out = cross(side, tangent)
    return Array.from({ length: sides }, (_, j) => {
      const angle = (j / sides) * TAU
      return add(add(point, out, Math.cos(angle) * radius), side, Math.sin(angle) * radius)
    })
  })
  return skin(rings, closed ? undefined : [curve(0), curve(1)])
}

// A line through points given as [x, y, corner radius]
function rounded(corners) {
  const line = []
  corners.forEach(([x, y, radius], i) => {
    if (!radius) return line.push([x, y])
    const corner = [x, y]
    const towards = (other) => normalize(subtract(other.slice(0, 2), corner))
    const [before, after] = [towards(corners[i - 1]), towards(corners[i + 1])]
    const half = Math.acos(before[0] * after[0] + before[1] * after[1]) / 2
    const center = add(corner, normalize(add(before, after)), radius / Math.sin(half))
    const from = subtract(add(corner, before, radius / Math.tan(half)), center)
    const to = subtract(add(corner, after, radius / Math.tan(half)), center)
    const angle = Math.atan2(from[0] * to[1] - from[1] * to[0], from[0] * to[0] + from[1] * to[1])
    for (let step = 0; step <= 12; step++) {
      const [c, s] = [Math.cos((angle * step) / 12), Math.sin((angle * step) / 12)]
      line.push(add(center, [from[0] * c - from[1] * s, from[0] * s + from[1] * c]))
    }
  })
  return line
}

// A fixed line. `out` points away from the object, one direction for each side of the line.
function fixedLine(corners, out, closed) {
  const points = []
  const normals = []
  const sides = closed ? corners.length : corners.length - 1
  for (let i = 0; i < sides; i++) {
    const [from, to] = [corners[i], corners[(i + 1) % corners.length]]
    const steps = Math.ceil(Math.hypot(...subtract(to, from)) / STEP)
    for (let step = 0; step < steps; step++) {
      points.push(mix(from, to, step / steps))
      normals.push(out[i])
    }
  }
  if (!closed) {
    points.push(corners.at(-1))
    normals.push(out.at(-1))
  }
  return { points: points.flat(), normals: normals.flat(), closed }
}

function asterisk() {
  const depth = 0.24
  const star = []
  for (let arm = 0; arm < 6; arm++) {
    const angle = (arm / 6) * TAU
    const place = (x, y) => [
      x * Math.cos(angle) - y * Math.sin(angle),
      x * Math.sin(angle) + y * Math.cos(angle),
    ]
    star.push(place(1.1, -0.26), place(1.1, 0.26), place(0.36, 0.208))
  }
  star.reverse() // clockwise from the front

  const front = star.map(([x, y]) => [x, y, depth])
  const back = star.map(([x, y]) => [x, y, -depth])
  const outwards = star.map(([x, y], i) => {
    const [nextX, nextY] = star[(i + 1) % star.length]
    return normalize([y - nextY, nextX - x, 0])
  })
  const lines = [
    fixedLine(
      front,
      outwards.map(([x, y]) => normalize([x, y, 1])),
      true,
    ),
    fixedLine(
      [...back].reverse(),
      back.map((_, i) => {
        const [x, y] = outwards[(2 * star.length - 2 - i) % star.length]
        return normalize([x, y, -1])
      }),
      true,
    ),
    ...front.map((point, i) => {
      const before = outwards[(i + star.length - 1) % star.length]
      const out = normalize(add(before, outwards[i]))
      return fixedLine([point, back[i]], [out, out], false)
    }),
  ]

  const count = star.length
  const triangles = []
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count
    triangles.push([i, next, 2 * count], [count + next, count + i, 2 * count + 1])
    triangles.push([next, i, count + i], [next, count + i, count + next])
  }
  const mesh = createMesh([...front, ...back, [0, 0, depth], [0, 0, -depth]], triangles)
  return {
    name: 'asterisk',
    color: '#f0f0f0',
    view: [0.35, -0.5, 0],
    round: [],
    flat: [mesh],
    lines,
  }
}

function planet() {
  const radii = [0.86, 1.08, 1.3]
  const circle = (radius, out) => {
    const points = Array.from({ length: 256 }, (_, i) => {
      const angle = (i / 256) * TAU
      return [Math.cos(angle) * radius, 0, Math.sin(angle) * radius]
    })
    return fixedLine(
      points,
      points.map((point) => normalize(scale(point, out))),
      true,
    )
  }
  const [inner, , outer] = radii
  const ring = [
    [inner, 0.004],
    [outer, 0.004],
    [outer, -0.004],
    [inner, -0.004],
  ].map(([radius, y]) =>
    Array.from({ length: 128 }, (_, i) => {
      const angle = (i / 128) * TAU
      return [Math.cos(angle) * radius, y, Math.sin(angle) * radius]
    }),
  )
  return {
    name: 'planet',
    color: '#e1ff00',
    view: [0.6, 0, -0.35],
    round: [ellipsoid([0, 0, 0], [0.62, 0.62, 0.62])],
    flat: [skin(ring)],
    lines: [circle(inner, -1), circle(radii[1], 1), circle(outer, 1)],
  }
}

function cup() {
  const body = lathe(
    rounded([
      [0, -0.85],
      [0.6, -0.85, 0.16],
      [0.72, 0.8, 0.04],
      [0.635, 0.8, 0.04],
      [0.52, -0.76, 0.12],
      [0, -0.76],
    ]),
  )
  const handle = tube(
    (t) => {
      const angle = (0.5 - t) * Math.PI * 1.06
      return [0.6 + Math.cos(angle) * 0.56, Math.sin(angle) * 0.44, 0]
    },
    0.085,
    96,
    { center: [0.6, 0, 0] },
  )
  return {
    name: 'cup',
    color: '#f0f0f0',
    view: [0.5, -0.45, 0],
    round: [body, handle],
    flat: [],
    lines: [],
  }
}

function knot() {
  const curve = (t) => {
    const angle = t * TAU * 2
    const radius = 0.76 + 0.34 * Math.cos(angle * 1.5)
    return [Math.cos(angle) * radius, Math.sin(angle) * radius, 0.4 * Math.sin(angle * 1.5)]
  }
  return {
    name: 'knot',
    color: '#e1ff00',
    view: [-0.35, 0.3, 0],
    round: [tube(curve, 0.2, 360, { closed: true, sides: 40 })],
    flat: [],
    lines: [],
  }
}

function duck() {
  const body = ellipsoid([-0.1, -0.42, 0], [0.92, 0.5, 0.6], {
    // The tail goes up, and thins
    shape: ([x, y, z]) => {
      const tail = Math.max(0, -x - 0.25)
      return [x, y * (1 - tail * 0.5) + tail ** 2 * 1.1, z * (1 - tail * 0.6)]
    },
    detail: 64,
  })
  const wing = (side) =>
    ellipsoid([-0.22, -0.32, side * 0.5], [0.42, 0.24, 0.12], {
      shape: (point) => rotate(turn([0, 0, 1], -0.25), point),
    })
  return {
    name: 'duck',
    color: '#f0f0f0',
    view: [0.15, -0.55, 0],
    round: [
      body,
      ellipsoid([0.42, 0.42, 0], [0.45, 0.45, 0.43]),
      ellipsoid([0.92, 0.32, 0], [0.3, 0.085, 0.25]),
      wing(1),
      wing(-1),
    ],
    flat: [],
    lines: [],
  }
}

export const createShapes = () => [asterisk(), planet(), cup(), knot(), duck()]
