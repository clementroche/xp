// Writes a text along the outline of a shape. The outline is new at every frame, so each of its
// lines looks for the text that was there at the last one, and continues it.

import { createContour } from './contour.js'

export const FLOATS = 20 // for each letter
const SIZE = 0.076 // of the text, in units of the shape
const FLOW = 1 // ems per second
const SHORTEST = 2.5 // ems, no text on lines under this
const SAMPLES = 64 // of a line, to find where its text was
const FADE = 0.2 // ems, where a line ends
const AWAY = 0.03 // from the surface, to see if a letter is hidden

const clamp = (value) => Math.min(Math.max(value, 0), 1)

// The points of a line on the screen, and how many ems of text fit before each one
function project({ points, normals, closed }, camera) {
  const count = points.length / 3 + (closed ? 1 : 0)
  const line = {
    count,
    closed,
    points: new Float32Array(count * 3),
    screen: new Float32Array(count * 2),
    scale: new Float32Array(count),
    seen: new Float32Array(count * 3),
    before: new Float32Array(count),
  }
  const { eye, right, up, forward, focal, center, near, far } = camera
  for (let i = 0; i < count; i++) {
    const v = (i * 3) % points.length
    for (let axis = 0; axis < 3; axis++) line.points[i * 3 + axis] = points[v + axis]
    const x = points[v] - eye[0]
    const y = points[v + 1] - eye[1]
    const z = points[v + 2] - eye[2]
    const scale = focal / (x * forward[0] + y * forward[1] + z * forward[2])
    line.scale[i] = scale
    line.screen[i * 2] = center[0] + (x * right[0] + y * right[1] + z * right[2]) * scale
    line.screen[i * 2 + 1] = center[1] - (x * up[0] + y * up[1] + z * up[2]) * scale

    const nx = x + normals[v] * AWAY
    const ny = y + normals[v + 1] * AWAY
    const nz = z + normals[v + 2] * AWAY
    const depth = nx * forward[0] + ny * forward[1] + nz * forward[2]
    const closer = depth - AWAY
    line.seen[i * 3] = center[0] + ((nx * right[0] + ny * right[1] + nz * right[2]) * focal) / depth
    line.seen[i * 3 + 1] = center[1] - ((nx * up[0] + ny * up[1] + nz * up[2]) * focal) / depth
    line.seen[i * 3 + 2] = (far * (closer - near)) / ((far - near) * closer)

    if (i > 0) {
      const length = Math.hypot(
        line.screen[i * 2] - line.screen[i * 2 - 2],
        line.screen[i * 2 + 1] - line.screen[i * 2 - 1],
      )
      line.before[i] = line.before[i - 1] + length / (scale * SIZE)
    }
  }
  line.length = line.before[count - 1]
  return line
}

const distance = (a, i, b, j) =>
  (a[i * 3] - b[j * 3]) ** 2 +
  (a[i * 3 + 1] - b[j * 3 + 1]) ** 2 +
  (a[i * 3 + 2] - b[j * 3 + 2]) ** 2

function nearest(line, points, i) {
  let best = 0
  let closest = Infinity
  for (let j = 0; j < line.count; j++) {
    const far = distance(line.points, j, points, i)
    if (far < closest) [closest, best] = [far, j]
  }
  return [best, closest]
}

// Starts a closed line from another of its points
function startFrom({ points, normals }, index) {
  const cut = index * 3
  return {
    points: [...points.slice(cut), ...points.slice(0, cut)],
    normals: [...normals.slice(cut), ...normals.slice(0, cut)],
    closed: true,
  }
}

