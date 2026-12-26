// Engraves a moving drawing: everything is cut again on each frame. Scenes draw in their own units,
// about 300 wide, y up. A line can be drawn over time, then it shines and darkens behind the tool.

import { layText } from './lettering.js'

const FLOATS = 7 // position and radius of both ends, then heat
const WIDTH = 0.5 // radius of a line
const COOLING = 2.2 // per second
const LONGEST = 7 // a line longer than this is cut in parts, for the hand to tremble
const TREMBLE = 0.28

// The same everywhere for a given point, so that still lines stay still and moving ones tremble
const tremble = (x, y) => [
  Math.sin(y * 0.19 + x * 0.071) * TREMBLE + Math.sin(y * 0.53 - x * 0.31) * TREMBLE * 0.4,
  Math.sin(x * 0.17 - y * 0.083 + 2) * TREMBLE + Math.sin(x * 0.47 + y * 0.37) * TREMBLE * 0.4,
]

export const clamp01 = (t) => Math.min(Math.max(t, 0), 1)
export const smooth = (t) => clamp01(t) ** 2 * (3 - 2 * clamp01(t))
export const mix = (a, b, t) => a + (b - a) * t

export class Pen {
  constructor() {
    this.data = new Float32Array(FLOATS * 16384)
    this.count = 0
    this.tips = [] // where a tool cuts now, in mm
  }

  // frame places the scene on the plaque: { x, y, scale }, in mm. presence thins all the lines.
  begin(frame, presence) {
    this.frame = frame
    this.presence = presence
    this.count = 0
    this.tips = []
  }

  place([x, y]) {
    const [dx, dy] = tremble(x, y)
    const { frame } = this
    return [frame.x + (x + dx) * frame.scale, frame.y + (y + dy) * frame.scale]
  }

  cut(a, b, radius, heat) {
    if ((this.count + 1) * FLOATS > this.data.length) {
      const data = new Float32Array(this.data.length * 2)
      data.set(this.data)
      this.data = data
    }
    const r = radius * this.frame.scale * this.presence
    this.data.set([...this.place(a), r, ...this.place(b), r, heat], this.count++ * FLOATS)
  }

  // t is the time since the drawing began, in seconds. The line starts at `at` and takes `for`.
  // hot keeps it bright. gone, from 0 to 1, polishes it out.
  line(points, { t = Infinity, at = 0, for: duration = 0, hot = 0, width = WIDTH, gone = 0 } = {}) {
    this.lines([points], { t, at, for: duration, hot, width, gone })
  }

  lines(
    strokes,
    { t = Infinity, at = 0, for: duration = 0, hot = 0, width = WIDTH, gone = 0 } = {},
  ) {
    if (!(t >= at) || gone >= 1) return
    const radius = width * (1 - gone)
    const lengths = strokes.map((points) =>
      points.reduce(
        (sum, p, i) => (i ? sum + Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) : 0),
        0,
      ),
    )
    const total = lengths.reduce((sum, length) => sum + length, 0) || 1
    const front = duration ? clamp01((t - at) / duration) * total : total
    const heatAt = (length) => {
      const age = t - at - (length / total) * duration
      return age < 6 ? Math.max(hot, 1.4 * Math.exp(-age * COOLING)) : hot
    }
    let cut = 0
    let tip
    for (const points of strokes) {
      if (points.length === 1 && cut <= front) this.cut(points[0], points[0], radius, heatAt(cut))
      for (let i = 1; i < points.length && cut < front; i++) {
        const [a, b] = [points[i - 1], points[i]]
        const length = Math.hypot(b[0] - a[0], b[1] - a[1])
        const parts = Math.max(1, Math.ceil(length / LONGEST))
        for (let k = 0; k < parts && cut < front; k++) {
          const part = length / parts
          const end = Math.min(1, (front - cut) / (part || 1))
          const from = [mix(a[0], b[0], k / parts), mix(a[1], b[1], k / parts)]
          tip = [mix(a[0], b[0], (k + end) / parts), mix(a[1], b[1], (k + end) / parts)]
          this.cut(from, tip, radius, heatAt(cut))
          cut += part
        }
      }
    }
    if (tip && front < total) this.tips.push(this.place(tip))
  }

  dashes([ax, ay], [bx, by], { dash = 3, ...options } = {}) {
    const count = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / dash / 2))
    this.lines(
      Array.from({ length: count }, (_, i) =>
        [i / count, (i + 0.5) / count].map((t) => [mix(ax, bx, t), mix(ay, by, t)]),
      ),
      options,
    )
  }

  arc([x, y], radius, start, end, options) {
    const steps = Math.max(8, Math.ceil((Math.abs(end - start) * radius) / 2.5))
    const [rx, ry] = [radius, radius * (options?.squash ?? 1)]
    this.line(
      Array.from({ length: steps + 1 }, (_, i) => {
        const angle = mix(start, end, i / steps)
        return [x + Math.cos(angle) * rx, y + Math.sin(angle) * ry]
      }),
      options,
    )
  }

  circle(center, radius, options) {
    this.arc(center, radius, Math.PI / 2, -1.5 * Math.PI, options)
  }

  // A filled one
  dot(center, radius, options) {
    this.line([center, center.map((v, i) => v + (i ? 0 : 1e-3))], { ...options, width: radius })
  }

  arrow(a, b, { size = 4, ...options } = {}) {
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
    const side = (turn) => [
      b[0] - Math.cos(angle + turn) * size,
      b[1] - Math.sin(angle + turn) * size,
    ]
    this.lines(
      [
        [a, b],
        [side(0.45), b, side(-0.45)],
      ],
      options,
    )
  }

  text(text, [x, y], size, { align, ...options } = {}) {
    this.lines(layText(text, x, y, size, align), {
      width: Math.min(WIDTH, size * 0.075),
      ...options,
    })
  }

  // A number like on the plaque: I for 1, and - for 0. Goes along an angle.
  binary(digits, [x, y], size, { angle = 0, ...options } = {}) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    const at = (u, v) => [x + c * u - s * v, y + s * u + c * v]
    this.lines(
      [...digits].map((digit, i) => {
        const u = i * size
        return digit === '1'
          ? [at(u, -size * 0.45), at(u, size * 0.45)]
          : [at(u - size * 0.3, 0), at(u + size * 0.3, 0)]
      }),
      options,
    )
  }

  // Lines of the plaque, moved by a function
  art(
    segments,
    move,
    { t = Infinity, at = 0, for: duration = 0, hot = 0, width = WIDTH, gone = 0 } = {},
  ) {
    if (!(t >= at) || gone >= 1) return
    const front = duration ? clamp01((t - at) / duration) * segments.length : segments.length
    for (let i = 0; i < front; i++) {
      const [ax, ay, , bx, by] = segments[i]
      const age = t - at - (i / segments.length) * duration
      const heat = age < 6 ? Math.max(hot, 1.4 * Math.exp(-age * COOLING)) : hot
      this.cut(move([ax, ay]), move([bx, by]), width * (1 - gone), heat)
    }
    if (front < segments.length) {
      const [ax, ay] = segments[Math.floor(front)]
      this.tips.push(this.place(move([ax, ay])))
    }
  }
}
