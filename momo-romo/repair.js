// The mini-game. For each of the 3 seams, Momo brings the pieces together, one key at a time and
// in time with the music, then Romo turns into a brush and paints the seam with gold.

import { Animation } from './animation.js'
import { RED } from './bowl.js'
import { backIn, backOut, Tween } from './tween.js'

// When to press each of the 6 keys in the 3 songs, in seconds. The first one is only the start.
const BEATS = [
  [2.2, 3.79, 5.33, 7.07, 8.78, 10.4, 12.1],
  [1.9, 3.4, 5.08, 6.25, 7.9, 9.5, 11.2],
  [2.6, 4.03, 5.45, 7.08, 8.4, 10, 11.5],
]
const EARLY = 0.3 // seconds
const LATE = 0.2
const MOVED = [[0, 1], [2], [3]] // the pieces that come closer for each seam
const PAINT_REACH = 3.2 // how close to the seam the brush has to be, the bowl is 82 wide
const FINGER_REACH = 22 // same for a finger, in pixels

const FAR = 200 // where the camera is
const NEAR = 125 // same, to paint
const SCALE = 1.2

// Q, M... are under the same fingers as A, L... on the other keyboard
async function getKeys() {
  const layout = await navigator.keyboard?.getLayoutMap?.().catch(() => undefined)
  return [...(layout?.get('KeyQ') === 'a' ? 'qmdkgh' : 'aldjgh')]
}

