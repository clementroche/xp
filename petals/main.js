import { createField } from './field.js'
import { createSound } from './sound.js'
import Lenis from './lenis/lenis.js' // 1.3.32, https://lenis.dev
import { Tween } from './tween.js'

const DRIFT = 1.4 // per second, how fast the camera flies
const SCROLL = 0.02 // per pixel
const TOUCH = 3 // how much further a swipe goes than the finger
const BANK = 2.5 // how far the camera leans in the turns, about 2.5 degrees in the sharpest ones
const HEIGHT = 7.2
const AHEAD = 44 // where the camera looks
const TURN_AHEAD = 26 // how far along the river it looks to turn, so it turns before the bend
const BEND_AHEAD = 12 // same, to lean
const GUST_EVERY = 1 / 30 // seconds
const GUST_SPEED = 2.5 // of the pointer for a full gust, in half screens per second
const LOOK = { x: 1.6, y: 1 } // how far the pointer moves the camera

const expoOut = (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t))

const IS_LOCAL = /(^|\.)local(host)?$|^127\.0\.0\.1$/.test(location.hostname)

const canvas = document.querySelector('canvas')
const controls = document.querySelector('.sound')
const button = controls.querySelector('button')
const slider = controls.querySelector('input')
slider.value = localStorage.getItem('petals-volume') ?? slider.value
const sound = createSound(slider.valueAsNumber)
const pointer = { x: 0, y: 0, last: undefined, time: 0 }
let stone // where the last click was, until it is drawn
const look = { x: new Tween(0), y: new Tween(0) }

// The bends of the river, without the small ones. Keep in sync with scene.wgsl
const getRiver = (s) => 7 * Math.sin(s * 0.045) + 4 * Math.sin(s * 0.0273 + 1.3)

// On screen, from -1 to 1
const getPlace = (x, y) => [(x / window.innerWidth) * 2 - 1, 1 - (y / window.innerHeight) * 2]

function onPointer({ type, target, pointerType, clientX, clientY }) {
  // The controls are not in the valley
  if (target !== canvas) {
    pointer.last = undefined
    return
  }
  ;[pointer.x, pointer.y] = getPlace(clientX, clientY)
  // A finger that lands somewhere else did not blow all the way there
  if (type === 'pointerdown' || !pointer.last) pointer.last = [pointer.x, pointer.y]
  if (pointerType !== 'mouse') return
  look.x.to(pointer.x, 4, expoOut)
  look.y.to(pointer.y, 4, expoOut)
}

// Throws a stone. Only the river makes something of it.
function onClick({ clientX, clientY }) {
  stone = getPlace(clientX, clientY)
}

// The wind that the pointer made since the last gust, if it moved
function getGust(time) {
  const elapsed = time - pointer.time
  if (!pointer.last || elapsed < GUST_EVERY) return
  const from = pointer.last
  const to = [pointer.x, pointer.y]
  pointer.last = to
  pointer.time = time
  const distance = Math.hypot((to[0] - from[0]) * (window.innerWidth / window.innerHeight), to[1] - from[1])
  if (!distance) return
  return { from, to, strength: Math.min(distance / Math.min(elapsed, 0.1) / GUST_SPEED, 1) }
}

function updateButton() {
  button.textContent = sound.isOn ? 'Sound on' : 'Sound off'
  button.setAttribute('aria-pressed', sound.isOn)
}

function toggleSound() {
  sound.toggle()
  updateButton()
}

// Browsers only allow sound after a click, a tap or a key
function startSound({ target }) {
  window.removeEventListener('pointerup', startSound)
  window.removeEventListener('keydown', startSound)
  if (!controls.contains(target) && !sound.isOn) toggleSound()
}

function onVolume() {
  sound.setVolume(slider.valueAsNumber)
  localStorage.setItem('petals-volume', slider.value)
  if (!sound.isOn) toggleSound()
}

async function init() {
  const { draw, count, isBlowing } = await createField(canvas)
  let debug
  // Never in production
  if (IS_LOCAL) import('./debug.js').then(({ createDebugger }) => (debug = createDebugger(sound, count)))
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
    const step = getScrollStep() * SCROLL
    travelled += delta * DRIFT + step
    const view = debug?.getView()
    // From another camera, the pointer is not where it seems to be
    const gust = view ? undefined : getGust(now / 1000)
    // The pointer is silent in the sky
    const blown = gust && isBlowing() ? gust.strength : 0
    sound.update(Math.max(blown, Math.min(Math.abs(step) / Math.max(delta, 0.001) / 60, 1)), delta)

    // Over the river, and turned the way it goes
    const x = getRiver(travelled + 3) * 0.9
    const turn = (getRiver(travelled + TURN_AHEAD) - getRiver(travelled)) / TURN_AHEAD

    // It leans into the turns, like a car on a banked track. Positive to the right.
    const bend =
      (getRiver(travelled + 2 * BEND_AHEAD) - 2 * getRiver(travelled + BEND_AHEAD) + getRiver(travelled)) /
      BEND_AHEAD ** 2

    draw({
      time: now / 1000,
      travelled,
      eye: [x + look.x.value * LOOK.x, HEIGHT + look.y.value * LOOK.y, 0],
      target: [x + turn * AHEAD, 3.8, -AHEAD],
      roll: bend * BANK,
      gust,
      stone: view ? undefined : stone,
      view,
    })
    stone = undefined
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  document.body.classList.add('ready')
}

canvas.addEventListener('click', onClick)
window.addEventListener('pointermove', onPointer)
window.addEventListener('pointerdown', onPointer)
window.addEventListener('pointerup', startSound)
window.addEventListener('keydown', startSound)
button.addEventListener('click', toggleSound)
slider.addEventListener('input', onVolume)

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
