// Rigid bodies without gravity. Solids collide with each other, with the walls of their layer, and
// with the pointer, which is a column as deep as the layer.

import { add, cross, dot, mix, multiply, normalize, rotate, scale, subtract } from './vector.js'

const STEP = 1 / 120
const MAX_STEPS = 12
const TOUCHING = 0.02 // how close to the deepest point the others are part of the contact

const BOUNCE = 0.6
const FRICTION = 0.25
const DRAG = 0.7 // per second, on what is faster than the drift
const DRIFT = 0.12 // the speed that a solid never goes under
const SPIN = 0.18 // the same, for its rotation
const MAX_SPEED = 14
const MAX_SPIN = 10

const POINTER = { radius: 0.5, sides: 8, reach: 0.4 } // reach is per step
const PUSH = 12 // the most speed that the pointer gives

const column = Array.from({ length: POINTER.sides }, (_, i) => {
  const angle = (i / POINTER.sides) * 2 * Math.PI
  return [Math.cos(angle), Math.sin(angle), 0]
})

const random = (range) => (Math.random() - 0.5) * 2 * range
const clampLength = (v, max) => {
  const length = Math.hypot(...v)
  return length > max ? scale(v, max / length) : v
}
const average = (points) =>
  scale(
    points.reduce((sum, point) => add(sum, point)),
    1 / points.length,
  )

// The points that are the furthest in a direction: a corner, an edge or a face
function furthest(points, direction) {
  const distances = points.map((point) => dot(point, direction))
  const distance = Math.max(...distances)
  return { distance, points: points.filter((_, i) => distances[i] > distance - TOUCHING) }
}

// Where two edges are the closest, on the first one and on the second one
function betweenEdges([a, b], [c, d]) {
  const u = subtract(b, a)
  const v = subtract(d, c)
  const w = subtract(a, c)
  const [uu, uv, vv, uw, vw] = [dot(u, u), dot(u, v), dot(v, v), dot(u, w), dot(v, w)]
  const determinant = uu * vv - uv * uv
  if (determinant < 1e-6) return average([a, b, c, d])
  const clamp = (t) => Math.min(Math.max(t, 0), 1)
  const s = clamp((uv * vw - vv * uw) / determinant)
  const t = clamp((uu * vw - uv * uw) / determinant)
  return average([add(a, u, s), add(c, v, t)])
}

function contactPoint(a, b) {
  if (a.length === 1) return a[0]
  if (b.length === 1) return b[0]
  if (a.length === 2 && b.length === 2) return betweenEdges(a, b)
  // An edge or a small face on a larger one
  return average(a.length <= b.length ? a : b)
}

// Two convex solids overlap unless there is an axis on which they don't. The one on which they
// overlap the least is the way out.
function collide(a, b) {
  const offset = subtract(b.center, a.center)
  let best
  const test = (axis) => {
    const normal = dot(axis, offset) < 0 ? scale(axis, -1) : axis
    const front = furthest(a.points, normal)
    const back = furthest(b.points, scale(normal, -1))
    const depth = front.distance + back.distance
    if (depth <= 0) return false
    // A face is a steadier contact than two edges that are almost as deep
    if (!best || depth < best.depth - 1e-3)
      best = { depth, normal, a: front.points, b: back.points }
    return true
  }
  if (!a.normals.every(test) || !b.normals.every(test)) return
  for (const edge of a.edges) {
    for (const other of b.edges) {
      const axis = cross(edge, other)
      if (Math.hypot(...axis) > 0.01 && !test(normalize(axis))) return
    }
  }
  return { normal: best.normal, depth: best.depth, point: contactPoint(best.a, best.b) }
}

class Body {
  constructor(solid, position) {
    this.solid = solid
    this.position = this.previousPosition = position
    this.rotation = normalize([random(1), random(1), random(1), random(1)])
    this.previousRotation = this.rotation
    this.velocity = [random(0.4), random(0.4), 0]
    this.spin = [random(0.5), random(0.5), random(0.5)]
    this.place()
  }

  // In the space of the world
  place() {
    const turn = (v) => rotate(this.rotation, v)
    this.center = this.position
    this.points = this.solid.points.map((point) => add(turn(point), this.position))
    this.normals = this.solid.normals.map(turn)
    this.edges = this.solid.edges.map(turn)
  }

  move(offset) {
    this.center = this.position = add(this.position, offset)
    this.points = this.points.map((point) => add(point, offset))
  }

  advance() {
    this.previousPosition = this.position
    this.previousRotation = this.rotation
    this.velocity = this.settle(clampLength(this.velocity, MAX_SPEED), DRIFT)
    this.spin = this.settle(clampLength(this.spin, MAX_SPIN), SPIN)
    this.position = add(this.position, this.velocity, STEP)
    const change = multiply([...this.spin, 0], this.rotation)
    this.rotation = normalize(add(this.rotation, change, STEP / 2))
    this.place()
  }

  // Slows down to a drift, never to a stop
  settle(v, drift) {
    const speed = Math.hypot(...v)
    if (speed < 1e-6) return [drift, 0, 0]
    const target = drift + (speed - drift) * Math.exp(-STEP * DRAG)
    return scale(v, target / speed)
  }

  velocityAt(point) {
    return add(this.velocity, cross(this.spin, subtract(point, this.position)))
  }

