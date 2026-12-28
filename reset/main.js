import { createAd } from './ad.js'
import { createCharacter } from './character.js'
import { createHud } from './hud.js'
import { CENTER, createLanes, getRow, getZ, HALF_WIDTH } from './lanes.js'
import { loadLevel, NETWORKS } from './level.js'
import { normalize } from './math.js'
import { createScene, TRAILS } from './scene.js'
import { createSound } from './sound.js'
import { easeOut, Tween } from './tween.js'
import { createWall } from './wall.js'

const KEYS = {
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
}
const SWIPE = 24 // pixels

const GROUND = 1 // how high everything is
const MOVE_DURATION = 0.15
const FALL_DURATION = 0.7
const TRAIL_DURATION = 0.35
const AGENT_SIZE = 0.2 // from its middle
const GONE = 9 // from the middle, where nothing is left of an agent that has fallen
const LIKE_SIZE = 0.5
const AD_EVERY = 3 // falls
const AD_PENALTY = 30 // minutes
const NOTIFY_EVERY = 20 // rows
const AGAIN_DELAY = 0.4 // seconds before a key starts again, which could be for the last game

// It goes after the agent, faster and faster, and never lets it get too far. Distances are in rows.
const ALGORITHM = { start: 7, furthest: 8, speed: 0.45, moreSpeed: 1.1, fastest: 150 }

const VIEW = { angle: normalize([1.1, 6, 5.6]), distance: 8.5 }
const LEAST_ASPECT = 1.1 // narrower screens see from further away
const LOOK_AT = [0, 0.75, -1.2] // from the agent
const FOLLOW = 5 // per second
const LOOK = { x: 0.2, y: 0.4 } // how far the pointer moves the camera
const SHAKE = { distance: 0.2, duration: 0.8, wiggles: 8 }

const expoOut = (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t))
const quintOut = (t) => 1 - (1 - t) ** 5
const linear = (t) => t

const canvas = document.querySelector('body > canvas')
const volume = document.querySelector('.volume')
const bars = [...volume.querySelectorAll('span')]
const slider = volume.querySelector('input')
slider.value = localStorage.getItem('reset-volume') ?? slider.value

