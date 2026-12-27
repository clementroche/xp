import { ARC, EDGE, loadBowl, OUTSIDE, SHARD } from './bowl.js'
import { createRenderer } from './renderer.js'
import { createSound } from './sound.js'
import { castRay } from './tree.js'
import { Tween } from './tween.js'
import { add, blend, cross, mix, multiply, normalize, rotate, subtract, turn } from './vector.js'

const HOME = { position: [0, 0, 0], rotation: [0, 0, 0, 1] }
// Where the shard waits on the table: next to the bowl, or in front of it on a tall screen
const REST = { wide: [-14.6, 4.2], tall: [-5.5, 15] }
const REST_TURN = 0.42 // radians
const TABLE = { from: 14, to: 18 } // how far from the middle it can be put
const LIFT = 3 // centimetres
const NEAR_HOME = 0.045 // heights of the screen, where it goes in place by itself
const NEAR_ENOUGH = 0.14 // same, when it is let go
const PULL = 0.5 // same, where it starts to turn towards its place
const VIEWS = {
  broken: { target: [-4.4, 2.2, 0.6], distance: 58 },
  tall: { target: [-0.6, 0.6, 5.5], distance: 58 }, // broken, on a tall screen
  joined: { target: [0, 3.4, 0], distance: 42 },
  golden: { target: [0, 3.2, 0], distance: 46 },
}
const TURNS = { broken: [0, 0.62], joined: [0.95, 0.86] } // where the camera goes by itself, to show the break
const SPIN = 0.13 // radians per second, once repaired
const TILT = { from: 0.12, to: 1.45 } // radians
const ZOOM = { from: 0.55, to: 1.5 }
const GOLD = 256 // steps along the break
const BRUSH = { mouse: 0.5, touch: 0.85 } // centimetres
const NOTES = 22 // along the break
const ENOUGH = 0.965 // of the gold, then the rest comes by itself

const canvas = document.querySelector('canvas')
const again = document.querySelector('.golden')
const soundButton = document.querySelector('.sound')

const smoothstep = (from, to, value) => {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1)
  return t * t * (3 - 2 * t)
}
const clamp = (value, { from, to }) => Math.min(Math.max(value, from), to)
const ease = (speed, delta) => 1 - Math.exp(-speed * delta)
const getShape = () => (canvas.clientWidth < canvas.clientHeight ? 'tall' : 'wide')
const inOut = (t) => t * t * (3 - 2 * t)
const fall = (t) => t * t

let state = 'loading' // then broken, joined, golden, and broken again
function setState(next) {
  state = document.body.dataset.state = next
}

