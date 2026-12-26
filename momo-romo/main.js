import { loadBowl } from './bowl.js'
import { createRenderer } from './renderer.js'
import { createRepair } from './repair.js'
import { createRoom } from './room.js'
import { createSound } from './sound.js'
import { Tween } from './tween.js'

const ROOM_IMAGES = ['props', 'bowl', 'momo', 'romo', 'cat', 'plant', 'mobile', 'petals']
const REPAIR_IMAGES = ['momo-power', 'romo-brush', 'rosace', 'glow', 'ground', 'title']
const CREAM = [0.992, 0.976, 0.922]
const OUTSIDE = 2.4 // where the window waits, in half screens
const TAP = 250 // milliseconds

const canvas = document.querySelector('canvas')
const repairElement = document.querySelector('.repair')
const startButton = document.querySelector('.start')
const repairButton = document.querySelector('.open-repair')
const goButton = document.querySelector('.go')
const soundButton = document.querySelector('.sound')
const bubble = document.querySelector('.bubble')
const crash = document.querySelector('.crash')

const keys = { left: false, right: false }
const input = { left: false, right: false, jump: false } // from the keys and the finger
// `isActive` is whether it points at something now, a finger only does on the screen
const pointer = { x: 0, y: 0, hasMoved: false, isActive: false, isTouch: false, isHolding: false, time: 0 }
const slide = new Tween(OUTSIDE)
const presence = new Tween(1) // of Momo and Romo in the room
let state = 'home' // then entering, room, repair, and room again

// Half the window in the paper, in half screens. Narrow screens need all the width they have.
const getOpening = () => [window.innerWidth < window.innerHeight ? 0.92 : 0.72, 0.6]

const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))

const setState = (next) => {
  state = document.body.dataset.state = next
}

// The letter of a key. On keyboards without latin letters, the one at the same place on a QWERTY one.
const getLetter = ({ key, code }) => (/^[a-z]$/i.test(key) ? key : code.replace('Key', '')).toLowerCase()

function onPointer(event) {
  if (!event.isPrimary) return
  pointer.hasMoved = true
  pointer.x = event.clientX
  pointer.y = event.clientY
  pointer.isTouch = event.pointerType !== 'mouse'
  pointer.isActive = !pointer.isTouch || event.type !== 'pointerup'
}

