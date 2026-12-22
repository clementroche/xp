// Bakes the mold to shoe.bin, on a regular grid: how far each cell is from the shoe, and when
// latex poured on the laces gets there. Run it again after changing shape.js:
//
//   node latex/shoe/generate.js

import { writeFileSync } from 'node:fs'
import { shoe } from './shape.js'

// Keep in sync with scene.wgsl
const SIZE = [144, 72, 56]
const CELL = 3.7 / 144
const CENTER = [0, 0.74, 0]
const RANGE = 0.5 // distances are clamped to it

const POUR = [0.05, 0.42, 0] // where the latex lands, from the centre
const BAND = 0.07 // how far around the surface the latex can flow

const [NX, NY, NZ] = SIZE
const COUNT = NX * NY * NZ
const cell = (x, y, z) => x + NX * (y + NY * z)
const position = (i) => {
  const [x, y, z] = [i % NX, Math.floor(i / NX) % NY, Math.floor(i / (NX * NY))]
  return [x, y, z].map((v, c) => (v + 0.5 - SIZE[c] / 2) * CELL)
}

const distances = new Float32Array(COUNT)
for (let i = 0; i < COUNT; i++) {
  const [x, y, z] = position(i).map((v, c) => v + CENTER[c])
  const d = shoe(x, y, z)
  // the shape only approximates distances, dividing by the slope makes the skin even
  const E = 0.002
  const slope = Math.hypot(shoe(x + E, y, z) - d, shoe(x, y + E, z) - d, shoe(x, y, z + E) - d) / E
  distances[i] = d / Math.min(Math.max(slope, 0.4), 4)
}

// smooth random values, to make some paths faster than others and get fingers of latex
const hash = (x, y) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return v - Math.floor(v)
}
const noise = (x, y) => {
  const [ix, iy] = [Math.floor(x), Math.floor(y)]
  const [u, v] = [x - ix, y - iy].map((t) => t * t * (3 - 2 * t))
  const [a, b] = [0, 1].map((k) => hash(ix, iy + k) * (1 - u) + hash(ix + 1, iy + k) * u)
  return a * (1 - v) + b * v
}

// Shortest paths along the surface, where going down is faster than going up
const arrivals = new Float32Array(COUNT).fill(Infinity)
const heap = [] // [time, cell], smallest time first
function push(entry) {
  let i = heap.push(entry) - 1
  while (i > 0) {
    const parent = (i - 1) >> 1
    if (heap[parent][0] <= entry[0]) break
    heap[i] = heap[parent]
    i = parent
  }
  heap[i] = entry
}
function pop() {
  const first = heap[0]
  const last = heap.pop()
  if (heap.length === 0) return first
  let i = 0
  for (;;) {
    let child = i * 2 + 1
    if (child >= heap.length) break
    if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++
    if (heap[child][0] >= last[0]) break
    heap[i] = heap[child]
    i = child
  }
  heap[i] = last
  return first
}

const steps = []
for (let z = -2; z <= 2; z++)
  for (let y = -2; y <= 2; y++)
    for (let x = -2; x <= 2; x++) if (x || y || z) steps.push([x, y, z, Math.hypot(x, y, z) * CELL])

let start = 0
let closest = Infinity
for (let i = 0; i < COUNT; i++) {
  if (Math.abs(distances[i]) > CELL) continue
  const d = Math.hypot(...position(i).map((v, c) => v - POUR[c]))
  if (d < closest) [start, closest] = [i, d]
}

function spread(allowed, cost) {
  while (heap.length) {
    const [time, i] = pop()
    if (time > arrivals[i]) continue
    const [x, y, z] = [i % NX, Math.floor(i / NX) % NY, Math.floor(i / (NX * NY))]
    for (const [dx, dy, dz, length] of steps) {
      const [nx, ny, nz] = [x + dx, y + dy, z + dz]
      if (nx < 0 || ny < 0 || nz < 0 || nx >= NX || ny >= NY || nz >= NZ) continue
      const n = cell(nx, ny, nz)
      if (!allowed(n)) continue
      const next = time + cost(i, length, (dy * CELL) / length)
      if (next < arrivals[n]) {
        arrivals[n] = next
        push([next, n])
      }
    }
  }
}

arrivals[start] = 0
push([0, start])
spread(
  (i) => Math.abs(distances[i]) < BAND,
  (i, length, up) => {
    const [x, y, z] = position(i)
    const finger = noise(x * 6 + 20, z * 6 + y * 0.8 + 20)
    return length * (1 + 0.6 * up) * (0.6 + 1.1 * finger)
  },
)
let longest = 0
for (const time of arrivals) if (time < Infinity) longest = Math.max(longest, time)

// the rest of the grid takes the value of the closest cell of the surface
const known = arrivals.slice()
arrivals.fill(Infinity)
const sources = new Int32Array(COUNT).fill(-1)
let edge = []
for (let i = 0; i < COUNT; i++) if (known[i] < Infinity) edge.push((sources[i] = i))
while (edge.length) {
  const next = []
  for (const i of edge) {
    const [x, y, z] = [i % NX, Math.floor(i / NX) % NY, Math.floor(i / (NX * NY))]
    for (const [dx, dy, dz] of steps) {
      const [nx, ny, nz] = [x + dx, y + dy, z + dz]
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1) continue
      if (nx < 0 || ny < 0 || nz < 0 || nx >= NX || ny >= NY || nz >= NZ) continue
      const n = cell(nx, ny, nz)
      if (sources[n] >= 0) continue
      sources[n] = sources[i]
      next.push(n)
    }
  }
  edge = next
}
let smooth = Float32Array.from(sources, (i) => known[i])
for (let pass = 0; pass < 3; pass++) {
  for (const stride of [1, NX, NX * NY]) {
    const before = smooth
    smooth = before.map((v, i) => (v * 2 + (before[i - stride] ?? v) + (before[i + stride] ?? v)) / 4)
  }
}

// how long it takes to cover everything, then distances, then arrivals from 0 to 1
const output = new ArrayBuffer(4 + COUNT * 3)
new Float32Array(output, 0, 1)[0] = longest
const outDistances = new Int16Array(output, 4, COUNT)
const outArrivals = new Uint8Array(output, 4 + COUNT * 2, COUNT)
for (let i = 0; i < COUNT; i++) {
  outDistances[i] = Math.round(Math.min(Math.max(distances[i] / RANGE, -1), 1) * 32767)
  outArrivals[i] = Math.round(Math.min(smooth[i] / longest, 1) * 255)
}
writeFileSync(new URL('./shoe.bin', import.meta.url), new Uint8Array(output))
console.log({ longest, bytes: output.byteLength })