async function init() {
  const bowl = await loadBowl()
  const renderer = await createRenderer(canvas, bowl, ARC)
  renderer.lost.then(fail)
  const sound = createSound()

  // The outside of the shard, to lay it on the table
  const shell = []
  {
    const { indices } = bowl.groups.find(({ part, layer }) => part === SHARD && layer === OUTSIDE)
    for (const index of new Set(indices)) shell.push([...bowl.vertices.subarray(index * 8, index * 8 + 8)])
  }
  const average = (from) => [0, 1, 2].map((k) => shell.reduce((sum, v) => sum + v[from + k], 0) / shell.length)
  const middle = average(0)
  const rest = multiply(turn([0, 1, 0], REST_TURN), fromTo(normalize(average(4)), [0, -1, 0]))
  const getBottom = (rotation) => shell.reduce((low, v, i) => (i % 5 ? low : Math.min(low, rotate(rotation, v.slice(0, 3))[1])), Infinity)
  // The shard on the table, with its middle at this place
  function lay(x, z) {
    const [mx, , mz] = rotate(rest, middle)
    return { position: [x - mx, 0.01 - getBottom(rest), z - mz], rotation: rest }
  }

  let pose = lay(...REST[getShape()])
  let from = pose
  let to = pose
  const move = new Tween(1) // from one pose to the other
  let onMoved
  let held // the shard in the hand: { point, height }

  const pointer = { x: 0, y: 0, isDown: false, isTouch: false }
  const orbit = { turn: 0, tilt: 0.62, turnTo: 0, tiltTo: 0.62, zoom: 1, zoomTo: 1, speed: 9, spin: 0 }
  const view = { ...VIEWS[getShape() === 'tall' ? 'tall' : 'broken'] }
  const amounts = new Float32Array(GOLD)
  const wanted = new Float32Array(GOLD)
  let painting = false
  let last // the previous place of the brush
  let isAuto = false // with the keyboard
  let note = -1
  let focus
  let interest = [-1, 4.5, 2]
  const fade = new Tween(0)

  function go(next, duration, easing, done) {
    from = pose
    to = next
    onMoved = done
    move.value = 0
    move.to(1, duration, easing)
  }

  function show([turnTo, tiltTo]) {
    // By the short way
    orbit.turn -= Math.round((orbit.turn - turnTo) / (2 * Math.PI)) * 2 * Math.PI
    Object.assign(orbit, { turnTo, tiltTo, speed: 1.8 })
  }

  // What is under the pointer
  function pick(x, y) {
    const [origin, direction] = renderer.getRay(x, y)
    let best
    ;[HOME, pose].forEach((own, part) => {
      const { position, rotation } = own
      const back = [-rotation[0], -rotation[1], -rotation[2], rotation[3]]
      const hit = castRay(renderer.tree, renderer.roots[part], rotate(back, subtract(origin, position)), rotate(back, direction))
      if (hit && (!best || hit.t < best.t)) best = { ...hit, part, world: add(origin, direction, hit.t) }
    })
    return best
  }

  function join() {
    held = undefined
    setState('moving')
    go(HOME, 0.28, inOut, () => {
      sound.join()
      setState('joined')
      show(TURNS.joined)
    })
  }

  // How far the hand is from where the piece goes, in heights of the screen
  function getMiss() {
    const [x, y] = renderer.getPoint(held.point)
    return Math.hypot(pointer.x - x, pointer.y - y) / canvas.clientHeight
  }

  function drop() {
    if (getMiss() < NEAR_ENOUGH) return join()
    const [mx, , mz] = add(rotate(pose.rotation, middle), pose.position)
    const away = Math.hypot(mx, mz) || 1
    const scale = clamp(away, TABLE) / away
    held = undefined
    // Never out of sight
    const [x, y] = renderer.getPoint([mx * scale, 0, mz * scale])
    const isSeen = x > 40 && y > 40 && x < canvas.clientWidth - 40 && y < canvas.clientHeight - 40
    go(isSeen ? lay(mx * scale, mz * scale) : lay(...REST[getShape()]), isSeen ? 0.35 : 0.7, isSeen ? fall : inOut, () => sound.clink(0.3, 2100))
  }

  function breakAgain() {
    if (state !== 'golden') return
    setState('broken')
    show(TURNS.broken)
    sound.crack()
    wanted.fill(0)
    note = -1
    go(lay(...REST[getShape()]), 0.9, inOut, () => sound.clink(0.35, 2000))
  }

  // The shard follows the pointer, and turns towards its place as it gets closer
  function updateHeld(delta) {
    const [origin, direction] = renderer.getRay(pointer.x, pointer.y)
    const distance = getMiss()
    if (distance < NEAR_HOME && held.time > 0.15) return join()
    const closeness = 1 - smoothstep(NEAR_HOME, PULL, distance)
    const depth = Math.hypot(...subtract(held.point, origin))
    const t = direction[1] < -0.02 ? Math.min((held.height - origin[1]) / direction[1], 90) : 90
    const place = mix(add(origin, direction, t), add(origin, direction, depth), closeness)
    const rotation = blend(rest, HOME.rotation, closeness)
    const position = subtract(place, rotate(rotation, held.point))
    // Outside of the bowl until it is in front of its place
    const out = normalize([middle[0], 0, middle[2]])
    const next = add(position, out, 2.6 * smoothstep(0, 0.35, closeness) * smoothstep(NEAR_HOME, 0.2, distance))
    next[1] = Math.max(next[1], 0.4 - getBottom(rotation))
    held.time += delta
    const amount = ease(14, delta)
    pose = { position: mix(pose.position, next, amount), rotation: blend(pose.rotation, rotation, amount) }
  }

  // Gold everywhere the brush passes near the break
  function paint(x, y) {
    const hit = pick(x, y)
    if (!hit || hit.layer === EDGE) return
    interest = hit.world
    const place = [hit.u * 2 - 1, hit.v * 2 - 1]
    const reach = (pointer.isTouch ? BRUSH.touch : BRUSH.mouse) / ARC
    bowl.crack.forEach(([cx, cy], i) => {
      if (Math.hypot(cx - place[0], cy - place[1]) < reach) fill(i / (bowl.crack.length - 1))
    })
  }

  function fill(along) {
    const step = Math.round(along * (GOLD - 1))
    for (let i = Math.max(step - 1, 0); i <= Math.min(step + 1, GOLD - 1); i++) wanted[i] = 1
  }

  const isNearBreak = (hit) =>
    hit &&
    hit.layer !== EDGE &&
    bowl.crack.some(([x, y]) => Math.hypot(x - hit.u * 2 + 1, y - hit.v * 2 + 1) < (pointer.isTouch ? 1.4 : 1) / ARC)

  function updateGold(delta) {
    if (painting) {
      const start = last ?? pointer
      const steps = Math.min(12, Math.max(1, Math.ceil(Math.hypot(pointer.x - start.x, pointer.y - start.y) / 6)))
      for (let i = 1; i <= steps; i++) {
        paint(start.x + ((pointer.x - start.x) * i) / steps, start.y + ((pointer.y - start.y) * i) / steps)
      }
      last = { x: pointer.x, y: pointer.y }
    }
    if (isAuto && state === 'joined') {
      const next = wanted.indexOf(0)
      if (next >= 0) for (let i = 0; i < Math.ceil(delta * 70); i++) fill((next + i) / (GOLD - 1))
    }
    let hasChanged = false
    let done = 0
    for (let i = 0; i < GOLD; i++) {
      done += wanted[i]
      const step = wanted[i] - amounts[i]
      if (!step) continue
      amounts[i] = Math.abs(step) < 0.004 ? wanted[i] : amounts[i] + step * ease(step > 0 ? 7 : 12, delta)
      hasChanged = true
    }
    if (hasChanged) renderer.setGold(amounts)
    if (state !== 'joined') return
    const step = Math.floor((done / GOLD) * NOTES)
    if (step > note && done) {
      note = step
      sound.pluck(step)
    }
    if (done / GOLD < ENOUGH) return
    wanted.fill(1)
    painting = false
    setState('golden')
    sound.finish()
  }

  function updateCamera(delta) {
    const wide = canvas.clientWidth / canvas.clientHeight
    const isTall = state === 'broken' && getShape() === 'tall'
    const next = isTall ? VIEWS.tall : (VIEWS[state] ?? VIEWS.joined)
    const amount = ease(2.2, delta)
    view.target = mix(view.target, next.target, amount)
    view.distance += (next.distance * Math.max(1, (state === 'broken' && !isTall ? 1.35 : 0.95) / wide) - view.distance) * amount
    // Once repaired, it turns to show the gold on both sides
    orbit.spin += ((state === 'golden' && !pointer.isDown ? SPIN : 0) - orbit.spin) * ease(1.2, delta)
    orbit.turnTo += orbit.spin * delta
    orbit.turn += (orbit.turnTo - orbit.turn) * ease(orbit.speed, delta)
    orbit.tilt += (orbit.tiltTo - orbit.tilt) * ease(orbit.speed, delta)
    orbit.zoom += (orbit.zoomTo - orbit.zoom) * ease(9, delta)
    const distance = view.distance * orbit.zoom
    const flat = Math.cos(orbit.tilt) * distance
    const eye = add(view.target, [Math.sin(orbit.turn) * flat, Math.sin(orbit.tilt) * distance, Math.cos(orbit.turn) * flat])
    renderer.setCamera({ eye, target: view.target })
    const sharp = Math.hypot(...subtract(interest, eye))
    focus = focus === undefined ? sharp : focus + (sharp - focus) * ease(4, delta)
  }

  let before
  let frames = 0
  function frame(now) {
    const delta = Math.min((now - (before ?? now)) / 1000, 0.05)
    before = now
    updateCamera(delta)
    const previous = pose
    if (held) updateHeld(delta)
    else if (move.elapsed < move.duration) {
      move.update(delta)
      const arc = Math.sin(Math.PI * move.value) * (to === HOME || from.position[1] > to.position[1] + 1 ? 0 : 3)
      pose = {
        position: add(mix(from.position, to.position, move.value), [0, arc, 0]),
        rotation: blend(from.rotation, to.rotation, move.value),
      }
      if (move.elapsed >= move.duration) {
        pose = to
        onMoved?.()
      }
    }
    updateGold(delta)
    if (!painting) interest = mix(interest, state === 'broken' ? [-1, 4.5, 2] : [0, 4, 2.5], ease(2, delta))
    // The light needs a moment to settle
    if (++frames === 12) fade.to(1, 1.6, inOut)
    fade.update(delta)
    renderer.draw({
      poses: [HOME, pose],
      joined: pose === HOME ? 1 : 0,
      focus,
      time: now / 1000,
      isMoving: pose !== previous || frames < 3,
      fade: fade.value,
    })
    requestAnimationFrame(frame)
  }

  function follow(event) {
    pointer.x = event.clientX
    pointer.y = event.clientY
    pointer.isTouch = event.pointerType === 'touch'
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button) return
    sound.start()
    follow(event)
    pointer.isDown = true
    canvas.setPointerCapture(event.pointerId)
    const hit = pick(pointer.x, pointer.y)
    if (state === 'broken' && hit?.part === SHARD && move.elapsed >= move.duration) {
      const { position, rotation } = pose
      const back = [-rotation[0], -rotation[1], -rotation[2], rotation[3]]
      held = { point: rotate(back, subtract(hit.world, position)), height: hit.world[1] + LIFT, time: 0 }
      sound.clink(0.16, 2700, 0.15)
    } else if (state === 'joined' && isNearBreak(hit)) {
      painting = true
      last = undefined
    }
    setCursor(hit)
  })

  canvas.addEventListener('pointermove', (event) => {
    if (!event.isPrimary) return
    const { x, y } = pointer
    follow(event)
    if (pointer.isDown && !held && !painting) {
      orbit.speed = 9
      orbit.turnTo -= ((pointer.x - x) / canvas.clientHeight) * 3.4
      orbit.tiltTo = clamp(orbit.tiltTo + ((pointer.y - y) / canvas.clientHeight) * 2.6, TILT)
    } else if (!pointer.isDown) setCursor(pick(pointer.x, pointer.y))
  })

  function release(event) {
    if (!event.isPrimary) return
    pointer.isDown = false
    painting = false
    if (held) drop()
    setCursor(pick(pointer.x, pointer.y))
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)

  function setCursor(hit) {
    let cursor = pointer.isDown ? 'grabbing' : 'grab'
    if (painting || (state === 'joined' && !pointer.isDown && isNearBreak(hit))) cursor = 'crosshair'
    canvas.style.cursor = cursor
  }

  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      orbit.zoomTo = clamp(orbit.zoomTo * Math.exp(event.deltaY * 0.001), ZOOM)
    },
    { passive: false },
  )

  window.addEventListener('keydown', (event) => {
    if (event.key !== ' ' || event.target.closest('button')) return
    event.preventDefault()
    sound.start()
    if (event.repeat) return
    if (state === 'broken' && !held) join()
    isAuto = true
  })
  window.addEventListener('keyup', (event) => {
    if (event.key === ' ') isAuto = false
  })
  window.addEventListener('blur', () => (isAuto = false))

  again.addEventListener('click', () => {
    breakAgain()
    canvas.focus({ preventScroll: true })
  })
  soundButton.addEventListener('click', () => {
    const isOn = sound.toggle()
    soundButton.textContent = isOn ? 'Sound on' : 'Sound off'
    soundButton.setAttribute('aria-pressed', isOn)
  })

  renderer.setGold(amounts)
  setState('broken')
  requestAnimationFrame(frame)
}

// The shortest turn from one direction to another
function fromTo(a, b) {
  const [x, y, z] = cross(a, b)
  return normalize([x, y, z, 1 + a.reduce((sum, v, i) => sum + v * b[i], 0)])
}

function fail(error) {
  console.error(error)
  if (error.message !== 'WebGPU is not available')
    document.querySelector('.unsupported').textContent = 'Something went wrong. Reload the page to try again.'
  setState('unsupported')
}

init().catch(fail)
