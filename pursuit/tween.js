export const easeOut = (t) => 1 - (1 - t) ** 2

// Overshoots, then settles. Same curve as GSAP's Elastic.easeOut.config(1, 0.3).
export const elasticOut = (t) =>
  t === 1 ? 1 : 1 + 2 ** (-10 * t) * Math.sin(((t - 0.075) * 2 * Math.PI) / 0.3)

// A number that eases towards its latest target, restarting from wherever it is.
export class Tween {
  constructor(value) {
    this.value = this.from = this.target = value
    this.elapsed = this.duration = 0
  }

  to(target, duration, ease = easeOut) {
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