// How much text comes before the line, from the text that was the closest to its points
function findPhase(line, previous, textLength) {
  let x = 0
  let y = 0
  const step = Math.max(1, Math.floor(line.count / SAMPLES))
  for (let i = 0; i < line.count; i += step) {
    let closest = Infinity
    let found
    let at = 0
    for (const other of previous) {
      const [j, far] = nearest(other, line.points, i)
      if (far < closest) [closest, found, at] = [far, other, j]
    }
    if (!found) return 0
    // Between two points of the other line
    const j = Math.min(at, found.count - 2)
    let along = 0
    let square = 0
    for (let axis = 0; axis < 3; axis++) {
      const side = found.points[j * 3 + 3 + axis] - found.points[j * 3 + axis]
      along += side * (line.points[i * 3 + axis] - found.points[j * 3 + axis])
      square += side * side
    }
    const amount = square ? Math.min(Math.max(along / square, -1), 1) : 0
    const text = found.phase + found.before[j] + (found.before[j + 1] - found.before[j]) * amount
    const angle = ((text - line.before[i]) / textLength) * Math.PI * 2
    const weight = 1 / (1e-3 + closest)
    x += Math.cos(angle) * weight
    y += Math.sin(angle) * weight
  }
  return (Math.atan2(y, x) / (Math.PI * 2)) * textLength
}

export function createWriter(shape) {
  const contours = shape.round.map(createContour)
  let previous = [] // the lines of each part

  function follow(line, camera, before, textLength) {
    if (line.closed && before.length) {
      // Its two ends meet where they did
      let start = 0
      let closest = Infinity
      const points = Float32Array.from(line.points)
      for (const other of before) {
        const [i, far] = nearest({ points, count: points.length / 3 }, other.points, 0)
        if (far < closest) [closest, start] = [far, i]
      }
      if (start) line = startFrom(line, start)
    }
    const projected = project(line, camera)
    projected.phase = before.length ? findPhase(projected, before, textLength) : 0
    return projected
  }

  function write(line, text, data, count) {
    let i = 0
    const point = (ems) => {
      while (i < line.count - 2 && line.before[i + 1] < ems) i++
      while (i > 0 && line.before[i] > ems) i--
      const length = line.before[i + 1] - line.before[i]
      return [i, length ? clamp((ems - line.before[i]) / length) : 0]
    }
    const read = (values, size, [i, amount], axis) => {
      const from = values[i * size + axis]
      return from + (values[(i + 1) * size + axis] - from) * amount
    }

    for (let turn = Math.floor(line.phase / text.length); ; turn++) {
      const shift = turn * text.length - line.phase
      if (shift > line.length) return count
      for (const { start, width, cell } of text.letters) {
        const from = shift + start
        const to = from + width
        if (from < 0) continue
        if (to > line.length || (count + 1) * FLOATS > data.length) break
        const first = point(from)
        const middle = point((from + to) / 2)
        const last = point(to)
        const x = read(line.screen, 2, last, 0) - read(line.screen, 2, first, 0)
        const y = read(line.screen, 2, last, 1) - read(line.screen, 2, first, 1)
        // Between the line and the chord under the letter, for the corners
        const place = (axis) =>
          read(line.screen, 2, middle, axis) / 2 +
          (read(line.screen, 2, first, axis) + read(line.screen, 2, last, axis)) / 4
        const end = clamp(Math.min(from, line.length - to) / FADE)

        const at = count * FLOATS
        data[at] = place(0)
        data[at + 1] = place(1)
        data[at + 2] = read(line.scale, 1, middle, 0) * SIZE * end
        data[at + 3] = Math.atan2(y, x)
        data[at + 4] = cell[0]
        data[at + 5] = cell[1]
        const seen = [point(from - 0.3), middle, point(to + 0.3)]
        seen.forEach((place, sample) => {
          for (let axis = 0; axis < 3; axis++)
            data[at + 8 + sample * 4 + axis] = read(line.seen, 3, place, axis)
        })
        count++
      }
    }
  }

  // Fills the letters, and returns how many there are
  return (camera, text, delta, data) => {
    const parts = [
      ...contours.map((contour) => contour(camera.eye)),
      ...shape.lines.map((line) => [line]),
    ]
    let count = 0
    previous = parts.map((lines, part) => {
      const before = previous[part] ?? []
      return lines.map((line) => {
        const projected = follow(line, camera, before, text.length)
        projected.phase -= FLOW * delta
        if (projected.length > SHORTEST) count = write(projected, text, data, count)
        return projected
      })
    })
    return count
  }
}
