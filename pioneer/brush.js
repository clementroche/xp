// Turns the raw path of the pointer into the ink of tldraw's draw tool: a line that trails a little
// behind the hand to smooth it, thick when slow and thin when fast. The technique is the one of
// perfect-freehand, by Steve Ruiz. Here each point is final once added, since metal can't be uncut.

const SIZE = 0.62 // mm, which looks like the medium size of tldraw when the whole plaque is visible
const FOLLOW = 0.456 // how much of the way to the pointer each point goes
const CHANGE = 0.275 // how fast the pressure follows the speed
const THINNING = 0.5
const START = 0.35 // pressure. A hand starts slowly, that would leave a blob
const PEN = { size: SIZE * 1.2, thinning: 0.62 } // with real pressure

const mix = (a, b, t) => a + (b - a) * t
const easeOutSine = (t) => Math.sin((t * Math.PI) / 2)
const penEasing = (t) => mix(t, easeOutSine(t), 0.35)

export class Brush {
  constructor(point, pressure) {
    this.point = this.input = point
    this.pressure = pressure ?? START
    this.started = false
    this.isPen = pressure !== undefined
  }

  get radius() {
    if (this.isPen) return PEN.size * penEasing(0.5 + PEN.thinning * (this.pressure - 0.5))
    return SIZE * easeOutSine(0.5 + THINNING * (this.pressure - 0.5))
  }

  // Returns the next [x, y, radius] of the line, if the pointer moved enough to add one.
  move(input, pressure) {
    this.input = input
    const point = this.point.map((v, i) => mix(v, input[i], FOLLOW))
    const distance = Math.hypot(point[0] - this.point[0], point[1] - this.point[1])
    // The first moves of a hand are noise
    if (distance < (this.started ? 1e-3 : SIZE * 0.6)) return undefined
    this.started = true
    const speed = Math.min(1, distance / SIZE)
    this.pressure = mix(this.pressure, this.isPen ? pressure : 1 - speed, speed * CHANGE)
    this.point = point
    return [...point, this.radius]
  }

  // The line catches up with the pointer when it leaves
  end() {
    return this.started ? [...this.input, this.radius] : undefined
  }
}
