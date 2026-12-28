export const quartOut = (t) => 1 - (1 - t) ** 4

export const quartIn = (t) => t ** 4

export const circInOut = (t) =>
  t < 0.5 ? (1 - Math.sqrt(1 - (2 * t) ** 2)) / 2 : (Math.sqrt(1 - (2 - 2 * t) ** 2) + 1) / 2

// Goes a bit too far, then comes back
export const backOut = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2

export const backIn = (t) => 1 - backOut(1 - t)

// A number that eases towards its latest target, restarting from wherever it is.
export class Tween {
  constructor(value) {
    this.value = this.from = this.target = value
    this.elapsed = this.duration = 0
  }

  to(target, duration, ease = quartOut) {
    this.from = this.value
    this.target = target
    this.duration = duration
    this.ease = ease
    this.elapsed = 0
    if (!duration) this.value = target
  }

  update(delta) {
    if (this.elapsed >= this.duration) return
    this.elapsed = Math.min(this.elapsed + delta, this.duration)
    const t = this.ease(this.elapsed / this.duration)
    this.value = this.from + (this.target - this.from) * t
  }
}
