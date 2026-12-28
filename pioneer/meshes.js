// The solids of the visualizations. A vertex is a position, a normal, how much it is inside of the
// outline (for the figures, above 0.5), and how much it follows the raised hand.

import { smooth } from './vector.js'

export const VERTEX_FLOATS = 8

// A grid of points, folded in 3D. shape gives a position and a normal for u and v, from 0 to 1.
function grid(columns, rows, shape) {
  const vertices = []
  const indices = []
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++) {
      const [position, normal] = shape(i / columns, j / rows)
      vertices.push(...position, ...normal, 1, 0)
      if (i === columns || j === rows) continue
      const a = j * (columns + 1) + i
      const b = a + columns + 1
      indices.push(a, a + 1, b, b, a + 1, b + 1)
    }
  return { vertices, indices }
}

function join(...parts) {
  const vertices = []
  const indices = []
  for (const part of parts) {
    const first = vertices.length / VERTEX_FLOATS
    for (const v of part.vertices) vertices.push(v)
    for (const i of part.indices) indices.push(i + first)
  }
  return { vertices, indices }
}

const around = (u) => [Math.cos(u * 2 * Math.PI), Math.sin(u * 2 * Math.PI)]

const disc = (sides, z, up) =>
  grid(sides, 1, (u, v) => {
    const [c, s] = around(u)
    return [
      [c * v, s * v, z],
      [0, 0, up],
    ]
  })

// Radius 1, from z = 0 to 1, with the radius of the top
const cylinder = (sides, top = 1) =>
  join(
    grid(sides, 1, (u, v) => {
      const [c, s] = around(u)
      const r = 1 + (top - 1) * v
      return [
        [c * r, s * r, v],
        [c, s, 1 - top],
      ]
    }),
    disc(sides, 0, -1),
    ...(top ? [disc(sides, 1, 1)] : []),
  )

// Flat faces need their own normals
function prism(sides) {
  const faces = Array.from({ length: sides }, (_, i) =>
    grid(1, 1, (u, v) => {
      const [c, s] = around((i + u) / sides)
      const [nx, ny] = around((i + 0.5) / sides)
      return [
        [c, s, v],
        [nx, ny, 0],
      ]
    }),
  )
  return join(...faces, disc(sides, 0, -1), disc(sides, 1, 1))
}

export const DISH_DEPTH = 0.3

export const createSolids = () => ({
  sphere: grid(48, 32, (u, v) => {
    const [c, s] = around(u)
    const angle = v * Math.PI
    const p = [c * Math.sin(angle), s * Math.sin(angle), -Math.cos(angle)]
    return [p, p]
  }),
  cylinder: cylinder(20),
  cone: cylinder(24, 0),
  prism: prism(6),
  dish: grid(64, 12, (u, v) => {
    const [c, s] = around(u)
    const slope = 2 * DISH_DEPTH * v
    const length = Math.hypot(slope, 1)
    return [
      [c * v, s * v, DISH_DEPTH * v * v],
      [(-c * slope) / length, (-s * slope) / length, 1 / length],
    ]
  }),
  // From radius 1.25 to 2.2, those of the rings of Saturn
  ring: grid(96, 1, (u, v) => {
    const [c, s] = around(u)
    const r = 1.25 + v * 0.95
    return [
      [c * r, s * r, 0],
      [0, 0, 1],
    ]
  }),
})

// Makes a low relief of a figure of the plaque, like on a medal. The height of the surface solves
// Poisson's equation inside of the outline, up to a flat top, and dips along the lines that separate
// the limbs.

const CELL = 2.5 // units of plaque.svg
const PAD = 8 // cells
const GAP = 12 // units, the widest one that the drawing leaves in an outline
const FLATNESS = 0.82
const THICKNESS = 21 // units, of the relief
const CREASE = 5 // units, the width of a line that separates
const CREASE_HEIGHT = 5 // square of cells
const SMOOTHING = 4 // passes, against the steps of the cells

// The strokes of a drawing, which are where a line ends and another one starts
function splitStrokes(segments) {
  const strokes = []
  let end
  for (const segment of segments) {
    const [ax, ay, , bx, by] = segment
    if (!end || Math.hypot(ax - end[0], ay - end[1]) > 0.5) strokes.push([])
    strokes.at(-1).push(segment)
    end = [bx, by]
  }
  return strokes
}

function blur(values, width) {
  return values.map((_, i) => {
    let sum = 0
    for (const row of [-width, 0, width])
      for (const step of [-1, 0, 1]) sum += values[i + row + step] ?? 0
    return sum / 9
  })
}

