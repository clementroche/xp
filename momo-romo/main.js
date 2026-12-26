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

const input = { left: false, right: false, jump: false }
const pointer = { x: 0, y: 0, isActive: false, isTouch: false, isDown: false, time: 0 }
const slide = new Tween(OUTSIDE)
let state = 'home' // then entering, room, repair, and room again

// Half the window in the paper, in half screens. Narrow screens need all the width they have.
const getOpening = () => [window.innerWidth < window.innerHeight ? 0.92 : 0.72, 0.6]

const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))

const setState = (next) => {
  state = document.body.dataset.state = next
}

function onPointer(event) {
  pointer.x = event.clientX
  pointer.y = event.clientY
  pointer.isTouch = event.pointerType !== 'mouse'
  pointer.isActive = !pointer.isTouch || event.type !== 'pointerup'
}

async function init() {
  const [renderer, bowl] = await Promise.all([createRenderer([...ROOM_IMAGES, ...REPAIR_IMAGES]), loadBowl()])
  const sound = createSound()
  const view = renderer.createView(canvas, CREAM)
  const room = createRoom(view, bowl)
  const repairView = renderer.createView(repairElement.querySelector('canvas'), [0.996, 0.984, 0.941])
  const repair = createRepair({ view: repairView, bowl, sound, element: repairElement, pointer })
  let isRepaired = false
  let wasAtBowl = false
  let music
  view.camera.x = room.momo.x

  const canRepair = () => state === 'room' && !isRepaired && room.isAtBowl

  async function start() {
    if (state !== 'home') return
    setState('entering')
    await sound.start()
    await sound.load()
    sound.play('slide')
    sound.play('music', { loop: true, fadeIn: 5 }).then((playing) => (music = playing))
    slide.to(0, 2.5)
    await wait(1.6)
    sound.play('crash')
    crash.src = './images/crash.gif'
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
    Object.assign(input, { left: false, right: false, jump: false })
    music?.stop(0.6)
    slide.to(-1.06, 3)
    await repair.play()
    isRepaired = true
    slide.to(0, 3)
    sound.play('music', { loop: true, volume: 0.5, fadeIn: 3 })
    await wait(1.2)
    setState('room')
  }

  function onKey(event) {
    const isDown = event.type === 'keydown'
    if (event.ctrlKey || event.metaKey || event.altKey) return
    // Space and Enter press the focused button by themselves
    if (event.target.closest('button') && (event.key === ' ' || event.key === 'Enter')) return
    const key = event.key.toLowerCase()
    // Codes are places on the keyboard, so this is also Q and D on an AZERTY one
    if (key === 'arrowleft' || event.code === 'KeyA') input.left = isDown
    if (key === 'arrowright' || event.code === 'KeyD') input.right = isDown
    if (key === ' ' || key.startsWith('arrow')) event.preventDefault()
    if (!isDown || event.repeat) return
    if (state === 'home' && (key === ' ' || key === 'enter')) start()
    else if (state === 'room') {
      if (key === ' ' || key === 'arrowup' || event.code === 'KeyW') input.jump = true
      if (input.jump || input.left || input.right) bubble.classList.remove('visible')
      if (key === 'e') openRepair()
    } else if (state === 'repair') {
      if (key === 'e' && repairElement.dataset.show === 'rules') repair.go()
      else if (key.length === 1) repair.press(key)
    }
  }

  // On a touch screen Momo walks under the finger, and a tap makes it jump
  function updateTouch() {
    if (!pointer.isTouch || state !== 'room') return
    const distance = view.getPlace(pointer.x, pointer.y)[0] - room.momo.x
    const isWalking = pointer.isDown && performance.now() - pointer.time > TAP
    input.left = isWalking && distance < -0.4
    input.right = isWalking && distance > 0.4
  }

  function onDown(event) {
    pointer.isDown = true
    pointer.time = performance.now()
    onPointer(event)
  }

  function onUp(event) {
    onPointer(event)
    pointer.isDown = false
    if (!pointer.isTouch || event.target !== canvas) return
    bubble.classList.remove('visible')
    if (performance.now() - pointer.time < TAP) input.jump = true
  }

  function updatePage() {
    const isAtBowl = canRepair()
    if (isAtBowl && !wasAtBowl) sound.play('ready')
    if (isAtBowl !== wasAtBowl) {
      repairButton.classList.toggle('visible', isAtBowl)
      repairButton.disabled = !isAtBowl
    }
    wasAtBowl = isAtBowl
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
    updateTouch()

    if (state === 'repair') {
      room.animate(delta)
      repair.update(delta)
      repair.add()
      repairView.draw(now / 1000)
    } else {
      const target = pointer.isActive || pointer.x ? view.getPlace(pointer.x, pointer.y) : [room.momo.x + 1.6, 1]
      const still = { left: false, right: false, jump: false }
      room.update(state === 'room' ? input : still, target, opening, delta)
    }
    room.add({ opening, slide: slide.value, hasCharacters: state !== 'repair' })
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
  window.addEventListener('blur', () => (input.left = input.right = false))
  window.addEventListener('pointermove', onPointer)
  window.addEventListener('pointerdown', onDown)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', () => (pointer.isDown = pointer.isActive = false))
  requestAnimationFrame(frame)
  setState('home')
}

init().catch((error) => {
  console.error(error)
  document.body.dataset.state = 'unsupported'
})
