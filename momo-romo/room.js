import { Animation } from './animation.js'
import {
  BACK,
  BOWL,
  CAT,
  FRONT_PROPS,
  GROUND,
  LENGTH,
  MIDDLE,
  MOBILE,
  PETALS,
  PLANT,
  PLATFORMS,
} from './level.js'
import { circInOut, quartIn, Tween } from './tween.js'

const GRAVITY = 15
const JUMP = 7.8
const SPEED = 2.8
const LEAP = 3.6 // sideways, in the air
const MOMO = { size: 1.7, feet: 0.453 } // how far its feet are under its middle, in sizes
const ROMO = 2.6
const REACH = 0.8 // how close Romo passes to move something
const BOWL_REACH = 1.3
const PETALS_DEPTH = 7 // on the paper, over the window

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

// The same share of the way at any frame rate
const ease = (speed, delta) => 1 - Math.exp(-speed * delta)

const createMomo = () => ({
  x: 3.4,
  y: GROUND,
  speedX: 0,
  speedY: 0,
  side: 1,
  isGrounded: true,
  drawing: new Animation('momo', 8, 8, {
    wait: { first: 17, last: 29, duration: 0.1 },
    walk: { first: 5, last: 16, duration: 0.1 },
    turn: { first: 0, last: 4, duration: 0.07 },
    jump: { first: 30, last: 41, duration: 0.09, once: true },
    land: { first: 13, last: 15, duration: 0.07 },
  }),
})

const createRomo = () => ({
  x: 5,
  y: 1,
  side: 1,
  drawing: new Animation('romo', 2, 2, { fly: { first: 0, last: 2, duration: 0.18 } }),
})