function createGame({ level, character, lanes, scene, sound, hud }) {
  const agent = { x: new Tween(0), z: new Tween(0), angle: new Tween(0) }
  const appeared = { green: new Tween(0), black: new Tween(0), solid: new Tween(0) }
  const look = { x: new Tween(0), y: new Tween(0) }
  const shake = new Tween(1)
  const trails = Array.from({ length: TRAILS }, () => ({ alpha: new Tween(0) }))
  const wall = createWall()
  const camera = [0, 0] // the point that it follows
  let nextTrail = 0
  let row = 0 // where the agent is, or goes
  let refuge // the last platform it was on
  let algorithm // where it is
  let untilStop = 0 // seconds left in the current move
  let untilUp = 0 // seconds left on the ground
  let nextStep // asked for during the current move
  let sinceAppeared = 0
  let sinceOver = 0
  let time = 0
  let elapsed = 0
  let falls = 0 // since the last ad
  let score = 0
  let likes = 0
  let best = Number(localStorage.getItem('reset-best')) || 0
  let isBest = false
  let cause = '' // of the last fall
  let state = 'ready' // then playing, fallen, ad, over

  const getPlace = () => ({ x: agent.x.value, y: GROUND, z: agent.z.value, angle: agent.angle.value })

  function spawn({ x, z }) {
    agent.x.to(x, 0)
    agent.z.to(z, 0)
    agent.angle.to(Math.PI, 0)
    row = getRow(z)
    algorithm = z + ALGORITHM.start
    untilStop = 0
    untilUp = 0
    nextStep = undefined
    wall.clear()
    for (const { alpha } of trails) alpha.to(0, 0)
    character.stop('run')
    character.stop('fall')
    character.play('idle')
  }

  const ad = createAd({
    onStart() {
      sound.setAd(true)
    },
    onFail() {
      sound.play('fail', { gain: 0.25 })
    },
    onWatched() {
      sound.setAd(false)
      hud.loseTime(AD_PENALTY)
      spawn(refuge)
      state = 'playing'
    },
    onRefused: end,
  })

  function end() {
    state = 'over'
    sinceOver = 0
    hud.openEnd({ cause, score, isBest, likes, elapsed })
  }

  function restart() {
    hud.closeEnd()
    lanes.reset()
    refuge = { x: CENTER, z: getZ(0) }
    spawn(refuge)
    camera[0] = agent.x.value
    camera[1] = agent.z.value
    elapsed = 0
    score = 0
    likes = 0
    isBest = false
    state = 'ready'
    hud.setTitle(true)
  }

  function leaveTrail() {
    scene.setTrail(nextTrail, getPlace())
    const { alpha } = trails[nextTrail]
    alpha.to(1, 0)
    alpha.to(0, TRAIL_DURATION, linear)
    nextTrail = (nextTrail + 1) % TRAILS
  }

  function fall(reason) {
    cause = reason
    state = 'fallen'
    falls++
    sound.play('post')
    hud.notify()
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shake.to(0, 0)
      shake.to(1, SHAKE.duration, linear)
    }
    untilUp = FALL_DURATION
    untilStop = 0
    nextStep = undefined
    agent.x.to(agent.x.value, 0)
    agent.z.to(agent.z.value, 0)
    character.stop('idle')
    character.stop('run')
    character.play('fall')
  }

  // What the agent touches, where it is now
  function checkTouch() {
    const x = agent.x.value
    const z = agent.z.value
    if (algorithm < z + AGENT_SIZE) return fall('The algorithm found you')
    if (Math.abs(x - CENTER) + AGENT_SIZE > HALF_WIDTH) return fall('Carried away by the feed')
    for (const near of [row - 1, row, row + 1]) {
      const lane = lanes.get(near)
      if (!lane) continue
      for (const post of lane.posts) {
        const { min, max } = level.posts[post.type].box
        const isTouched =
          post.x + min[0] < x + AGENT_SIZE &&
          post.x + max[0] > x - AGENT_SIZE &&
          post.z + min[2] < z + AGENT_SIZE &&
          post.z + max[2] > z - AGENT_SIZE
        if (isTouched) return fall(`Distracted by ${NETWORKS[post.type]}`)
      }
      const like = lane.likes.find((at) => Math.hypot(at.x - x, at.z - z) < LIKE_SIZE)
      if (!like) continue
      lane.likes.splice(lane.likes.indexOf(like), 1)
      likes++
      sound.play('click')
    }
  }

  function move([stepX, stepZ]) {
    if (state === 'over' && sinceOver > AGAIN_DELAY) return restart()
    if (state !== 'ready' && state !== 'playing') return
    if (untilStop > 0) {
      nextStep = [stepX, stepZ]
      return
    }
    const nextRow = row - stepZ
    const lane = lanes.get(nextRow)
    let x = agent.x.value + stepX
    const isPlatform = lane && !lane.velocity
    if (isPlatform) x = Math.floor(x) + 0.5
    const isOutside = Math.abs(x - CENTER) > HALF_WIDTH
    if (!lane || isOutside || lane.popups.includes(x)) return

    if (state === 'ready') {
      state = 'playing'
      hud.setTitle(false)
      sound.play('level')
    }
    leaveTrail()
    wall.start(getPlace())
    sound.dash()
    character.play('run')
    untilStop = MOVE_DURATION
    row = nextRow
    agent.x.to(x, MOVE_DURATION, quintOut)
    agent.z.to(getZ(row), MOVE_DURATION, quintOut)
    // The shortest way around
    const turn = Math.atan2(stepX, stepZ) - agent.angle.value
    agent.angle.to(agent.angle.value + Math.atan2(Math.sin(turn), Math.cos(turn)), MOVE_DURATION / 2, easeOut)

    if (isPlatform) refuge = { x, z: getZ(row) }
    if (row <= score) return
    score = row
    if (score % NOTIFY_EVERY === 0) hud.notify()
    if (score <= best) return
    best = score
    isBest = true
    localStorage.setItem('reset-best', best)
  }

  // The lines first, then the metal
  appeared.green.to(1, 6, expoOut)
  restart()

  return {
    move,
    restart,

    look(x, y) {
      look.x.to(x * LOOK.x, 2, quintOut)
      look.y.to(y * LOOK.y, 2, quintOut)
    },

    update(delta) {
      const previous = sinceAppeared
      time += delta
      sinceAppeared += delta
      sinceOver += delta
      if (previous < 0.5 && sinceAppeared >= 0.5) appeared.black.to(1, 6, expoOut)
      if (previous < 1 && sinceAppeared >= 1) appeared.solid.to(1, 3, expoOut)
      if (state === 'playing') elapsed += delta

      const animated = [...Object.values(appeared), ...Object.values(look), shake, ...trails.map(({ alpha }) => alpha)]
      for (const tween of [...Object.values(agent), ...animated]) tween.update(delta)

      if (untilStop > 0) {
        untilStop -= delta
        if (untilStop <= 0) {
          character.stop('run')
          const step = nextStep
          nextStep = undefined
          if (step) move(step)
        }
      }

      if (state !== 'ad') lanes.update(delta, row)
      const { velocity } = lanes.get(row)
      // An agent that has fallen goes into the machine with the posts
      const isGone = Math.abs(agent.x.value - CENTER) > GONE
      if (velocity && untilStop <= 0 && state !== 'ready' && state !== 'ad' && !isGone) {
        agent.x.to(agent.x.value + velocity * delta, 0)
      }

      if (state === 'playing' || state === 'fallen') {
        const { speed, moreSpeed, fastest, furthest } = ALGORITHM
        algorithm -= (speed + moreSpeed * Math.min(score / fastest, 1)) * delta
        algorithm = Math.min(algorithm, agent.z.value + furthest)
      }
      if (state === 'playing') checkTouch()
      if (state === 'fallen') {
        untilUp -= delta
        if (untilUp <= 0) {
          if (falls < AD_EVERY) end()
          else {
            falls = 0
            state = 'ad'
            ad.open()
          }
        }
      }
      character.update(delta)
      wall.update(delta)
      const isDrawing = state === 'playing'
      if (isDrawing) wall.follow(getPlace())

      const follow = 1 - Math.exp(-FOLLOW * delta)
      const x = Math.min(Math.max(agent.x.value, CENTER - HALF_WIDTH), CENTER + HALF_WIDTH)
      camera[0] += (x - camera[0]) * follow
      camera[1] += (agent.z.value - camera[1]) * follow
      const distance = VIEW.distance * Math.max(LEAST_ASPECT / (canvas.clientWidth / canvas.clientHeight), 1)
      const target = [camera[0] + LOOK_AT[0], GROUND + LOOK_AT[1], camera[1] + LOOK_AT[2]]
      const wiggle = Math.sin(shake.value * SHAKE.wiggles * Math.PI) * (1 - shake.value) * SHAKE.distance
      const eye = [
        target[0] + VIEW.angle[0] * distance + look.x.value + wiggle,
        target[1] + VIEW.angle[1] * distance + look.y.value,
        target[2] + VIEW.angle[2] * distance,
      ]

      hud.update({ score, best, likes })
      scene.draw({
        shock: (1 - shake.value) ** 2,
        time,
        eye,
        target,
        appeared: {
          green: appeared.green.value,
          black: appeared.black.value,
          solid: appeared.solid.value,
        },
        lanes: lanes.getAll(),
        agent: getPlace(),
        algorithm,
        wall: wall.getData(isDrawing ? getPlace() : undefined),
        trails: trails.flatMap(({ alpha }, index) => (alpha.value ? [{ index, alpha: alpha.value }] : [])),
      })
    },
  }
}

