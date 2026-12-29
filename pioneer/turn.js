// Rotations of the camera

import { Quaternion } from './three/orbit-controls.js'
import { Tween } from './tween.js'
import { add, cross, scale } from './vector.js'

const X = { x: 1, y: 0, z: 0 }
const Z = { x: 0, y: 0, z: 1 }

// From above the plaque, which is the ground: pitch degrees away from its vertical, turned by yaw
export function getTurn({ yaw, pitch }) {
  const [a, b] = [yaw, pitch].map((degrees) => (degrees * Math.PI) / 180)
  const tilt = new Quaternion().setFromAxisAngle(X, b)
  return new Quaternion().setFromAxisAngle(Z, a).multiply(tilt)
}

function rotate(v, { x, y, z, w }) {
  const side = scale(cross([x, y, z], v), 2)
  return add(v, scale(side, w), cross([x, y, z], side))
}

// To the right, the top and the back of the camera
export const getAxes = (turn) =>
  [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((v) => rotate(v, turn))

// Same as a tween, for a rotation
export class Turn {
  constructor(value) {
    this.value = value.clone()
    this.from = value.clone()
    this.target = value.clone()
    this.progress = new Tween(1)
  }

  get isMoving() {
    return this.progress.elapsed < this.progress.duration
  }

  to(target, duration, ease) {
    this.from.copy(this.value)
    this.target.copy(target)
    this.progress.value = 0
    this.progress.to(1, duration, ease)
    if (!duration) this.value.copy(target)
  }

  update(delta) {
    if (!this.isMoving) return
    this.progress.update(delta)
    this.value.slerpQuaternions(this.from, this.target, this.progress.value)
  }
}
