// Plays drawings one after the other, from a sheet where they are laid out in a grid.

export class Animation {
  // `clips` are { first, last, duration } by name, with the duration of one drawing in seconds
  constructor(texture, columns, rows, clips) {
    this.texture = texture
    this.columns = columns
    this.rows = rows
    this.clips = clips
    this.queue = []
    this.play(Object.keys(clips)[0])
  }

  // The last clip loops, or stays on its last drawing. Resolves once the ones before it are done.
  play(...names) {
    this.resolve?.()
    this.queue = names
    this.start()
    return new Promise((resolve) => (this.resolve = resolve))
  }

  start() {
    this.name = this.queue.shift()
    this.clip = this.clips[this.name]
    this.frame = this.clip.first
    this.elapsed = 0
  }

  update(delta) {
    this.elapsed += delta
    while (this.elapsed >= this.clip.duration) {
      this.elapsed -= this.clip.duration
      if (this.frame < this.clip.last) this.frame++
      else if (this.queue.length) this.start()
      else {
        if (!this.clip.once) this.frame = this.clip.first
        this.resolve?.()
        this.resolve = undefined
      }
    }
  }

  // Half a pixel in, so the neighbours don't show on the edges
  get uv() {
    const column = this.frame % this.columns
    const row = Math.floor(this.frame / this.columns)
    const edge = 0.5 / 2048
    return [
      column / this.columns + edge,
      row / this.rows + edge,
      (column + 1) / this.columns - edge,
      (row + 1) / this.rows - edge,
    ]
  }
}
