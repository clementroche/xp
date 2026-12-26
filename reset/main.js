import { createAd } from './ad.js'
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

const MOVE_DURATION = 0.15
const FALL_DURATION = 0.7
const TRAIL_DURATION = 0.9
const EDGES = [-7, 6] // where the machines at the ends of the treadmills catch the agent
const AGENT_SIZE = 0.2 // from its middle
const PENALTY = 10 // minutes
const AD_EVERY = 3 // falls
const AD_PENALTY = 30 // minutes

const VIEWS = {
  far: { angle: normalize([1.1, 6, 6]), distance: 7 },
  close: { angle: normalize([-1.1, 6, 6]), distance: 3.5 },
}
const LEAST_ASPECT = 1.1 // narrower screens see from further away
const LOOK_HEIGHT = 0.75
const INTRO = {
  view: { angle: normalize([1.1, 2.6, 6]), distance: 8 },
  // Where the camera is before it follows the agent, and what it looks at
  opening: { eye: [16, 4.8, 12.9], target: [0, 3, 7.6], duration: 3.5 },
  float: 0.25, // how far down the phone goes
  screen: [0, 4.35, -1.28],
  enterDuration: 2.2,
}
const FOLLOW = 3 // per second
const LOOK = { x: 0.2, y: 0.4 } // how far the pointer moves the camera
const SHAKE = { distance: 0.2, duration: 0.8, wiggles: 8 }

const expoOut = (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t))
const quintOut = (t) => 1 - (1 - t) ** 5
const quintIn = (t) => t ** 5
const cubicInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3)
const linear = (t) => t
// How far the back of the agent is behind its front during a dash
const getStretch = (t) => quintOut(t) - t ** 3
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

const canvas = document.querySelector('body > canvas')
const volume = document.querySelector('.volume')
const bars = [...volume.querySelectorAll('span')]
const slider = volume.querySelector('input')
slider.value = localStorage.getItem('reset-volume') ?? slider.value