// All the lines of the drawing are on the surface, and most of them also dig the relief. flat lists
// the strokes that don't, by their order in the drawing, and isFace tells where none does.
export function createFigure(segments, { feet, hand, flat, isFace }) {
  const digging = splitStrokes(segments)
    .filter((_, i) => !flat.includes(i))
    .flat()
  const xs = segments.flatMap(([ax, , , bx]) => [ax, bx])
  const ys = segments.flatMap(([, ay, , , by]) => [ay, by])
  const left = Math.min(...xs) - PAD * CELL
  const top = Math.min(...ys) - PAD * CELL
  const width = Math.ceil((Math.max(...xs) - left) / CELL) + PAD
  const height = Math.ceil((Math.max(...ys) - top) / CELL) + PAD

  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  context.scale(1 / CELL, 1 / CELL)
  context.translate(-left, -top)
  context.lineCap = 'round'
  // Gives an opacity, in every fourth value
  const draw = (lines, lineWidth) => {
    context.clearRect(left, top, width * CELL, height * CELL)
    context.lineWidth = lineWidth
    context.beginPath()
    for (const [ax, ay, , bx, by] of lines) {
      context.moveTo(ax, ay)
      context.lineTo(bx, by)
    }
    context.stroke()
    return context.getImageData(0, 0, width, height).data
  }
  const ink = draw(segments, GAP)
  const creases = draw(
    digging.filter(([ax, ay]) => !isFace(ax, ay)),
    CREASE,
  )

  const isOutside = new Uint8Array(width * height)
  const queue = [0]
  isOutside[0] = 1
  while (queue.length) {
    const i = queue.pop()
    const x = i % width
    const y = (i - x) / width
    for (const [nx, ny] of [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ]) {
      const n = ny * width + nx
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || isOutside[n] || ink[n * 4 + 3] > 127)
        continue
      isOutside[n] = 1
      queue.push(n)
    }
  }

  // The outline is the middle of these lines
  for (let pass = 0; pass < GAP / 2 / CELL - 0.5; pass++) {
    const previous = isOutside.slice()
    // Diagonals every other time, to go as far in all directions
    const neighbours = [-1, 1, -width, width]
    if (pass % 2) neighbours.push(-width - 1, -width + 1, width - 1, width + 1)
    for (let i = width + 1; i < previous.length - width - 1; i++)
      if (neighbours.some((step) => previous[i + step])) isOutside[i] = 1
  }

  // Over-relaxation converges in a few dozen passes
  const inflated = new Float32Array(width * height)
  for (let pass = 0; pass < 220; pass++)
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x
        if (isOutside[i]) continue
        const goal =
          (inflated[i - 1] + inflated[i + 1] + inflated[i - width] + inflated[i + width] + 2) / 4
        inflated[i] += (goal - inflated[i]) * 1.92
        if (creases[i * 4 + 3] > 127) inflated[i] = Math.min(inflated[i], CREASE_HEIGHT)
      }
  let heights = inflated.map((v) => {
    const round = Math.sqrt(Math.max(v, 0)) * CELL * FLATNESS
    return THICKNESS * Math.tanh(round / THICKNESS)
  })
  // Blurred, for its middle to be a smoother edge than the cells
  let inside = Float32Array.from(isOutside, (v) => 1 - v)
  for (let pass = 0; pass < SMOOTHING; pass++) inside = blur(inside, width)
  for (let pass = 0; pass < SMOOTHING; pass++) heights = blur(heights, width)

  const at = (values, x, y) =>
    values[Math.min(Math.max(y, 0), height - 1) * width + Math.min(Math.max(x, 0), width - 1)]
  const toLocal = (x, y) => [x - feet[0], feet[1] - y]
  const bend = (x, y) => (hand && x < hand.right ? smooth((hand.y - y) / hand.length) : 0)
  const face = (side) => {
    const vertices = []
    const indices = []
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const dx = (at(heights, x + 1, y) - at(heights, x - 1, y)) / (2 * CELL)
        const dy = (at(heights, x, y + 1) - at(heights, x, y - 1)) / (2 * CELL)
        const dz = 1
        const length = Math.hypot(dx, dy, dz)
        const [px, py] = [left + (x + 0.5) * CELL, top + (y + 0.5) * CELL]
        const i = y * width + x
        vertices.push(...toLocal(px, py), heights[i] * side)
        vertices.push(-dx / length, dy / length, (dz / length) * side, inside[i], bend(px, py))
        if (x === width - 1 || y === height - 1) continue
        const corners = [i, i + 1, i + width, i + width + 1]
        if (corners.some((corner) => inside[corner]))
          indices.push(corners[0], corners[1], corners[2], corners[2], corners[1], corners[3])
      }
    return { vertices, indices }
  }

  // The lines of the drawing, on the surface: pairs of [x, y, height, bend]
  const heightAt = (px, py) => {
    const [x, y] = [(px - left) / CELL - 0.5, (py - top) / CELL - 0.5]
    const [i, j] = [Math.floor(x), Math.floor(y)]
    const [u, v] = [x - i, y - j]
    return (
      (at(heights, i, j) * (1 - u) + at(heights, i + 1, j) * u) * (1 - v) +
      (at(heights, i, j + 1) * (1 - u) + at(heights, i + 1, j + 1) * u) * v
    )
  }
  const lines = segments.map(([ax, ay, , bx, by]) =>
    [
      [ax, ay],
      [bx, by],
    ].map(([x, y]) => [...toLocal(x, y), heightAt(x, y), bend(x, y)]),
  )
  return {
    mesh: join(face(1), face(-1)),
    lines,
    pivot: hand ? toLocal(hand.x, hand.y) : [0, 0],
  }
}
