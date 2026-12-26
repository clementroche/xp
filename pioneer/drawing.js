// Turns drawings into segments, [ax, ay, a radius, bx, by, b radius], in millimeters from the center
// of the plaque, y up.

const CURVE_STEPS = 8 // of a stroke
const CURVE_LENGTH = 7 // of the lines that replace a curve, in units of plaque.svg
const CIRCLE_STEPS = 64

function* cubic([ax, ay], [bx, by], [cx, cy], [dx, dy]) {
  const length =
    Math.hypot(bx - ax, by - ay) + Math.hypot(cx - bx, cy - by) + Math.hypot(dx - cx, dy - cy)
  const steps = Math.max(4, Math.ceil(length / CURVE_LENGTH))
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const u = 1 - t
    const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    yield [a * ax + b * bx + c * cx + d * dx, a * ay + b * by + c * cy + d * dy]
  }
}

// Pairs of points. Reads only the commands that plaque.svg uses: M, and m, l, c, z.
function* readPath(d) {
  const tokens = d.match(/[a-z]|-?\d+/gi)
  let command
  let point = [0, 0]
  let start = point
  let i = 0
  const next = () => [point[0] + Number(tokens[i++]), point[1] + Number(tokens[i++])]
  while (i < tokens.length) {
    if (/[a-z]/i.test(tokens[i])) command = tokens[i++]
    if (command === 'z') {
      yield [point, start]
      point = start
    } else if (command === 'c') {
      const from = point
      for (const to of cubic(from, next(), next(), next())) {
        yield [point, to]
        point = to
      }
    } else if (command === 'l') {
      const to = next()
      yield [point, to]
      point = to
    } else if (command === 'm' || command === 'M') {
      if (command === 'M') point = [0, 0]
      point = start = next()
    } else throw new Error(`Unexpected ${command} in the drawing`)
  }
}

function* readCircle(circle) {
  const [cx, cy, r] = ['cx', 'cy', 'r'].map((name) => Number(circle.getAttribute(name)))
  const at = (i) => {
    const angle = (i / CIRCLE_STEPS) * 2 * Math.PI
    return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]
  }
  for (let i = 0; i < CIRCLE_STEPS; i++) yield [at(i), at(i + 1)]
}

export function readDrawing(source, scale) {
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement
  const [, , width, height] = svg.getAttribute('viewBox').split(' ').map(Number)
  const place = ([x, y]) => [(x - width / 2) * scale, (height / 2 - y) * scale]
  const segments = []
  for (const element of svg.querySelectorAll('path, circle')) {
    const radius = (Number(element.parentNode.getAttribute('stroke-width')) / 2) * scale
    const pairs =
      element.tagName === 'circle' ? readCircle(element) : readPath(element.getAttribute('d'))
    for (const [a, b] of pairs) segments.push([...place(a), radius, ...place(b), radius])
  }
  return segments
}

const middle = (a, b) => a.map((v, i) => (v + b[i]) / 2)

// The part of a stroke that its point i makes certain: a curve between the middles of its last two
// lines, so that the hand never leaves corners.
export function strokeSegments(stroke, i) {
  if (i === 0) return [[...stroke[0], ...stroke[0]]]
  const to = middle(stroke[i - 1], stroke[i])
  if (i === 1) return [[...stroke[0], ...to]]
  const from = middle(stroke[i - 2], stroke[i - 1])
  const control = stroke[i - 1]
  const segments = []
  let last = from
  for (let step = 1; step <= CURVE_STEPS; step++) {
    const t = step / CURVE_STEPS
    const point = from.map(
      (v, k) => (1 - t) ** 2 * v + 2 * t * (1 - t) * control[k] + t * t * to[k],
    )
    segments.push([...last, ...point])
    last = point
  }
  return segments
}

export const strokeEnd = (stroke) =>
  stroke.length > 1 ? [[...middle(stroke.at(-2), stroke.at(-1)), ...stroke.at(-1)]] : []

export const wholeStroke = (stroke) => [
  ...stroke.flatMap((_, i) => strokeSegments(stroke, i)),
  ...strokeEnd(stroke),
]
