import { createCharacter } from './character.js'
import { createHud } from './hud.js'
import { loadLevel } from './level.js'
import { normalize } from './math.js'
import { createScene, TRAILS } from './scene.js'
import { createSound } from './sound.js'
import { createTerminal } from './terminal.js'
import { createTreadmills } from './treadmills.js'
import { easeOut, Tween } from './tween.js'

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

const MOVE_DURATION = 0.12
const FALL_DURATION = 0.7
const TRAIL_DURATION = 0.7
const EDGES = [-7, 6] // where the machines at the ends of the treadmills catch the agent
const AGENT_SIZE = 0.2 // from its middle
const PENALTY = 10 // minutes

const VIEWS = {
  far: { angle: normalize([1.1, 6, 6]), distance: 7 },
  close: { angle: normalize([-1.1, 6, 6]), distance: 3.5 },
}
const LEAST_ASPECT = 1.1 // narrower screens see from further away
const LOOK_HEIGHT = 0.75
const FOLLOW = 3 // per second
const LOOK = { x: 0.2, y: 0.4 } // how far the pointer moves the camera
const SHAKE = { distance: 0.2, duration: 0.8, wiggles: 8 }

const expoOut = (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t))
const quintOut = (t) => 1 - (1 - t) ** 5
const linear = (t) => t

const canvas = document.querySelector('canvas')
const volume = document.querySelector('.volume')
const bars = [...volume.querySelectorAll('span')]
const slider = volume.querySelector('input')
slider.value = localStorage.getItem('reset-volume') ?? slider.value

