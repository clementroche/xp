// Wraps the vertices of the icosphere around the shoe, and writes where each one lands to
// shoe.bin. Run it again after changing shape.js, it takes a minute or two:
//
//   node latex/shoe/generate.js

import { writeFileSync } from 'node:fs'
import { icosphere } from '../icosphere.js'
import { shoe } from './shape.js'

const CENTER = [0, 0.66, 0]
// [subdivisions, steps]: coarse meshes do the travelling, finer ones the details
const LEVELS = [
  [4, 900],
  [5, 300],
  [6, 140],
]
const STIFFNESS = 1 // how strongly long edges resist
const EPSILON = 0.002

const normalize = (v) => {
  const length = Math.hypot(...v)
  return v.map((x) => x / length)
}

let positions

LEVELS.forEach(([subdivisions, steps], level) => {
  const sphere = icosphere(subdivisions)
  const next = new Float64Array(sphere.count * 3)

  if (!positions) {
    // start from a loose ellipsoid around the shoe
    for (let i = 0; i < sphere.count; i++) {
      next[i * 3] = CENTER[0] + sphere.positions[i * 4] * 1.8
      next[i * 3 + 1] = CENTER[1] + sphere.positions[i * 4 + 1] * 0.95
      next[i * 3 + 2] = CENTER[2] + sphere.positions[i * 4 + 2] * 0.8
    }
  } else {
    // vertices of the coarser mesh come first, new ones start halfway between two of them
    next.set(positions)
    const known = positions.length / 3
    for (let i = known; i < sphere.count; i++) {
      let count = 0
      for (let k = 0; k < 6; k++) {
        const n = sphere.neighbours[i * 6 + k]
        if (n >= known) continue
        for (let c = 0; c < 3; c++) next[i * 3 + c] += positions[n * 3 + c]
        count++
      }
      for (let c = 0; c < 3; c++) next[i * 3 + c] /= count
    }
  }
  positions = next

  for (let step = 0; step < steps; step++) {
    // dig the opening progressively, so the surface follows it down instead of bridging it
    const opening = level === 0 ? Math.min(Math.max((step / steps - 0.15) / 0.65, 0), 1) : 1
    const before = positions.slice()

    for (let i = 0; i < sphere.count; i++) {
      const [x, y, z] = [before[i * 3], before[i * 3 + 1], before[i * 3 + 2]]
      const d = shoe(x, y, z, opening)
      const gradient = [
        (shoe(x + EPSILON, y, z, opening) - d) / EPSILON,
        (shoe(x, y + EPSILON, z, opening) - d) / EPSILON,
        (shoe(x, y, z + EPSILON, opening) - d) / EPSILON,
      ]
      const slope = Math.max(Math.hypot(...gradient), 0.3)
      const n = normalize(gradient)

      // slide along the surface, pulled harder by the neighbours that are further away, to
      // spread vertices evenly and keep some at the end of the tongue and of the toe
      const pull = [0, 0, 0]
      let total = 0
      for (let k = 0; k < 6; k++) {
        const j = sphere.neighbours[i * 6 + k]
        const [ex, ey, ez] = [before[j * 3] - x, before[j * 3 + 1] - y, before[j * 3 + 2] - z]
        const spacing = sphere.stencils[(i * 6 + k) * 4 + 3]
        const weight = spacing * (ex * ex + ey * ey + ez * ez) ** (STIFFNESS / 2)
        pull[0] += ex * weight
        pull[1] += ey * weight
        pull[2] += ez * weight
        total += weight
      }
      for (let c = 0; c < 3; c++) pull[c] /= total || 1
      const along = pull[0] * n[0] + pull[1] * n[1] + pull[2] * n[2]

      // and drop onto the surface
      const drop = Math.min(Math.max(d / slope, -0.08), 0.08)
      for (let c = 0; c < 3; c++) positions[i * 3 + c] += (pull[c] - n[c] * along) * 0.6 - n[c] * drop
    }
  }

  let [worst, flipped] = [0, 0]
  for (let i = 0; i < sphere.count; i++)
    worst = Math.max(worst, Math.abs(shoe(...positions.slice(i * 3, i * 3 + 3))))
  const edge = (a, b) => [0, 1, 2].map((c) => positions[b * 3 + c] - positions[a * 3 + c])
  let [shortest, longest] = [Infinity, 0]
  for (let t = 0; t < sphere.indices.length; t += 3) {
    const [a, b, c] = sphere.indices.slice(t, t + 3)
    const [u, v] = [edge(a, b), edge(a, c)]
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const [x, y, z] = [0, 1, 2].map(
      (k) => (positions[a * 3 + k] + positions[b * 3 + k] + positions[c * 3 + k]) / 3,
    )
    const d = shoe(x, y, z)
    const outwards =
      normal[0] * (shoe(x + EPSILON, y, z) - d) +
      normal[1] * (shoe(x, y + EPSILON, z) - d) +
      normal[2] * (shoe(x, y, z + EPSILON) - d)
    if (outwards < 0) flipped++
    shortest = Math.min(shortest, Math.hypot(...u))
    longest = Math.max(longest, Math.hypot(...u))
  }
  console.log({ vertices: sphere.count, worst, flipped, shortest, longest })
})

const output = new Float32Array(positions.length)
for (let i = 0; i < output.length; i++) output[i] = positions[i] - CENTER[i % 3]
writeFileSync(new URL('./shoe.bin', import.meta.url), output)
