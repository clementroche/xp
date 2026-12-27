import { ARC, BODY, EDGE, loadBowl, OUTSIDE } from './bowl.js'
import { createRenderer, GOLD } from './renderer.js'
import { createSound } from './sound.js'
import { castRay } from './tree.js'
import { Tween } from './tween.js'
import { add, blend, cross, invert, mix, multiply, normalize, rotate, subtract, turn } from './vector.js'

const HOME = { position: [0, 0, 0], rotation: [0, 0, 0, 1] }
// Where the shards wait on the table: around the bowl, or in front of it and behind it on a tall screen
const RESTS = {
  wide: [[-15.2, 0.6], [-10.6, 12.4], [1.6, 14.2], [12.6, 11.2], [13, -9.6], [16.4, 0.6]],
  tall: [[-5.8, 14.5], [-5.6, 26], [6, 14.8], [5.6, 25], [6.2, -22.5], [-5.8, -23]],
}
const REST_TURNS = [0.42, -0.5, 0.35, -0.7, 0.6, 1.1] // radians
const TABLE = { from: 13, to: 28 } // how far from the middle they can be put
const LIFT = 3 // centimetres
const NEAR_HOME = 0.045 // heights of the screen, where it goes in place by itself
const NEAR_ENOUGH = 0.14 // same, when it is let go
const PULL = 0.5 // same, where it starts to turn towards its place
const VIEWS = {
  broken: { target: [0.4, 1.4, 1.4], distance: 65 },
  tall: { target: [0, 0.6, 6], distance: 62 }, // broken, on a tall screen
  joined: { target: [0, 3.4, 0], distance: 42 },
  golden: { target: [0, 3.2, 0], distance: 46 },
}
const TURNS = { broken: [0, 0.68], joined: [0.5, 1.12] } // where the camera goes by itself, to show the seams
const SPIN = 0.13 // radians per second, once repaired
const TILT = { from: 0.12, to: 1.45 } // radians
const ZOOM = { from: 0.55, to: 1.5 }
const BRUSH = { mouse: 0.5, touch: 0.85 } // centimetres
const NOTES = 42 // along all the seams
const ENOUGH = 0.92 // of the gold of a seam, then the rest comes by itself
const AUTO = 170 // steps of gold per second, with the keyboard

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

  // The shards. Their outside is used to lay them on the table
  const shards = RESTS.wide.map((_, i) => {
    const part = i + 1
    const { indices } = bowl.groups.find((group) => group.part === part && group.layer === OUTSIDE)
    const shell = [...new Set(indices)].map((index) => [...bowl.vertices.subarray(index * 8, index * 8 + 8)])
    const average = (from) => [0, 1, 2].map((k) => shell.reduce((sum, v) => sum + v[from + k], 0) / shell.length)
    const middle = average(0)
    const rest = multiply(turn([0, 1, 0], REST_TURNS[i]), fromTo(normalize(average(4)), [0, -1, 0]))
    const points = shell.filter((_, j) => j % 5 === 0).map((v) => v.slice(0, 3))
    const getBottom = (rotation) => points.reduce((low, point) => Math.min(low, rotate(rotation, point)[1]), Infinity)
    const size = Math.max(...points.map((point) => Math.hypot(...subtract(point, middle))))
    return { part, middle, rest, getBottom, bottom: getBottom(rest), size, move: new Tween(1), isHome: false }
  })
  const getHome = (i) => RESTS[getShape()][i]
  // A shard on the table, with its middle at this place
  function lay({ middle, rest, bottom }, [x, z]) {
    const [mx, , mz] = rotate(rest, middle)
    return { position: [x - mx, 0.01 - bottom, z - mz], rotation: rest }
  }
  shards.forEach((shard, i) => (shard.pose = lay(shard, getHome(i))))
  const isStill = ({ move }) => move.elapsed >= move.duration

  // Where the gold of each seam is, in steps
  for (const seam of bowl.seams) {
    seam.from = Math.floor(seam.gold[0])
    seam.to = Math.ceil(seam.gold.at(-1))
  }
  const total = bowl.seams.reduce((sum, { from, to }) => sum + to - from + 1, 0)
  const joined = new Uint8Array(GOLD)

  let held // the shard in the hand: { shard, point, height, time }

  const pointer = { x: 0, y: 0, isDown: false, isTouch: false }
  const [startTurn, startTilt] = TURNS.broken
  const orbit = { turn: startTurn, tilt: startTilt, turnTo: startTurn, tiltTo: startTilt, zoom: 1, zoomTo: 1, speed: 9, spin: 0 }
  const view = { ...VIEWS[getShape() === 'tall' ? 'tall' : 'broken'] }
  const amounts = new Float32Array(GOLD)
  const wanted = new Float32Array(GOLD)
  let painting = false
  let last // the previous place of the brush
  let isTurning = false // the view, and only when the press began on nothing else
  let isAuto = false // with the keyboard
  let note = -1
  let focus
  let interest = [-1, 4.5, 2]
  const fade = new Tween(0)

  function go(shard, next, duration, easing, done) {
    Object.assign(shard, { from: shard.pose, to: next, onMoved: done })
    shard.move.value = 0
    shard.move.to(1, duration, easing)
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
    ;[HOME, ...shards.map(({ pose }) => pose)].forEach(({ position, rotation }, part) => {
      const back = invert(rotation)
      const hit = castRay(renderer.tree, renderer.roots[part], rotate(back, subtract(origin, position)), rotate(back, direction))
      if (hit && (!best || hit.t < best.t)) best = { ...hit, part, world: add(origin, direction, hit.t) }
    })
    return best
  }

  // Which seams have both of their pieces
  function updateSeams() {
    const isHome = (part) => part === BODY || shards[part - 1].isHome
    for (const { from, to, left, right } of bowl.seams) joined.fill(isHome(left) && isHome(right) ? 1 : 0, Math.max(from - 1, 0), to + 2)
    renderer.setGold(amounts, joined)
  }

  function join(shard) {
    held = undefined
    go(shard, HOME, 0.28, inOut, () => {
      shard.isHome = true
      sound.join(5 / shard.size)
      updateSeams()
      if (!shards.every(({ isHome }) => isHome)) return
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
    const { shard, time } = held
    if (time > 0.15 && getMiss() < NEAR_ENOUGH) return join(shard)
    held = undefined
    let [x, , z] = add(rotate(shard.pose.rotation, shard.middle), shard.pose.position)
    const others = shards.filter((other) => other !== shard && !other.isHome)
    let isFree = false
    // Next to the bowl and to the other shards, not on them
    for (let i = 0; i < 12 && !isFree; i++) {
      isFree = true
      const away = Math.hypot(x, z) || 1
      const scale = clamp(away, TABLE) / away
      x *= scale
      z *= scale
      for (const other of others) {
        const [ox, , oz] = add(rotate(other.pose.rotation, other.middle), other.pose.position)
        const distance = Math.hypot(x - ox, z - oz) || 1
        const least = (shard.size + other.size) * 0.85
        if (distance > least - 0.01) continue
        x = ox + ((x - ox) / distance) * least
        z = oz + ((z - oz) / distance) * least
        isFree = false
      }
    }
    // Never out of sight
    const [sx, sy] = renderer.getPoint([x, 0, z])
    const isSeen = isFree && sx > 40 && sy > 40 && sx < canvas.clientWidth - 40 && sy < canvas.clientHeight - 40
    const next = lay(shard, isSeen ? [x, z] : getHome(shards.indexOf(shard)))
    go(shard, next, isSeen ? 0.35 : 0.7, isSeen ? fall : inOut, () => sound.clink(0.3, 10500 / shard.size))
  }

  function breakAgain() {
    if (state !== 'golden') return
    setState('broken')
    show(TURNS.broken)
    sound.crack()
    wanted.fill(0)
    note = -1
    shards.forEach((shard, i) => {
      shard.isHome = false
      go(shard, lay(shard, getHome(i)), 0.8 + i * 0.07, inOut, () => sound.clink(0.3, 10000 / shard.size))
    })
    updateSeams()
  }

  // The shard in the hand follows the pointer, and turns towards its place as it gets closer
  function updateHeld(delta) {
    const { shard } = held
    const [origin, direction] = renderer.getRay(pointer.x, pointer.y)
    const distance = getMiss()
    if (distance < NEAR_HOME && held.time > 0.15) return join(shard)
    const closeness = 1 - smoothstep(NEAR_HOME, PULL, distance)
    const depth = Math.hypot(...subtract(held.point, origin))
    const t = direction[1] < -0.02 ? Math.min((held.height - origin[1]) / direction[1], 90) : 90
    const place = mix(add(origin, direction, t), add(origin, direction, depth), closeness)
    const rotation = blend(shard.rest, HOME.rotation, closeness)
    const position = subtract(place, rotate(rotation, held.point))
    // Outside of the bowl until it is in front of its place
    const out = normalize([shard.middle[0], 0, shard.middle[2]])
    const next = add(position, out, 2.6 * smoothstep(0, 0.35, closeness) * smoothstep(NEAR_HOME, 0.2, distance))
    next[1] = Math.max(next[1], 0.4 - shard.getBottom(rotation))
    held.time += delta
    const amount = ease(14, delta)
    const { pose } = shard
    shard.pose = { position: mix(pose.position, next, amount), rotation: blend(pose.rotation, rotation, amount) }
  }

  // Gold everywhere the brush passes near a seam
  function paint(x, y) {
    const hit = pick(x, y)
    if (!hit || hit.layer === EDGE) return
    interest = hit.world
    const reach = pointer.isTouch ? BRUSH.touch : BRUSH.mouse
    for (const { points, gold } of bowl.seams) {
      points.forEach((point, i) => {
        if (getDistance(point, hit) < reach) fill(gold[i])
      })
    }
  }

  function fill(step) {
    const middle = Math.round(step)
    wanted.fill(1, Math.max(middle - 1, 0), middle + 2)
  }

  // Along the wall, in centimetres
  const getDistance = ([x, y], hit) => Math.hypot(x - hit.u * 2 + 1, y - hit.v * 2 + 1) * ARC

  const isNearSeam = (hit) =>
    hit &&
    hit.layer !== EDGE &&
    bowl.seams.some(({ points }) => points.some((point) => getDistance(point, hit) < (pointer.isTouch ? 1.4 : 1)))

  function updateGold(delta) {
    if (painting) {
      const start = last ?? pointer
      const steps = Math.min(12, Math.max(1, Math.ceil(Math.hypot(pointer.x - start.x, pointer.y - start.y) / 6)))
      for (let i = 1; i <= steps; i++) {
        paint(start.x + ((pointer.x - start.x) * i) / steps, start.y + ((pointer.y - start.y) * i) / steps)
      }
      last = { x: pointer.x, y: pointer.y }
    }
    let done = 0
    let missing = isAuto && state === 'joined' ? Math.ceil(delta * AUTO) : 0
    for (const { from, to } of bowl.seams) {
      const count = to - from + 1
      let own = 0
      for (let i = from; i <= to; i++) {
        if (!wanted[i] && missing > 0) {
          wanted[i] = 1
          missing--
        }
        own += wanted[i]
      }
      if (own / count > ENOUGH) {
        // Its ends too
        wanted.fill(1, Math.max(from - 1, 0), to + 2)
        own = count
      }
      done += own
    }
    let hasChanged = false
    for (let i = 0; i < GOLD; i++) {
      const step = wanted[i] - amounts[i]
      if (!step) continue
      amounts[i] = Math.abs(step) < 0.004 ? wanted[i] : amounts[i] + step * ease(step > 0 ? 7 : 12, delta)
      hasChanged = true
    }
    if (hasChanged) renderer.setGold(amounts, joined)
    if (state !== 'joined') return
    const step = Math.floor((done / total) * NOTES)
    if (step > note && done) {
      note = step
      sound.pluck(step)
    }
    if (done < total) return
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
    view.distance += (next.distance * Math.max(1, (state === 'broken' && !isTall ? 1.5 : 1.02) / wide) - view.distance) * amount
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
    const previous = shards.map(({ pose }) => pose)
    if (held) updateHeld(delta)
    for (const shard of shards) {
      if (isStill(shard)) continue
      const { move, from, to } = shard
      move.update(delta)
      const arc = Math.sin(Math.PI * move.value) * (to === HOME || from.position[1] > to.position[1] + 1 ? 0 : 3)
      shard.pose = {
        position: add(mix(from.position, to.position, move.value), [0, arc, 0]),
        rotation: blend(from.rotation, to.rotation, move.value),
      }
      if (!isStill(shard)) continue
      shard.pose = to
      shard.onMoved()
    }
    updateGold(delta)
    if (!painting) interest = mix(interest, state === 'broken' ? [-1, 4.5, 2] : [0, 4, 2.5], ease(2, delta))
    // The light needs a moment to settle
    if (++frames === 12) fade.to(1, 1.6, inOut)
    fade.update(delta)
    renderer.draw({
      poses: [HOME, ...shards.map(({ pose }) => pose)],
      focus,
      time: now / 1000,
      isMoving: frames < 3 || shards.some(({ pose }, i) => pose !== previous[i]),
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
    const shard = shards[hit?.part - 1]
    if (state === 'broken' && shard && !shard.isHome && isStill(shard)) {
      const point = rotate(invert(shard.pose.rotation), subtract(hit.world, shard.pose.position))
      held = { shard, point, height: hit.world[1] + LIFT, time: 0 }
      sound.clink(0.16, 13500 / shard.size, 0.15)
    } else if (state === 'joined' && isNearSeam(hit)) {
      painting = true
      last = undefined
    } else isTurning = true
    setCursor(hit)
  })

  canvas.addEventListener('pointermove', (event) => {
    if (!event.isPrimary) return
    const { x, y } = pointer
    follow(event)
    if (isTurning) {
      orbit.speed = 9
      orbit.turnTo -= ((pointer.x - x) / canvas.clientHeight) * 3.4
      orbit.tiltTo = clamp(orbit.tiltTo + ((pointer.y - y) / canvas.clientHeight) * 2.6, TILT)
    } else if (!pointer.isDown) setCursor(pick(pointer.x, pointer.y))
  })

  function release(event) {
    if (!event.isPrimary) return
    pointer.isDown = false
    isTurning = false
    painting = false
    if (held) drop()
    setCursor(pick(pointer.x, pointer.y))
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)

  function setCursor(hit) {
    let cursor = pointer.isDown ? 'grabbing' : 'grab'
    if (painting || (state === 'joined' && !pointer.isDown && isNearSeam(hit))) cursor = 'crosshair'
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
    const next = shards.find((shard) => !shard.isHome && isStill(shard))
    if (state === 'broken' && !held && next) join(next)
    isAuto = state === 'joined'
  })
  window.addEventListener('keyup', (event) => {
    if (event.key === ' ') isAuto = false
  })
  window.addEventListener('blur', () => (isAuto = false))

  // Turning a phone lays the shards out again, so that none is out of sight
  let shape = getShape()
  window.addEventListener('resize', () => {
    if (getShape() === shape) return
    shape = getShape()
    shards.forEach((shard, i) => {
      if (shard !== held?.shard && shard.to !== HOME) go(shard, lay(shard, getHome(i)), 0.6, inOut, () => {})
    })
  })

  again.addEventListener('click', () => {
    breakAgain()
    canvas.focus({ preventScroll: true })
  })
  soundButton.addEventListener('click', () => {
    const isOn = sound.toggle()
    soundButton.textContent = isOn ? 'Sound on' : 'Sound off'
    soundButton.setAttribute('aria-pressed', isOn)
  })

  updateSeams()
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
