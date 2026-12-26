// Plays the scenes above the plaque, and keeps their labels in place.

import { SCENES } from './scenes.js'
import { Tween } from './tween.js'
import { add, clamp, normalize, subtract } from './vector.js'

const LEAVE = 0.45 // seconds
const RISE = 1
const OVERSHOOT = 1.1
const IDLE = 4 // seconds after which a still pointer doesn't count
const REACH = 130 // px, from the pointer to what it picks

const settle = (t) => 1 + (OVERSHOOT + 1) * (t - 1) ** 3 + OVERSHOOT * (t - 1) ** 2

export class Show {
  // toMillimeters and scale go from the units of plaque.svg to the plaque, top is its height
  constructor(stage, labels, { drawing, figures, toMillimeters, scale, top }) {
    this.stage = stage
    this.labels = labels // the element that holds them
    this.top = top
    this.world = { stage, drawing, figures, place: toMillimeters, scale }
    this.presence = new Tween(0)
    this.index = -1 // of the scene, -1 when closed
    this.shown = -1
    this.clock = 0
    this.movedAt = -Infinity
  }

  get isOpen() {
    return this.index >= 0
  }

  get isVisible() {
    return this.isOpen || this.presence.value > 0
  }

  open(index) {
    const isEmpty = !this.isVisible
    this.index = index
    if (isEmpty) this.enter()
    else this.presence.to(0, LEAVE)
  }

  enter() {
    this.shown = this.index
    this.time = -0.35 // the camera leaves first
    this.memory = {}
    this.movedAt = -Infinity
    this.presence.to(1, 0.3)
  }

  close() {
    this.index = -1
    this.presence.to(0, LEAVE)
  }

  point(position) {
    this.pointer = position // px
    this.movedAt = this.clock
  }

  update(delta, { eye, target, project, size }) {
    this.clock += delta
    this.presence.update(delta)
    if (this.isOpen && this.presence.value === 0) this.enter()
    const { stage, presence, top } = this
    this.time += delta
    stage.begin(presence.value)
    const pointer = this.clock - this.movedAt < IDLE ? this.pointer : undefined
    const lift = (p) => add(p, [0, 0, top])
    const { time } = this
    SCENES[this.shown].draw({
      ...this.world,
      delta,
      time: Math.max(time, 0),
      memory: this.memory,
      isNarrow: size[0] < 700,
      toEye: normalize(subtract(eye, target)),
      pointer: pointer && pointer.map((v, i) => v / size[i]),
      rise: (delay) => settle(clamp((time - delay) / RISE, 0, 1)) * presence.value,
      // Which of these points is under the pointer. Without one, each has its turn.
      pick(points, seconds) {
        if (!pointer) return time < 2 ? -1 : Math.floor((time - 2) / seconds) % points.length
        const away = points.map((p) => {
          const [x, y] = project(lift(p))
          return Math.hypot(x - pointer[0], y - pointer[1])
        })
        const least = Math.min(...away)
        return least < REACH ? away.indexOf(least) : -1
      },
    })
    this.placeLabels((p) => project(lift(p)), size[0])
  }

  placeLabels(project, width) {
    const { labels, stage } = this
    while (labels.children.length < stage.labels.length) {
      const label = document.createElement('div')
      label.append(document.createElement('span'), document.createElement('small'))
      labels.append(label)
    }
    ;[...labels.children].forEach((element, i) => {
      const label = stage.labels[i]
      element.style.opacity = label ? clamp(label.alpha, 0, 1) : 0
      if (!label) return
      const [name, detail] = element.children
      if (name.textContent !== label.text) name.textContent = label.text
      if (detail.textContent !== label.detail) detail.textContent = label.detail
      const [x, y] = project(label.position)
      const room = element.offsetWidth / 2 + 8
      const left = clamp(x, room, Math.max(width - room, room))
      const anchor = label.centered ? -50 : label.below ? 0 : -100
      element.style.transform = `translate(${left}px, ${y}px) translate(-50%, ${anchor}%)`
    })
  }
}