function updateVolume(sound) {
  bars.forEach((bar, i) => bar.classList.toggle('filled', slider.valueAsNumber > i / bars.length))
  sound.setVolume(slider.valueAsNumber)
}

function listen(game, sound) {
  const start = () => sound.start()
  window.addEventListener('pointerup', start)
  window.addEventListener('keydown', start)

  window.addEventListener('keydown', (event) => {
    const step = KEYS[event.code]
    if (!step || event.target === slider || event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault()
    if (!event.repeat) game.move(step)
  })

  // On a touch screen a swipe moves the agent, and a tap moves it forward
  let from
  canvas.addEventListener('pointerdown', ({ pointerType, clientX, clientY }) => {
    from = pointerType === 'mouse' ? undefined : [clientX, clientY]
  })
  const swipe = ({ clientX, clientY }) => {
    if (!from) return false
    const [x, y] = [clientX - from[0], clientY - from[1]]
    if (Math.max(Math.abs(x), Math.abs(y)) < SWIPE) return false
    from = undefined
    game.move(Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)])
    return true
  }
  canvas.addEventListener('pointermove', swipe)
  canvas.addEventListener('pointerup', (event) => {
    if (from && !swipe(event)) game.move([0, -1])
    from = undefined
  })
  canvas.addEventListener('pointercancel', () => (from = undefined))

  window.addEventListener('pointermove', ({ pointerType, clientX, clientY }) => {
    if (pointerType !== 'mouse') return
    game.look((clientX / window.innerWidth) * 2 - 1, 1 - (clientY / window.innerHeight) * 2)
  })

  document.querySelector('.again').addEventListener('click', game.restart)
  for (const button of document.querySelectorAll('.button')) {
    button.addEventListener('pointerenter', () => sound.play('hover'))
    button.addEventListener('click', () => sound.play('click'))
  }

  slider.addEventListener('input', () => {
    updateVolume(sound)
    localStorage.setItem('reset-volume', slider.value)
  })
  // The arrow keys move the agent again
  slider.addEventListener('pointerup', () => slider.blur())

  const fullscreen = document.querySelector('.fullscreen')
  fullscreen.hidden = !document.fullscreenEnabled
  fullscreen.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen()
    fullscreen.blur()
  })
}

async function init() {
  const level = await loadLevel()
  const character = createCharacter(level.character)
  const scene = await createScene(canvas, level, character)
  const sound = createSound(slider.valueAsNumber)
  updateVolume(sound)
  const game = createGame({ level, character, lanes: createLanes(), scene, sound, hud: createHud() })
  listen(game, sound)

  let last
  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now
    game.update(delta)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  document.body.classList.add('ready')
}

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
