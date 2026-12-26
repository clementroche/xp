// Plays the scenes: polishes a part of the plaque, and engraves there what it means.

import { clamp01, Pen, smooth } from './pen.js'
import { wrapText } from './lettering.js'
import { SCENES } from './scenes.js'
import { Tween } from './tween.js'

const SCALE = 0.3 // mm for a unit of a scene
const HALF_WIDTH = 150 // units
const TOP = 100
const ROOM = [103, 74] // half of what can be polished, in mm
const LEAVE = 0.35 // seconds to polish a scene out
const TRAVEL = 1.3 // seconds for the camera to come
const IDLE = 4 // seconds after which a still pointer doesn't count
const WRITING = 0.02 // seconds per letter

// The text gets bigger on narrow screens
const LAYOUTS = {
  wide: { bottom: -100, title: 8, text: 6.4, leading: 12, first: -64, width: 284 },
  tall: { bottom: -166, title: 11, text: 10.4, leading: 19, first: -70, width: 284 },
}

const clamp = (v, min, max) => Math.min(Math.max(v, min), max)

export class Explanation {
  constructor(drawing, toMillimeters) {
    this.drawing = drawing
    this.toMillimeters = toMillimeters // from the units of plaque.svg
    this.pen = new Pen()
    this.presence = new Tween(0) // of the lines
    this.polish = new Tween(0)
    this.layout = LAYOUTS.wide
    this.time = 0
    this.index = -1 // of the scene, -1 when closed
    this.step = 0
    this.frame = this.getFrame(SCENES[0])
  }

  get isOpen() {
    return this.index >= 0
  }

  get isVisible() {
    return this.isOpen || this.presence.value > 0 || this.polish.value > 0
  }

  get text() {
    return this.isOpen ? SCENES[this.index].steps[this.step] : ''
  }

  // Where a scene goes on the plaque, in mm: its origin and scale, then its center and half size
  getFrame({ focus, scale = SCALE }) {
    const { bottom } = this.layout
    const half = [HALF_WIDTH * scale, ((TOP - bottom) / 2) * scale]
    const center = this.toMillimeters(focus).map((v, i) =>
      clamp(v, half[i] - ROOM[i], ROOM[i] - half[i]),
    )
    return { scale, half, center, x: center[0], y: center[1] - ((TOP + bottom) / 2) * scale }
  }

  setTall(isTall) {
    this.layout = isTall ? LAYOUTS.tall : LAYOUTS.wide
    if (this.isOpen) this.frame = this.getFrame(SCENES[this.index])
  }

  open(index) {
    const wasVisible = this.isVisible
    this.index = index
    this.step = 0
    this.wait = wasVisible ? LEAVE : 0 // for the last scene to go
    if (wasVisible) this.leave()
    else this.enter()
    return this.getFrame(SCENES[index])
  }

  enter() {
    this.wait = 0
    this.frame = this.getFrame(SCENES[this.index])
    this.shown = this.index
    this.memory = {}
    this.previousText = ''
    this.pointedAt = -Infinity
    this.starts = [this.time + TRAVEL * 0.8]
    this.presence.to(1, 0)
    this.polish.to(1, TRAVEL)
  }

  leave() {
    this.presence.to(0, LEAVE)
    this.polish.to(0, LEAVE * 1.6)
  }

  close() {
    this.index = -1
    this.wait = 0
    this.leave()
  }

  goTo(step) {
    this.previousText = this.text
    this.step = step
    this.starts.length = step
    this.starts[step] = Math.max(this.time, this.starts[0] ?? 0)
    this.pointedAt = -Infinity
  }

  point(position) {
    this.pointer = position
    this.pointedAt = this.time
  }

  update(delta) {
    this.time += delta
    this.presence.update(delta)
    this.polish.update(delta)
    if (this.wait && (this.wait -= delta) <= 0) this.enter()
    const { pen, frame, time } = this
    pen.begin(frame, this.presence.value)
    if (!this.presence.value) return

    const scene = SCENES[this.shown]
    const since = (step) => (step in this.starts ? time - this.starts[step] : -1)
    scene.draw(pen, {
      since,
      delta,
      drawing: this.drawing,
      memory: this.memory,
      pointer: this.getPointer(),
    })
    this.write(scene, since(this.starts.length - 1))
  }

  getPointer() {
    if (!this.pointer || this.time - this.pointedAt > IDLE) return undefined
    const { x, y, scale } = this.frame
    const point = [(this.pointer[0] - x) / scale, (this.pointer[1] - y) / scale]
    const isInside =
      Math.abs(point[0]) < HALF_WIDTH && point[1] < TOP && point[1] > this.layout.bottom
    return isInside ? point : undefined
  }

  write(scene, t) {
    const { pen, layout } = this
    const start = this.time - this.starts[0]
    pen.text(scene.title.toUpperCase(), [-142, 98 - layout.title], layout.title, {
      t: start,
      for: 0.6,
      width: 0.6,
    })
    // How far the explanation is
    const step = this.starts.length - 1
    scene.steps.forEach((_, i) => {
      const x = 141 - (scene.steps.length - 1 - i) * 9
      pen.line(
        [
          [x, 97 - layout.title],
          [x, 97],
        ],
        { t: start, at: 0.4, hot: i === step ? 1 : 0 },
      )
    })

    const lay = (text, options) => {
      let written = 0
      wrapText(text.toUpperCase(), layout.text, layout.width).forEach((line, i) => {
        pen.text(line, [-142, layout.first - i * layout.leading], layout.text, {
          ...options,
          at: 0.25 + written * WRITING,
          for: line.length * WRITING,
        })
        written += line.length
      })
    }
    const gone = smooth(t / 0.25)
    if (this.previousText && gone < 1) lay(this.previousText, { gone: clamp01(gone) })
    lay(scene.steps[step], { t })
  }
}

// The scene that a point of plaque.svg opens, or -1
export const findScene = ([x, y]) =>
  SCENES.findIndex(
    ({ area: [left, top, right, bottom] }) => x > left && y > top && x < right && y < bottom,
  )
