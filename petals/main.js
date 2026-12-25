import { createField } from './field.js'
import { Tween } from './tween.js'

const DRIFT = 1.4 // per second, how fast the camera flies
const WHEEL = 0.02 // per pixel
const TOUCH = 0.24
const HEIGHT = 7.2
const AHEAD = 44 // where the camera looks
const LOOK = { x: 1.6, y: 1 } // how far the pointer moves the camera

const expoOut = (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t))

const canvas = document.querySelector('canvas')
const scroll = new Tween(0)
const look = { x: new Tween(0), y: new Tween(0) }

// The bends of the river, without the small ones. Keep in sync with scene.wgsl
const getRiver = (s) => 7 * Math.sin(s * 0.045) + 4 * Math.sin(s * 0.0273 + 1.3)

function push(distance, duration) {
  scroll.to(scroll.value + distance, duration, expoOut)
}

function onWheel({ deltaY, deltaMode, ctrlKey }) {
  if (!ctrlKey) push(deltaY * [1, 100 / 6, window.innerHeight][deltaMode] * WHEEL, 1)
}

let touch
function onTouch({ type, targetTouches }) {
  const y = targetTouches[0].clientY
  if (type === 'touchmove') push((touch - y) * TOUCH, 2)
  touch = y
}

function onMouseMove({ clientX, clientY }) {
  look.x.to((clientX / window.innerWidth) * 2 - 1, 4, expoOut)
  look.y.to(1 - (clientY / window.innerHeight) * 2, 4, expoOut)
}

async function init() {
  const draw = await createField(canvas)
  let last
  let drift = 0

  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now
    for (const tween of [scroll, look.x, look.y]) tween.update(delta)
    drift += delta * DRIFT
    const travelled = drift + scroll.value

    draw({
      time: now / 1000,
      travelled,
      eye: [getRiver(travelled + 6) * 0.8 + look.x.value * LOOK.x, HEIGHT + look.y.value * LOOK.y, 0],
      target: [(getRiver(travelled + 30) + getRiver(travelled + 60)) * 0.4, 3.8, -AHEAD],
    })
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  document.body.classList.add('ready')
}

window.addEventListener('wheel', onWheel, { passive: true })
window.addEventListener('touchstart', onTouch, { passive: true })
window.addEventListener('touchmove', onTouch, { passive: true })
window.addEventListener('mousemove', onMouseMove)

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
