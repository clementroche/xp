import { createField } from './field.js'
import Lenis from './lenis/lenis.js' // 1.3.32, https://lenis.dev
import { Tween } from './tween.js'

const DRIFT = 1.4 // per second, how fast the camera flies
const SCROLL = 0.02 // per pixel
const TOUCH = 3 // how much further a swipe goes than the finger
const HEIGHT = 7.2
const AHEAD = 44 // where the camera looks
const LOOK = { x: 1.6, y: 1 } // how far the pointer moves the camera

const expoOut = (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t))

const canvas = document.querySelector('canvas')
const look = { x: new Tween(0), y: new Tween(0) }

// The bends of the river, without the small ones. Keep in sync with scene.wgsl
const getRiver = (s) => 7 * Math.sin(s * 0.045) + 4 * Math.sin(s * 0.0273 + 1.3)

function onMouseMove({ clientX, clientY }) {
  look.x.to((clientX / window.innerWidth) * 2 - 1, 4, expoOut)
  look.y.to(1 - (clientY / window.innerHeight) * 2, 4, expoOut)
}

async function init() {
  const draw = await createField(canvas)
  const lenis = new Lenis({ infinite: true, syncTouch: true, touchMultiplier: TOUCH, smoothKeyboard: true })
  let scroll = lenis.scroll
  let travelled = 0
  let last

  // Since the last frame. The page loops, so a step longer than half of it went the other way.
  function getScrollStep() {
    const step = lenis.scroll - scroll
    scroll = lenis.scroll
    return step - Math.round(step / lenis.limit) * lenis.limit
  }

  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now
    lenis.raf(now)
    for (const tween of [look.x, look.y]) tween.update(delta)
    travelled += delta * DRIFT + getScrollStep() * SCROLL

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

window.addEventListener('mousemove', onMouseMove)

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
