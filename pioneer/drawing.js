// Turns the drawing of the plaque into segments, [ax, ay, a radius, bx, by, b radius]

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

// The drawing by part, in its own units: { id: segments }
export function readDrawing(source) {
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement
  const parts = {}
  for (const part of svg.children) {
    parts[part.id] = []
    for (const element of part.querySelectorAll('path, circle')) {
      const radius = Number(element.parentNode.getAttribute('stroke-width')) / 2
      const pairs =
        element.tagName === 'circle' ? readCircle(element) : readPath(element.getAttribute('d'))
      for (const [a, b] of pairs) parts[part.id].push([...a, radius, ...b, radius])
    }
  }
  return parts
}