async function init() {
  const [renderer, bowl] = await Promise.all([createRenderer([...ROOM_IMAGES, ...REPAIR_IMAGES]), loadBowl()])
  renderer.lost.then(fail)
  const sound = createSound()
  const view = renderer.createView(canvas, CREAM)
  const room = createRoom(view, bowl)
  const repairView = renderer.createView(repairElement.querySelector('canvas'), [0.996, 0.984, 0.941])
  const repair = createRepair({ view: repairView, bowl, sound, element: repairElement, pointer })
  let isRepaired = false
  let wasAtBowl = false
  let music // a promise, it may still be loading
  view.camera.x = room.momo.x

  const canRepair = () => state === 'room' && !isRepaired && room.isAtBowl

  async function start() {
    if (state !== 'home') return
    setState('entering')
    crash.src = './images/crash.gif'
    sound.start()
    await sound.load(['slide', 'crash'])
    sound.play('slide')
    music = sound.play('music', { loop: true, fadeIn: 5 })
    slide.to(0, 2.5)
    await wait(1.6)
    sound.play('crash')
    crash.hidden = false
    setState('room')
    bubble.classList.add('visible')
    await wait(2.5)
    crash.hidden = true
  }

  async function openRepair() {
    if (!canRepair()) return
    setState('repair')
    bubble.classList.remove('visible')
    crash.hidden = true
    input.jump = false
    presence.to(0, 0.4)
    music.then((playing) => playing.stop(0.6))
    slide.to(-1.06, 3)
    await repair.play()
    isRepaired = true
    slide.to(0, 3)
    sound.play('music', { loop: true, volume: 0.5, fadeIn: 3 })
    presence.to(1, 0.8)
    await wait(1.2)
    setState('room')
  }

  function onKey(event) {
    const isDown = event.type === 'keydown'
    // A release always counts, or Momo would keep walking. macOS hides the ones made while Meta is held.
    if (!isDown && event.key === 'Meta') keys.left = keys.right = false
    if (isDown && (event.ctrlKey || event.metaKey || event.altKey)) return
    // Space and Enter press the focused button by themselves
    if (event.target.closest('button') && (event.key === ' ' || event.key === 'Enter')) return
    const key = event.key.toLowerCase()
    const letter = getLetter(event)
    // Codes are places on the keyboard, so this is also Q and D on an AZERTY one
    if (key === 'arrowleft' || event.code === 'KeyA') keys.left = isDown
    if (key === 'arrowright' || event.code === 'KeyD') keys.right = isDown
    if (key === ' ' || key.startsWith('arrow')) event.preventDefault()
    if (!isDown || event.repeat) return
    if (state === 'home' && (key === ' ' || key === 'enter')) start()
    else if (state === 'room') {
      if (key === ' ' || key === 'arrowup' || event.code === 'KeyW') input.jump = true
      if (letter === 'e') openRepair()
    } else if (state === 'repair') {
      if (repairElement.dataset.show === 'rules') {
        if (letter === 'e' || key === ' ' || key === 'enter') repair.go()
      } else if (letter.length === 1) repair.press(letter)
    }
  }

  // On a touch screen Momo walks under the finger, and a tap makes it jump
  function updateInput() {
    const isWalking = pointer.isHolding && performance.now() - pointer.time > TAP
    const distance = isWalking ? view.getPlace(pointer.x, pointer.y)[0] - room.momo.x : 0
    input.left = keys.left || distance < -0.4
    input.right = keys.right || distance > 0.4
  }

  function onDown(event) {
    if (!event.isPrimary) return
    onPointer(event)
    pointer.isHolding = pointer.isTouch && event.target === canvas
    pointer.time = performance.now()
  }

  function onUp(event) {
    if (!event.isPrimary) return
    onPointer(event)
    if (pointer.isHolding && state === 'room' && performance.now() - pointer.time < TAP) input.jump = true
    pointer.isHolding = false
  }

  function updatePage() {
    const isAtBowl = canRepair()
    if (isAtBowl && !wasAtBowl) sound.play('ready')
    if (isAtBowl !== wasAtBowl) {
      repairButton.classList.toggle('visible', isAtBowl)
      repairButton.disabled = !isAtBowl
    }
    wasAtBowl = isAtBowl
    // It has done its job once Momo moves
    if (state === 'room' && (input.left || input.right || !room.momo.isGrounded)) bubble.classList.remove('visible')
    if (bubble.classList.contains('visible')) {
      const [x, y] = view.getPoint(room.momo.x, room.momo.y + 1.75)
      bubble.style.translate = `calc(${x}px - 50%) calc(${y}px - 100% - 16px)`
    }
  }

  let last
  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.05)
    last = now
    const opening = getOpening()
    slide.update(delta)
    presence.update(delta)
    updateInput()

    if (state === 'repair') {
      room.animate(delta)
      repair.update(delta)
      repair.add()
      repairView.draw(now / 1000)
    } else {
      const target = pointer.hasMoved ? view.getPlace(pointer.x, pointer.y) : [room.momo.x + 1.6, 1]
      const still = { left: false, right: false, jump: false }
      const isPlaying = state === 'room'
      room.update({ input: isPlaying ? input : still, target, opening, isPlaying }, delta)
    }
    room.add({ opening, slide: slide.value, presence: presence.value })
    view.draw(now / 1000)
    updatePage()
    requestAnimationFrame(frame)
  }

  startButton.addEventListener('click', start)
  repairButton.addEventListener('click', openRepair)
  goButton.addEventListener('click', repair.go)
  repairElement.querySelector('.key').addEventListener('pointerdown', repair.pressCurrent)
  soundButton.addEventListener('click', () => {
    sound.toggle()
    soundButton.textContent = sound.isOn ? 'Sound on' : 'Sound off'
    soundButton.setAttribute('aria-pressed', sound.isOn)
  })
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  window.addEventListener('blur', () => (keys.left = keys.right = pointer.isHolding = false))
  window.addEventListener('pointermove', onPointer)
  window.addEventListener('pointerdown', onDown)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', () => (pointer.isHolding = pointer.isActive = false))
  // Holding a finger opens it on some screens
  canvas.addEventListener('contextmenu', (event) => event.preventDefault())
  // Or Space would press the last clicked button again, instead of making Momo jump
  document.addEventListener('click', (event) => event.detail && document.activeElement?.blur())
  requestAnimationFrame(frame)
  setState('home')
}

function fail(error) {
  console.error(error)
  if (error.message !== 'WebGPU is not available')
    document.querySelector('.unsupported').textContent = 'Something went wrong. Reload the page to try again.'
  setState('unsupported')
}

init().catch(fail)