export function createRoom(view, bowl) {
  const momo = createMomo()
  const romo = createRomo()
  const cat = {
    x: new Tween(CAT.x),
    y: new Tween(CAT.y),
    state: 'waiting',
    drawing: new Animation('cat', 8, 8, {
      wait: { first: 0, last: 14, duration: 0.09 },
      run: { first: 15, last: 48, duration: 0.09 },
      gone: { first: 63, last: 63, duration: 1 },
    }),
  }
  const plant = new Animation('plant', 4, 4, {
    wait: { first: 0, last: 0, duration: 1 },
    move: { first: 0, last: 15, duration: 0.09 },
  })
  const mobile = new Animation('mobile', 4, 4, {
    wait: { first: 0, last: 0, duration: 1 },
    move: { first: 0, last: 15, duration: 0.09 },
  })
  const petals = new Animation('petals', 8, 8, {
    wait: { first: 63, last: 63, duration: 1 },
    fly: { first: 0, last: 63, duration: 0.07 },
  })
  const passing = new Set() // what Romo is in front of

  // Once each time Romo comes in front of it
  function isPassing(key, x) {
    const isNear = Math.abs(romo.x - x) < REACH
    const isNew = isNear && !passing.has(key)
    if (isNear) passing.add(key)
    else passing.delete(key)
    return isNew
  }

  function scareCat() {
    if (cat.state !== 'waiting') return
    cat.state = 'running'
    cat.drawing.play('run', 'gone').then(() => (cat.state = 'gone'))
    cat.x.to(CAT.x + 2, 2.5, circInOut)
    cat.y.to(CAT.y - 3, 3.1, quartIn)
  }

  function updateMomo(input, delta) {
    const { drawing } = momo
    const direction = Number(input.right) - Number(input.left)

    if (input.jump && momo.isGrounded) {
      momo.isGrounded = false
      momo.speedY = JUMP
      drawing.play('jump')
    }
    input.jump = false

    if (direction && direction !== momo.side) {
      momo.side = direction
      if (momo.isGrounded) drawing.play('turn', 'walk')
    }
    const target = direction * (momo.isGrounded ? SPEED : LEAP)
    momo.speedX += (target - momo.speedX) * ease(momo.isGrounded ? 12 : 4, delta)
    if (momo.isGrounded) {
      if (!direction && drawing.name !== 'wait' && drawing.name !== 'land') drawing.play('wait')
      if (direction && drawing.name === 'wait') drawing.play('walk')
    }

    const lastY = momo.y
    momo.x = clamp(momo.x + momo.speedX * delta, 0.6, LENGTH - 0.6)
    momo.speedY -= GRAVITY * delta
    momo.y += momo.speedY * delta

    // It lands on the first floor that its feet went through
    const floors = PLATFORMS.filter(({ left, right }) => momo.x >= left && momo.x <= right).map(({ y }) => y)
    const floor = [...floors, GROUND].filter((y) => lastY >= y - 0.001 && momo.y <= y).sort((a, b) => b - a)[0]
    if (floor !== undefined) {
      momo.y = floor
      momo.speedY = 0
      if (!momo.isGrounded) drawing.play('land', direction ? 'walk' : 'wait')
    }
    momo.isGrounded = floor !== undefined
  }

  // It flies to the pointer, inside the window
  function updateRomo(target, opening, delta) {
    const [halfWidth, halfHeight] = view.getExtent()
    const x = clamp(target[0], view.camera.x - halfWidth * opening[0] + 0.8, view.camera.x + halfWidth * opening[0] - 0.8)
    const y = clamp(target[1], -halfHeight * opening[1] + 0.6, halfHeight * opening[1] - 0.5)
    const step = (x - romo.x) * ease(5, delta)
    if (Math.abs(x - romo.x) > 0.15) romo.side = Math.sign(x - romo.x)
    romo.x += step
    romo.y += (y - romo.y) * ease(5, delta)
  }

  function updateCamera(opening, delta) {
    const margin = view.getExtent()[0] * opening[0]
    const x = margin * 2 > LENGTH ? LENGTH / 2 : clamp(momo.x, margin - 0.2, LENGTH - margin + 0.2)
    view.camera.x += (x - view.camera.x) * ease(2.5, delta)
  }

  // Cuts a picture to the window that it is seen through
  function cut(picture) {
    const { window: grid, uv } = picture
    if (!grid) return picture
    const ratio = (view.camera.z - picture.z) / (view.camera.z - grid.z)
    const middle = view.camera.x + (grid.x - view.camera.x) * ratio
    const width = grid.width * ratio * 0.98
    const height = grid.height * ratio * 0.98
    const left = Math.max(picture.x - picture.width / 2, middle - width / 2)
    const right = Math.min(picture.x + picture.width / 2, middle + width / 2)
    const top = Math.min(picture.y + picture.height / 2, grid.y * ratio + height / 2)
    const bottom = Math.max(picture.y - picture.height / 2, grid.y * ratio - height / 2)
    if (right <= left || top <= bottom) return
    const u = (x) => uv[0] + ((x - picture.x) / picture.width + 0.5) * (uv[2] - uv[0])
    const v = (y) => uv[1] + (0.5 - (y - picture.y) / picture.height) * (uv[3] - uv[1])
    return {
      ...picture,
      x: (left + right) / 2,
      y: (top + bottom) / 2,
      width: right - left,
      height: top - bottom,
      uv: [u(left), v(top), u(right), v(bottom)],
    }
  }

  const addProps = (props) => {
    for (const picture of props) {
      const visible = cut(picture)
      if (visible) view.addPicture(visible.texture, visible)
    }
  }

  const addMoving = ({ texture, uv }, { x, y, z, size }) =>
    view.addPicture(texture, { x, y, z, width: size, height: size, uv })

  return {
    momo,
    romo,

    // Whether one of them is close enough to the bowl to repair it
    get isAtBowl() {
      return Math.abs(romo.x - BOWL.x) < BOWL_REACH || Math.abs(momo.x - BOWL.x) < BOWL_REACH
    },

    // `target` is where Romo goes, `opening` is half the window in half screens.
    // Nothing reacts to Romo before the room is in view.
    update({ input, target, opening, isPlaying }, delta) {
      updateMomo(input, delta)
      updateRomo(target, opening, delta)
      updateCamera(opening, delta)
      if (isPlaying) {
        if (isPassing('cat', CAT.x)) scareCat()
        if (isPassing('plant', PLANT.x) && plant.name === 'wait') plant.play('move', 'wait')
        if (isPassing('mobile', MOBILE.x) && mobile.name === 'wait') mobile.play('move', 'wait')
        for (const x of PETALS) if (isPassing(x, x) && petals.name === 'wait') petals.play('fly', 'wait')
      }
      this.animate(delta)
    },

    animate(delta) {
      for (const drawing of [momo.drawing, romo.drawing, cat.drawing, plant, mobile, petals]) drawing.update(delta)
      cat.x.update(delta)
      cat.y.update(delta)
    },

    add({ opening, slide, presence }) {
      addProps(BACK)
      if (cat.state !== 'gone') addMoving(cat.drawing, { ...CAT, x: cat.x.value, y: cat.y.value })
      addMoving(mobile, MOBILE)
      addProps(MIDDLE)
      bowl.add(view, { ...BOWL, isOnTable: true })
      if (presence > 0) {
        view.addPicture(momo.drawing.texture, {
          x: momo.x,
          y: momo.y + MOMO.feet * MOMO.size,
          width: MOMO.size * momo.side,
          height: MOMO.size,
          uv: momo.drawing.uv,
          opacity: presence,
        })
        view.addPicture(romo.drawing.texture, {
          x: romo.x,
          y: romo.y,
          z: 0.3,
          width: -ROMO * romo.side,
          height: ROMO,
          uv: romo.drawing.uv,
          opacity: presence,
        })
      }
      addMoving(plant, PLANT)
      addProps(FRONT_PROPS)
      view.addPaper(opening, slide)
      if (petals.name === 'fly') {
        const size = view.getExtent(PETALS_DEPTH)[1] * 2.2
        addMoving(petals, { x: view.camera.x, y: 0, z: PETALS_DEPTH, size })
      }
    },
  }
}