  push(impulse, point) {
    const { mass, inertia } = this.solid
    this.velocity = add(this.velocity, impulse, 1 / mass)
    this.spin = add(this.spin, cross(subtract(point, this.position), impulse), 1 / inertia)
  }

  // How much a push at this point, along this direction, moves it
  give(point, direction) {
    const { mass, inertia } = this.solid
    const lever = cross(subtract(point, this.position), direction)
    return 1 / mass + dot(lever, lever) / inertia
  }
}

// Returns how fast they hit each other. `normal` goes from `body` to the other one, which is a wall or the pointer when it isn't a body
function bounce(body, { normal, point }, { other, velocity = [0, 0, 0] }) {
  const relative = subtract(other ? other.velocityAt(point) : velocity, body.velocityAt(point))
  const approach = dot(relative, normal)
  if (approach >= 0) return 0
  const give = (direction) => body.give(point, direction) + (other?.give(point, direction) ?? 0)
  const strength = (-(1 + BOUNCE) * approach) / give(normal)

  const slide = add(relative, normal, -approach)
  const slip = Math.hypot(...slide)
  let impulse = scale(normal, strength)
  if (slip > 1e-6) {
    const direction = scale(slide, 1 / slip)
    impulse = add(impulse, direction, -Math.min(slip / give(direction), strength * FRICTION))
  }
  body.push(scale(impulse, -1), point)
  other?.push(impulse, point)
  return -approach
}

export class World {
  // `getWalls` returns the planes around a layer, as { normal, distance }: a point is outside when it
  // is further than the distance along the normal.
  constructor({ getWalls, project, onHit }) {
    this.getWalls = getWalls
    this.onHit = onHit // with where it is, how fast, and the bodies
    this.project = project // from the screen to the depth of a body
    this.bodies = []
    this.pointer = { target: null, position: null, velocity: [0, 0] }
    this.time = 0
  }

  add(solid, layer, position) {
    const body = new Body(solid, position)
    body.layer = layer
    this.bodies.push(body)
    return body
  }

  // In the plane of the headline, or null when it's gone
  movePointer(target) {
    this.pointer.target = target
    if (!target) this.pointer.position = null
  }

  update(delta) {
    this.time = Math.min(this.time + delta, STEP * MAX_STEPS)
    while (this.time >= STEP) {
      this.time -= STEP
      this.step()
    }
    const progress = this.time / STEP
    return this.bodies.map((body) => ({
      position: mix(body.previousPosition, body.position, progress),
      rotation: normalize(mix(body.previousRotation, body.rotation, progress)),
    }))
  }

  step() {
    this.stepPointer()
    for (const body of this.bodies) {
      body.advance()
      this.touchPointer(body)
    }
    this.bodies.forEach((a, i) => {
      for (const b of this.bodies.slice(i + 1)) this.touch(a, b)
    })
    // Last, so that nothing ends up out of the room
    for (const body of this.bodies) this.touchWalls(body)
  }

  // Goes to the pointer by small steps, not to jump over a solid
  stepPointer() {
    const { pointer } = this
    if (!pointer.target) return
    pointer.position ??= pointer.target
    const offset = clampLength(subtract(pointer.target, pointer.position), POINTER.reach)
    pointer.position = add(pointer.position, offset)
    pointer.velocity = clampLength(scale(offset, 1 / STEP), PUSH)
  }

  touchPointer(body) {
    const { position, velocity } = this.pointer
    if (!position) return
    // On screen, it touches what it's over, however deep that is
    const [x, y] = this.project(position, body.position[2])
    const { radius } = body.solid
    if (Math.hypot(x - body.position[0], y - body.position[1]) > radius + POINTER.radius) return
    const depths = [body.position[2] - 2 * radius, body.position[2] + 2 * radius]
    const contact = collide(body, {
      center: [x, y, body.position[2]],
      points: column.flatMap((side) =>
        depths.map((z) => [x + side[0] * POINTER.radius, y + side[1] * POINTER.radius, z]),
      ),
      normals: column.slice(0, POINTER.sides / 2).map((_, i) => {
        return normalize(add(column[i], column[i + 1]))
      }),
      edges: [[0, 0, 1]],
    })
    if (!contact) return
    this.onHit(contact.point, bounce(body, contact, { velocity: [...velocity, 0] }), body)
    body.move(scale(contact.normal, -contact.depth))
  }

  touch(a, b) {
    if (a.layer !== b.layer) return
    const distance = Math.hypot(...subtract(a.position, b.position))
    if (distance > a.solid.radius + b.solid.radius) return
    const contact = collide(a, b)
    if (!contact) return
    this.onHit(contact.point, bounce(a, contact, { other: b }), a, b)
    const share = b.solid.mass / (a.solid.mass + b.solid.mass)
    a.move(scale(contact.normal, -contact.depth * share))
    b.move(scale(contact.normal, contact.depth * (1 - share)))
  }

  touchWalls(body) {
    for (const { normal, distance } of this.getWalls(body.layer)) {
      if (dot(body.position, normal) + body.solid.radius < distance) continue
      const side = furthest(body.points, normal)
      const depth = side.distance - distance
      if (depth <= 0) continue
      const point = average(side.points)
      this.onHit(point, bounce(body, { normal, point }, {}), body)
      body.move(scale(normal, -depth))
    }
  }
}
