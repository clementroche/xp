import { POPPIES, createField } from './field.js'
import { createList, toText } from './names.js'
import { Tween } from './tween.js'

const CAMERA = [0, 10, 32]
const DRIFT = 0.01 // of the field per second
const WHEEL = 0.0002 // of the field per pixel
const TOUCH = -20 // a swipe moves the field this many times further, the other way round
const TRACK = 'https://a-us.storyblok.com/f/1020104/x/f093980082/tlpp.mp3' // from the original site
const MUTED = 'petals-muted'
const ROLL = 100 // names on a phone, where there is nothing to hover

const expoOut = (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t))
const linear = (t) => t

const canvas = document.querySelector('canvas')
const tag = document.querySelector('.tag')
const roll = document.querySelector('.roll')
const intro = document.querySelector('.intro')
const soundButton = document.querySelector('[aria-label="Sound"]')
const overlays = [...document.querySelectorAll('.overlay')]
const isDesktop = window.matchMedia('(min-width: 800px)')

const scroll = new Tween(0)
const look = { x: new Tween(0), y: new Tween(0) }
const label = { x: new Tween(0), y: new Tween(0) }
const volume = new Tween(0)
const tweens = [scroll, look.x, look.y, label.x, label.y, volume]

let pointer // in pixels, only while there is a mouse over the page
let overlay // the one that is open
let list

const audio = new Audio(TRACK)
audio.loop = true
audio.volume = 0
let muted = localStorage.getItem(MUTED) === 'true'

// Browsers may keep the page silent until someone clicks or presses a key, so this tries again then.
function updateSound() {
  soundButton.setAttribute('aria-pressed', !muted)
  volume.to(muted ? 0 : 1, 1, linear)
  if (!muted) audio.play().catch(() => {})
}

function toggleSound() {
  muted = !muted
  localStorage.setItem(MUTED, muted)
  updateSound()
}

function toggleOverlay(id) {
  overlay = overlay?.id === id ? undefined : document.getElementById(id)
  for (const element of overlays) element.inert = element !== overlay
  for (const button of document.querySelectorAll('[aria-controls]')) {
    button.setAttribute('aria-expanded', button.getAttribute('aria-controls') === overlay?.id)
  }
  if (overlay?.id === 'names') list?.clear()
}

function push(distance, isTouch) {
  if (overlay?.id === 'names') list?.push(isTouch ? distance : Math.max(distance, 0))
  if (overlay) return
  scroll.to(scroll.value + distance * (isTouch ? TOUCH : 1), isTouch ? 3 : 1, expoOut)
}

function onWheel({ deltaY, deltaMode, ctrlKey }) {
  if (ctrlKey) return
  push(deltaY * [1, 100 / 6, window.innerHeight][deltaMode], false)
}

let touch
function onTouch({ type, targetTouches }) {
  const y = targetTouches[0].clientY
  if (type === 'touchmove') push(touch - y, true)
  touch = y
}

function onMouseMove({ clientX, clientY }) {
  pointer = [clientX, clientY]
  label.x.to(clientX, 1, expoOut)
  label.y.to(clientY, 1, expoOut)
  if (overlay) return
  look.x.to((clientX / window.innerWidth) * 2 - 1, 4, expoOut)
  look.y.to(1 - (clientY / window.innerHeight) * 2, 4, expoOut)
}

function fillRoll(names) {
  for (let i = 0; i < 2; i++) {
    const half = document.createElement('div')
    for (const name of names.slice(0, ROLL)) {
      const line = document.createElement('p')
      line.textContent = toText(name)
      half.append(line)
    }
    roll.append(half)
  }
}

async function init() {
  const [field, names] = await Promise.all([
    createField(canvas),
    fetch(new URL('./names.json', import.meta.url)).then((response) => response.json()),
  ])
  list = createList(document.querySelector('#names > div'), names)
  fillRoll(names)
  console.assert(names.length >= POPPIES, 'Some poppies share a name')

  let last
  let drift = 0

  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now
    for (const tween of tweens) tween.update(delta)
    drift += delta * DRIFT
    const offset = -drift - scroll.value * WHEEL

    const hovers = pointer && isDesktop.matches && !overlay
    const index = field.draw({
      time: now / 1000,
      delta,
      offset,
      camera: [CAMERA[0] + look.x.value, CAMERA[1] + look.y.value, CAMERA[2]],
      pointer: hovers && [
        (pointer[0] / window.innerWidth) * 2 - 1,
        1 - (pointer[1] / window.innerHeight) * 2,
      ],
    })

    if (index >= 0) tag.textContent = toText(names[index % names.length])
    tag.classList.toggle('visible', index >= 0)
    tag.style.setProperty('--x', `${label.x.value}px`)
    tag.style.setProperty('--y', `${label.y.value}px`)
    roll.style.setProperty('--y', `${(offset * 40) % 100}%`)
    if (overlay?.id === 'names') list.update(delta)

    if (volume.value !== audio.volume) audio.volume = volume.value
    if (muted && !audio.volume && !audio.paused) audio.pause()

    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

intro.addEventListener('click', () => intro.classList.add('skipped'))
intro.addEventListener('animationend', ({ target }) => {
  if (target === intro) intro.remove()
})

soundButton.addEventListener('click', toggleSound)
for (const button of document.querySelectorAll('[aria-controls]')) {
  button.addEventListener('click', () => toggleOverlay(button.getAttribute('aria-controls')))
}
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, ({ target }) => {
    // the button takes care of itself
    if (audio.paused && !muted && !soundButton.contains(target)) updateSound()
  })
}
window.addEventListener('keydown', ({ key }) => {
  if (key === 'Escape' && overlay) toggleOverlay(overlay.id)
})
window.addEventListener('wheel', onWheel, { passive: true })
window.addEventListener('touchstart', onTouch, { passive: true })
window.addEventListener('touchmove', onTouch, { passive: true })
window.addEventListener('mousemove', onMouseMove)
document.addEventListener('mouseleave', () => {
  pointer = undefined
})

updateSound()
init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
