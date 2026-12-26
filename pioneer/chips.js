// Chips of metal that fly off the tool, fall on the plaque, then vanish.

const MAX = 400
const GRAVITY = 900 // mm per second², slower than real for the eye to follow
const LIFE = 1.6 // seconds
const FLOATS = 6 // position, size, spin

const spread = (amount) => (Math.random() - 0.5) * amount

export class Chips {
  constructor() {
    this.list = []
    this.data = new Float32Array(MAX * FLOATS)
  }

  get count() {
    return this.list.length
  }

  // direction is where the tool goes
  spawn([x, y, z], [dx, dy]) {
    if (this.list.length === MAX) this.list.shift()
    this.list.push({
      position: [x, y, z],
      velocity: [dx * 45 + spread(90), dy * 45 + spread(90), 50 + Math.random() * 110],
      size: 0.18 + Math.random() * 0.4,
      spin: [Math.random() * 6, Math.random() * 6],
      turn: [spread(16), spread(30)],
      age: Math.random() * 0.4,
    })
  }

  update(delta, ground) {
    this.list = this.list.filter((chip) => (chip.age += delta) < LIFE)
    this.list.forEach((chip, i) => {
      const { position, velocity, spin, turn } = chip
      velocity[2] -= GRAVITY * delta
      for (let k = 0; k < 3; k++) position[k] += velocity[k] * delta
      if (position[2] < ground) {
        position[2] = ground
        velocity[2] *= -0.3
        for (const v of [velocity, turn]) v[0] *= 0.5
        velocity[1] *= 0.5
        turn[1] *= 0.5
      }
      spin[0] += turn[0] * delta
      spin[1] += turn[1] * delta
      const fade = Math.min(1, (LIFE - chip.age) * 3)
      this.data.set([...position, chip.size * fade, ...spin], i * FLOATS)
    })
  }
}