export function createRepair({ view, bowl, sound, element, pointer }) {
  const find = (selector) => element.querySelector(selector)
  const keyButton = find('.key')
  const letter = keyButton.querySelector('span')
  const ring = keyButton.querySelector('.ring')
  const nextKey = find('.next')
  const steps = [...element.querySelectorAll('.steps li')]
  const numbers = [...element.querySelectorAll('.countdown img')]

  const momo = new Animation('momo-power', 8, 8, {
    wait: { first: 52, last: 63, duration: 0.1 },
    start: { first: 41, last: 51, duration: 0.1 },
    power: { first: 0, last: 19, duration: 0.1 },
  })
  const mood = new Animation('momo-power', 8, 8, {
    power: { first: 36, last: 39, duration: 0.15 },
    win: { first: 20, last: 27, duration: 0.15 },
    lose: { first: 28, last: 35, duration: 0.15 },
  })
  const romo = new Animation('romo-brush', 8, 8, {
    cloud: { first: 0, last: 5, duration: 0.14 },
    toBrush: { first: 6, last: 19, duration: 0.06 },
    brush: { first: 20, last: 26, duration: 0.14 },
    toCloud: { first: 27, last: 41, duration: 0.06 },
  })

  const zoom = new Tween(FAR)
  const glow = new Tween(0)
  const bowlSize = new Tween(0)
  const title = new Tween(0)
  const pull = [0, 1, 2, 3].map(() => new Tween(1))
  const brush = { x: 60, y: -5 }
  const tweens = [zoom, glow, bowlSize, title, ...pull]

  let keys = []
  let hasMood = false
  let song // while Momo plays
  let round = 0
  let step = 0
  let isPainting = false
  let lastPlace
  let end // what to call when Momo or Romo is done
  let onGo
  let waits = []

  // On the clock of the music, that stops while the page is hidden
  const wait = (seconds) => new Promise((resolve) => waits.push({ until: sound.time + seconds, resolve }))

  const show = (name) => (element.dataset.show = name)

  function setMood(name) {
    hasMood = true
    mood.play(name)
  }

  const spreadOut = () => {
    for (const index of MOVED[round]) pull[index].to(1, 0.5)
  }

  function updateKeys() {
    keyButton.classList.toggle('left', step % 2 === 1)
    nextKey.classList.toggle('left', step % 2 === 0)
    letter.textContent = keys[step] ?? ''
    nextKey.textContent = keys[step + 1] ?? ''
    nextKey.hidden = !keys[step + 1]
    steps.forEach((item, i) => item.classList.toggle('done', i < step))
  }

  function finishSong(isWon) {
    if (!isWon) song.music.stop()
    song = undefined
    show('')
    end(isWon)
  }

  function press(key) {
    if (!song || step >= keys.length) return
    const time = song.music.time
    // Nothing to press yet
    if (time < song.beats[step]) return
    const isInTime = time > song.beats[step + 1] - EARLY && time < song.beats[step + 1] + LATE
    if (key !== keys[step] || !isInTime) return finishSong(false)

    step++
    for (const index of MOVED[round]) pull[index].to(1 - step / keys.length, 0.5)
    keyButton.classList.remove('hit')
    void keyButton.offsetWidth // restarts the animation
    keyButton.classList.add('hit')
    updateKeys()
    if (step === keys.length) finishSong(true)
  }

  // Counts down, then plays the song. The music starts before the end of the countdown.
  async function count() {
    show('countdown')
    let music
    for (const number of [3, 2, 1, 0]) {
      for (const image of numbers) image.classList.toggle('beat', image === numbers[3 - number])
      if (number) sound.play(`count-${number}`)
      if (number === 1) music = await sound.play(`momo-${round + 1}`)
      await wait(number ? 1 : 0.75)
    }
    return music
  }

  async function bringTogether() {
    step = 0
    updateKeys()
    hasMood = false
    momo.play('start', 'power')
    const music = await count()
    setMood('power')
    show('keys')
    const isWon = await new Promise((resolve) => {
      end = resolve
      song = { music, beats: BEATS[round] }
    })
    setMood(isWon ? 'win' : 'lose')
    if (isWon) return music
    spreadOut()
    show('again')
    await wait(1.5)
    return bringTogether()
  }

  async function paint() {
    const seam = round + 1
    show('romo')
    sound.play('ready')
    zoom.to(NEAR, 1.2)
    romo.play('toBrush', 'brush')
    const music = await sound.play('romo', { volume: 0.8, loop: true })
    lastPlace = undefined
    await new Promise((resolve) => {
      end = resolve
      isPainting = seam
    })
    isPainting = false
    show('')
    music.stop(0.5)
    sound.play('activated')
    setMood('win')
    romo.play('toCloud', 'cloud')
    zoom.to(FAR, 1.2)
    glow.to(1, 0.5, backOut)
    await wait(1)
    glow.to(0, 0.5, backIn)
    await wait(0.5)
  }

  // The brush paints everything it passes, but only from where the gold stopped
  function updatePaint(delta) {
    // A finger that comes back starts from where it lands
    if (!pointer.isActive) {
      lastPlace = undefined
      return
    }
    const place = view.getPlace(pointer.x, pointer.y)
    const pixel = view.getExtent()[1] / (view.getSize()[1] / 2)
    const reach = pointer.isTouch ? Math.max(PAINT_REACH, FINGER_REACH * pixel) : PAINT_REACH
    const from = lastPlace ?? place
    lastPlace = place
    brush.x += (place[0] - brush.x) * (1 - Math.exp(-20 * delta))
    brush.y += (place[1] - brush.y) * (1 - Math.exp(-20 * delta))

    const seam = bowl.getSeam(isPainting)
    const distance = Math.hypot(place[0] - from[0], place[1] - from[1])
    const count = Math.max(1, Math.ceil(distance))
    for (let i = 1; i <= count; i++) {
      const x = from[0] + ((place[0] - from[0]) * i) / count
      const y = from[1] + ((place[1] - from[1]) * i) / count
      while (bowl.gold[isPainting] < seam.length) {
        const [seamX, seamY] = seam[bowl.gold[isPainting]]
        if (Math.hypot(seamX * SCALE - x, seamY * SCALE - y) > reach) break
        bowl.gold[isPainting]++
      }
    }
    if (bowl.gold[isPainting] === seam.length) end()
  }

  // Where to paint next
  function addDot(index) {
    const next = bowl.getSeam(index)[bowl.gold[index]]
    if (!next) return
    const size = 1.3 + 0.4 * Math.sin(sound.time * 6)
    const corner = (i) => {
      const angle = (i / 24) * 2 * Math.PI
      return [next[0] * SCALE + Math.cos(angle) * size, next[1] * SCALE + Math.sin(angle) * size, 0, 0]
    }
    const middle = [next[0] * SCALE, next[1] * SCALE, 0, 0]
    const points = Array.from({ length: 24 }, (_, i) => [middle, corner(i), corner(i + 1)]).flat()
    view.addShape('bowl', points, { color: RED })
  }

  return {
    press,

    // Tapping the key is enough on a touch screen
    pressCurrent: () => press(keys[step]),

    go: () => onGo?.(),

    // Resolves once the bowl is repaired
    async play() {
      keys = await getKeys()
      element.classList.add('open')
      sound.play('slide')
      await wait(1)
      for (const tween of [title, glow, bowlSize]) tween.to(1, 0.5, backOut)
      await wait(2.2)
      for (const tween of [title, glow, bowlSize]) tween.to(0, 0.5, backIn)
      await wait(0.6)
      show('rules')
      await new Promise((resolve) => (onGo = resolve))
      onGo = undefined
      sound.play('ready')
      bowlSize.to(1, 0.5, backOut)

      for (round = 0; round < MOVED.length; round++) {
        const music = await bringTogether()
        await wait(1)
        music.stop(1)
        await paint()
      }

      hasMood = false
      momo.play('wait')
      glow.to(1, 0.5, backOut)
      show('great')
      sound.play('repaired')
      await wait(3)
      element.classList.add('closed')
      sound.play('slide')
    },

    update(delta) {
      const due = waits.filter(({ until }) => until <= sound.time)
      waits = waits.filter(({ until }) => until > sound.time)
      for (const { resolve } of due) resolve()
      for (const tween of tweens) tween.update(delta)
      for (const drawing of [momo, mood, romo]) drawing.update(delta)
      pull.forEach((tween, i) => (bowl.spread[i] = tween.value))
      view.camera.z = zoom.value

      if (song) {
        const from = song.beats[step]
        const to = song.beats[step + 1]
        const { time } = song.music
        // It closes on the key when it is time to press it
        const left = Math.min(1, (to - time) / (to - from))
        ring.style.transform = `scale(${1 + Math.max(left, 0)})`
        if (time > to + LATE) finishSong(false)
      }
      if (isPainting) updatePaint(delta)
      else {
        const amount = 1 - Math.exp(-6 * delta)
        brush.x += (60 - brush.x) * amount
        brush.y += (-5 - brush.y) * amount
      }
    },

    add() {
      const { value } = glow
      view.addPicture('ground', { x: 0, y: -40, width: 179, height: 53 })
      view.addShape(
        'ground',
        [[-200, -66], [200, -66], [-200, -200], [-200, -200], [200, -66], [200, -200]].map((point) => [...point, 0, 0]),
        { color: [1, 1, 1] },
      )
      if (value > 0) {
        view.addPicture('rosace', { x: 0, y: 0, width: 112.6 * value, height: 114 * value, opacity: Math.min(value, 1) })
        view.addPicture('glow', { x: 0, y: 0, width: 108.6 * value, height: 107.8 * value, opacity: Math.min(value, 1) })
      }
      if (bowlSize.value > 0) {
        bowl.add(view, { x: 0, y: 0, z: 0, scale: SCALE * bowlSize.value, guide: isPainting || undefined })
      }
      if (isPainting) addDot(isPainting)
      if (title.value > 0) view.addPicture('title', { x: 0, y: 0, width: 72 * title.value, height: 72 * title.value })
      const place = { x: -65, y: -5, width: 55, height: 55 }
      view.addPicture('momo-power', { ...place, uv: momo.uv })
      if (hasMood) view.addPicture('momo-power', { ...place, uv: mood.uv })
      // The brush is held by its tip
      const tip = isPainting ? [21, 15] : [0, 0]
      view.addPicture('romo-brush', { x: brush.x + tip[0], y: brush.y + tip[1], width: 45, height: 45, uv: romo.uv })
    },
  }
}