function createGame({ level, character, treadmills, scene, sound, hud }) {
  const agent = { x: new Tween(0), y: new Tween(0), z: new Tween(0), angle: new Tween(0) }
  const tweens = [...Object.values(agent)]
  const dash = { progress: new Tween(1), step: [0, 0, 0] }
  const appeared = { green: new Tween(0), black: new Tween(0), solid: new Tween(0) }
  const look = { x: new Tween(0), y: new Tween(0) }
  const view = { x: new Tween(0), y: new Tween(0), z: new Tween(0), distance: new Tween(VIEWS.far.distance) }
  const shake = new Tween(1)
  const opening = new Tween(0) // from the opening shot of the intro to the agent
  const entering = new Tween(0) // from the agent to the inside of the phone
  const checkpoints = level.checkpoints.map(({ name, place: [x, y, z] }) => ({
    name,
    place: [x, y - 0.035, z],
    green: new Tween(0),
  }))
  const trails = Array.from({ length: TRAILS }, () => ({ alpha: new Tween(0) }))
  const camera = [0, 0, 0] // the point that it follows
  let nextTrail = 0
  let stage = 'intro'
  let ground = level.intro.getGround
  let spawn = level.intro.spawn
  let treadmill // that carries the agent
  let untilStop = 0 // seconds left in the current move
  let untilUp = 0 // seconds left on the ground
  let untilLevel = 0 // seconds left on the way into the phone
  let nextStep // asked for during the current move
  let sinceAppeared = 0
  let falls = 0 // since the last ad
  let time = 0
  let elapsed = 0
  let isPaused = true // by the briefing, then by ads
  let hasStarted = false
  let isOver = false
  let isSlowed = false
  let stats = { hit: 0, dodged: 0 }

  const place = (x, y, z) => [x, y, z].forEach((value, i) => tweens[i].to(value, 0))
  const getPlace = () => ({ x: agent.x.value, y: agent.y.value, z: agent.z.value, angle: agent.angle.value })
  const setView = ({ angle, distance }, duration = 1) => {
    angle.forEach((value, i) => view['xyz'[i]].to(value, duration, quintOut))
    view.distance.to(distance, duration, quintOut)
  }

  function respawn() {
    place(...spawn)
    dash.progress.to(1, 0)
    agent.angle.to(Math.PI, 0)
    treadmill = undefined
    untilStop = 0
    untilUp = 0
    nextStep = undefined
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
      for (const { green } of checkpoints) green.to(0, 0)
      closeTerminal()
      respawn()
      jumpCamera()
    },
    onClose: closeTerminal,
  })

  function closeTerminal() {
    if (!terminal.isOpen) return
    terminal.close()
    setView(VIEWS.far)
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
      isPaused = false
      hud.loseTime(AD_PENALTY)
    },
    onRefused: restart,
  })

  function jumpCamera() {
    ;['x', 'y', 'z'].forEach((axis, i) => (camera[i] = agent[axis].value))
  }

  function leaveTrail(end) {
    scene.setTrail(nextTrail, getPlace(), end)
    const { alpha } = trails[nextTrail]
    alpha.to(1, 0)
    alpha.to(0, TRAIL_DURATION, linear)
    nextTrail = (nextTrail + 1) % TRAILS
  }

  function fall() {
    stats.hit++
    falls++
    sound.play('post')
    hud.notify()
    hud.loseTime(PENALTY)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shake.to(0, 0)
      shake.to(1, SHAKE.duration, linear)
    }
    untilUp = FALL_DURATION
    untilStop = 0
    nextStep = undefined
    place(agent.x.value, agent.y.value, agent.z.value)
    dash.progress.to(1, 0)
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

  // The lines first, then the metal
  function appear() {
    for (const tween of Object.values(appeared)) tween.to(0, 0)
    appeared.green.to(1, 10, expoOut)
    sinceAppeared = 0
  }

  function enterPhone() {
    const duration = INTRO.enterDuration
    untilLevel = duration
    entering.to(1, duration, quintIn)
    agent.y.to(agent.y.value + 1.1, duration / 2)
    agent.z.to(INTRO.screen[2] - 0.6, duration / 2, quintIn)
    hud.setCaption()
    sound.play('enter')
  }

  function startLevel() {
    stage = 'level'
    ground = level.getGround
    spawn = level.spawn
    untilLevel = 0
    for (const { alpha } of trails) alpha.to(0, 0)
    respawn()
    jumpCamera()
    setView(VIEWS.far, 0)
    appear()
    sound.setStage('level')
    sound.play('level')
    hud.setCaption('controls')
  }

  function restart() {
    hud.closeReport()
    treadmills.reset()
    scene.setTerminal('green')
    for (const { green } of checkpoints) green.to(0, 0)
    spawn = level.spawn
    stats = { hit: 0, dodged: 0 }
    falls = 0
    elapsed = 0
    isPaused = false
    hasStarted = false
    isOver = false
    isSlowed = false
    respawn()
    jumpCamera()
    hud.setCaption('controls')
  }

  function move([stepX, stepZ]) {
    if (isPaused || isOver || untilUp > 0 || untilLevel > 0) return
    if (untilStop > 0) {
      nextStep = [stepX, stepZ]
      return
    }
    const hits = ground(agent.x.value + stepX, agent.z.value + stepZ)
    if (!hits.length) return
    if (stage === 'level') hasStarted = true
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
    if (stage === 'level' && !hits[0].name.startsWith('zone_treadmill')) {
      x = Math.floor(x) + 0.5
      z = Math.floor(z) + 0.5
    }

    leaveTrail([x, y, z])
    sound.dash()
    character.play('run')
    untilStop = MOVE_DURATION
    dash.step = [x - agent.x.value, y - agent.y.value, z - agent.z.value]
    dash.progress.to(0, 0)
    dash.progress.to(1, MOVE_DURATION, linear)
    agent.x.to(x, MOVE_DURATION, quintOut)
    agent.y.to(y, MOVE_DURATION, quintOut)
    agent.z.to(z, MOVE_DURATION, quintOut)
    // The shortest way around
    const angle = Math.atan2(stepX, stepZ)
    const turn = angle - agent.angle.value
    agent.angle.to(agent.angle.value + Math.atan2(Math.sin(turn), Math.cos(turn)), MOVE_DURATION / 2, easeOut)

    hud.setCaption(names.includes('zone_tuto') ? 'story' : undefined)
    if (stage === 'intro') return
    if (names.includes('zone_endgame')) finish()
    if (names.includes('zone_terminal') && !isSlowed) {
      if (terminal.isOpen) return
      terminal.open()
      setView(VIEWS.close)
    } else {
      closeTerminal()
    }
  }

  respawn()
  jumpCamera()
  setView(INTRO.view, 0)
  sound.setStage('intro')

  return {
    move,
    restart,

    // The walk to the phone, or straight to the level
    begin(isSkipped) {
      isPaused = false
      if (isSkipped) return startLevel()
      appear()
      opening.to(1, INTRO.opening.duration, cubicInOut)
      hud.setCaption('controls')
    },

    look(x, y) {
      look.x.to(x * LOOK.x, 2, quintOut)
      look.y.to(y * LOOK.y, 2, quintOut)
    },

    update(delta) {
      const previous = sinceAppeared
      time += delta
      sinceAppeared += delta
      if (previous < 1 && sinceAppeared >= 1) appeared.black.to(1, 10, expoOut)
      if (previous < 1.5 && sinceAppeared >= 1.5) appeared.solid.to(1, 3, expoOut)
      if (hasStarted && !isOver && !isPaused) elapsed += delta

      const animated = [
        ...tweens,
        ...Object.values(appeared),
        ...Object.values(look),
        ...Object.values(view),
        shake,
        opening,
        entering,
        ...checkpoints.map(({ green }) => green),
        ...trails.map(({ alpha }) => alpha),
        dash.progress,
      ]
      for (const tween of animated) tween.update(delta)

      if (untilStop > 0) {
        untilStop -= delta
        if (untilStop <= 0) {
          character.stop('run')
          const { x, z } = agent
          const names = ground(x.value, z.value).map(({ name }) => name)
          treadmill = names[0]?.startsWith('zone_treadmill') ? treadmills.find(z.value) : undefined
          const step = nextStep
          nextStep = undefined
          if (names.includes('zone_interact')) enterPhone()
          else if (step) move(step)
        }
      }

      if (untilLevel > 0) {
        untilLevel -= delta
        if (untilLevel <= 0) startLevel()
      }

      if (stage === 'level') treadmills.update(delta, [camera[0], camera[1] + 5, camera[2] + 5])
      if (treadmill) {
        // The machines at both ends stop an agent that has fallen
        const x = agent.x.value + treadmill.velocity * delta
        agent.x.to(untilUp > 0 ? Math.min(Math.max(x, EDGES[0]), EDGES[1]) : x, 0)
      }

      if (untilUp > 0) {
        untilUp -= delta
        if (untilUp <= 0) {
          respawn()
          if (falls >= AD_EVERY) {
            falls = 0
            isPaused = true
            ad.open()
          }
        }
      } else if (stage === 'level' && !isOver) {
        checkTouch()
      }
      character.update(delta)

      const follow = 1 - Math.exp(-FOLLOW * delta)
      ;['x', 'y', 'z'].forEach((axis, i) => (camera[i] += (agent[axis].value - camera[i]) * follow))
      const distance = view.distance.value * Math.max(LEAST_ASPECT / (canvas.clientWidth / canvas.clientHeight), 1)
      let target = [camera[0], camera[1] + LOOK_HEIGHT, camera[2]]
      const wiggle = Math.sin(shake.value * SHAKE.wiggles * Math.PI) * (1 - shake.value) * SHAKE.distance
      let eye = [
        camera[0] + view.x.value * distance + look.x.value + wiggle,
        camera[1] + view.y.value * distance + look.y.value,
        camera[2] + view.z.value * distance,
      ]
      const phone = -(Math.sin(time) / 2 + 0.5) * INTRO.float
      if (stage === 'intro') {
        const [x, y, z] = [INTRO.screen[0], INTRO.screen[1] + phone, INTRO.screen[2]]
        eye = mix(mix(INTRO.opening.eye, eye, opening.value), [x, y, z + 0.15], entering.value)
        // It turns to the screen before it goes there
        const turn = cubicInOut(Math.min((2 * entering.elapsed) / INTRO.enterDuration, 1))
        target = mix(mix(INTRO.opening.target, target, opening.value), [x, y, z - 1], turn)
      }

      hud.update(elapsed)
      const behind = getStretch(dash.progress.value)
      const stretch = dash.step.map((v) => v * behind)
      scene.draw({
        stage,
        phone,
        fade: stage === 'intro' ? Math.max(entering.value * 5 - 4, 0) : 0,
        time,
        eye,
        target,
        appeared: {
          green: appeared.green.value,
          black: appeared.black.value,
          solid: appeared.solid.value,
        },
        treadmills: treadmills.all,
        // Once inside the phone, it is hidden
        agent: untilLevel > 0 && untilLevel < INTRO.enterDuration / 2 ? undefined : { ...getPlace(), stretch },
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

function listen(game, sound, scene) {
  const start = () => {
    sound.start()
    scene.playVideos()
  }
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

  const briefing = document.querySelector('.briefing')
  briefing.addEventListener('click', ({ target }) => {
    const action = target.closest('[data-action]')?.dataset.action
    if (!action) return
    briefing.close()
    game.begin(action === 'skip')
  })
  briefing.show()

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
  const treadmills = createTreadmills(level.treadmills)
  const game = createGame({ level, character, treadmills, scene, sound, hud: createHud() })
  listen(game, sound, scene)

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