function createGame({ level, character, treadmills, scene, sound, hud }) {
  const agent = { x: new Tween(0), y: new Tween(0), z: new Tween(0), angle: new Tween(0) }
  const tweens = [...Object.values(agent)]
  const appeared = { green: new Tween(0), black: new Tween(0), solid: new Tween(0) }
  const look = { x: new Tween(0), y: new Tween(0) }
  const view = { x: new Tween(0), y: new Tween(0), z: new Tween(0), distance: new Tween(VIEWS.far.distance) }
  const shake = new Tween(1)
  const checkpoints = level.checkpoints.map(({ name, place: [x, y, z] }) => ({
    name,
    place: [x, y - 0.035, z],
    green: new Tween(0),
  }))
  const trails = Array.from({ length: TRAILS }, () => ({ alpha: new Tween(0) }))
  const camera = [0, 0, 0] // the point that it follows
  let nextTrail = 0
  let spawn = level.spawn
  let treadmill // that carries the agent
  let untilStop = 0 // seconds left in the current move
  let untilUp = 0 // seconds left on the ground
  let time = 0
  let elapsed = 0
  let hasStarted = false
  let isOver = false
  let isSlowed = false
  let stats = { hit: 0, dodged: 0 }

  const place = (x, y, z) => [x, y, z].forEach((value, i) => tweens[i].to(value, 0))
  const getPlace = () => ({ x: agent.x.value, y: agent.y.value, z: agent.z.value, angle: agent.angle.value })
  const setView = (name) => {
    VIEWS[name].angle.forEach((value, i) => view['xyz'[i]].to(value, 1, quintOut))
    view.distance.to(VIEWS[name].distance, 1, quintOut)
  }

  function respawn() {
    place(...spawn)
    agent.angle.to(Math.PI, 0)
    treadmill = undefined
    untilStop = 0
    untilUp = 0
    character.stop('run')
    character.stop('fall')
    character.play('idle')
  }

  const terminal = createTerminal({
    onComplete() {
      isSlowed = true
      treadmills.slowDown()
      scene.setTerminal('red')
      closeTerminal()
    },
    onRestart() {
      spawn = level.spawn
      closeTerminal()
      respawn()
      jumpCamera()
    },
    onClose: closeTerminal,
  })

  function closeTerminal() {
    if (!terminal.isOpen) return
    terminal.close()
    setView('far')
  }

  function jumpCamera() {
    ;['x', 'y', 'z'].forEach((axis, i) => (camera[i] = agent[axis].value))
  }

  function leaveTrail() {
    scene.setTrail(nextTrail, getPlace())
    const { alpha } = trails[nextTrail]
    alpha.to(0.25, 0)
    alpha.to(0, TRAIL_DURATION, expoOut)
    nextTrail = (nextTrail + 1) % TRAILS
  }

  function fall() {
    stats.hit++
    sound.play('post')
    hud.notify()
    hud.loseTime(PENALTY)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shake.to(0, 0)
      shake.to(1, SHAKE.duration, linear)
    }
    untilUp = FALL_DURATION
    untilStop = 0
    place(agent.x.value, agent.y.value, agent.z.value)
    character.stop('idle')
    character.stop('run')
    character.play('fall')
  }

  // What the agent touches, once it is somewhere
  function checkTouch() {
    const x = agent.x.value
    const z = agent.z.value
    if (treadmill && (x - AGENT_SIZE < EDGES[0] || x + AGENT_SIZE > EDGES[1])) return fall()
    for (const { posts, z: row } of treadmills.all) {
      if (Math.abs(row - z) > 1.5) continue
      for (const post of posts) {
        const { min, max } = level.posts[post.type].box
        const isTouched =
          post.x + min[0] < x + AGENT_SIZE &&
          post.x + max[0] > x - AGENT_SIZE &&
          post.z + min[2] < z + AGENT_SIZE &&
          post.z + max[2] > z - AGENT_SIZE
        if (isTouched) return fall()
        // It went past the agent
        const side = Math.sign(post.x - x)
        if (post.side && side !== post.side && !post.isDodged) {
          post.isDodged = true
          stats.dodged++
        }
        post.side = side
      }
    }
  }

  function finish() {
    isOver = true
    hud.openReport({ elapsed, ...stats })
  }

  respawn()
  jumpCamera()
  VIEWS.far.angle.forEach((value, i) => view['xyz'[i]].to(value, 0))
  // The lines first, then the metal
  appeared.green.to(1, 10, expoOut)
  hud.setCaption('controls')

  return {
    move([stepX, stepZ]) {
      if (isOver || untilStop > 0 || untilUp > 0) return
      hasStarted = true
      const hits = level.getGround(agent.x.value + stepX, agent.z.value + stepZ)
      if (!hits.length) return
      const names = hits.map(({ name }) => name)
      let x = agent.x.value + stepX
      let z = agent.z.value + stepZ
      let { y } = hits[0]

      const checkpoint = checkpoints.find(({ name }) => names.includes(name))
      if (checkpoint) {
        y = agent.y.value
        spawn = [checkpoint.place[0], y, checkpoint.place[2]]
        checkpoint.green.to(1, 2, expoOut)
      }
      treadmill = undefined
      if (!hits[0].name.startsWith('zone_treadmill')) {
        x = Math.floor(x) + 0.5
        z = Math.floor(z) + 0.5
      }

      leaveTrail()
      sound.dash()
      character.play('run')
      untilStop = MOVE_DURATION
      agent.x.to(x, MOVE_DURATION, easeOut)
      agent.y.to(y, MOVE_DURATION, easeOut)
      agent.z.to(z, MOVE_DURATION, easeOut)
      // The shortest way around
      const angle = Math.atan2(stepX, stepZ)
      const turn = angle - agent.angle.value
      agent.angle.to(agent.angle.value + Math.atan2(Math.sin(turn), Math.cos(turn)), MOVE_DURATION, easeOut)

      hud.setCaption(names.includes('zone_tuto') ? 'story' : undefined)
      if (names.includes('zone_endgame')) finish()
      if (names.includes('zone_terminal') && !isSlowed) {
        if (terminal.isOpen) return
        terminal.open()
        setView('close')
      } else {
        closeTerminal()
      }
    },

    look(x, y) {
      look.x.to(x * LOOK.x, 2, quintOut)
      look.y.to(y * LOOK.y, 2, quintOut)
    },

    restart() {
      hud.closeReport()
      treadmills.reset()
      scene.setTerminal('green')
      for (const { green } of checkpoints) green.to(0, 0)
      spawn = level.spawn
      stats = { hit: 0, dodged: 0 }
      elapsed = 0
      hasStarted = false
      isOver = false
      isSlowed = false
      respawn()
      jumpCamera()
      hud.setCaption('controls')
    },

    update(delta) {
      const previous = time
      time += delta
      if (previous < 1 && time >= 1) appeared.black.to(1, 10, expoOut)
      if (previous < 1.5 && time >= 1.5) appeared.solid.to(1, 3, expoOut)
      if (hasStarted && !isOver) elapsed += delta

      const animated = [
        ...tweens,
        ...Object.values(appeared),
        ...Object.values(look),
        ...Object.values(view),
        shake,
        ...checkpoints.map(({ green }) => green),
        ...trails.map(({ alpha }) => alpha),
      ]
      for (const tween of animated) tween.update(delta)

      if (untilStop > 0) {
        untilStop -= delta
        if (untilStop <= 0) {
          character.stop('run')
          const { x, z } = agent
          const isOnTreadmill = level.getGround(x.value, z.value)[0]?.name.startsWith('zone_treadmill')
          treadmill = isOnTreadmill ? treadmills.find(z.value) : undefined
        }
      }

      treadmills.update(delta, [camera[0], camera[1] + 5, camera[2] + 5])
      if (treadmill) agent.x.to(agent.x.value + treadmill.velocity * delta, 0)

      if (untilUp > 0) {
        untilUp -= delta
        if (untilUp <= 0) respawn()
      } else if (!isOver) {
        checkTouch()
      }
      character.update(delta)

      const follow = 1 - Math.exp(-FOLLOW * delta)
      ;['x', 'y', 'z'].forEach((axis, i) => (camera[i] += (agent[axis].value - camera[i]) * follow))
      const distance = view.distance.value * Math.max(LEAST_ASPECT / (canvas.clientWidth / canvas.clientHeight), 1)
      const target = [camera[0], camera[1] + LOOK_HEIGHT, camera[2]]
      const wiggle = Math.sin(shake.value * SHAKE.wiggles * Math.PI) * (1 - shake.value) * SHAKE.distance
      const eye = [
        camera[0] + view.x.value * distance + look.x.value + wiggle,
        camera[1] + view.y.value * distance + look.y.value,
        camera[2] + view.z.value * distance,
      ]

      hud.update(elapsed)
      scene.draw({
        time,
        eye,
        target,
        appeared: {
          green: appeared.green.value,
          black: appeared.black.value,
          solid: appeared.solid.value,
        },
        treadmills: treadmills.all,
        agent: getPlace(),
        checkpoints: checkpoints.map(({ place: at, green }) => ({ place: at, green: green.value })),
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
  const treadmills = createTreadmills(level.treadmills)
  const game = createGame({ level, character, treadmills, scene, sound, hud: createHud() })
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
