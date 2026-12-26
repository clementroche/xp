// The ad after a few falls: every dark pattern of mobile game ads, in one place. Nothing in it is real.

import { createPins } from './pins.js'

const DURATION = 12 // seconds
const TROLL = { at: 2, to: 7 } // it was too close to the end
const DODGES = 4 // of the close button, before it gives up
const STORE_DURATION = 3500
const TAUNTS = [
  'So close! 99% of players fail here',
  'My grandma did it in 3 seconds',
  'Your IQ: 12. Try again!',
  'Agent X trusted you',
  'Have you tried being better?',
]

export function createAd({ onStart, onFail, onWatched, onRefused }) {
  const root = document.querySelector('.ad')
  const find = (selector) => root.querySelector(selector)
  const views = [...root.querySelectorAll('[data-view]')]
  const countdown = find('.ad-countdown')
  const close = find('.ad-close')
  const title = find('.ad-title')
  const store = find('.ad-store')
  const reward = find('.ad-reward')
  let left // seconds
  let isTrolled
  let dodges
  let fails
  let last
  let request
  let storeTimeout

  const pins = createPins(find('canvas'), {
    onFail() {
      title.textContent = TAUNTS[fails++ % TAUNTS.length]
      onFail()
    },
  })

  function show(name) {
    for (const view of views) view.hidden = view.dataset.view !== name
  }

  const isPaused = () => !store.hidden || document.hidden

  function updateCountdown() {
    const isDone = left <= 0
    countdown.textContent = isDone ? 'Reward unlocked!' : `Reward in ${Math.ceil(left)}s`
    if (!isDone || !reward.hidden) return
    reward.hidden = false
    reward.querySelector('button').focus()
  }

  function frame(now) {
    request = requestAnimationFrame(frame)
    const delta = Math.min((now - last) / 1000, 0.1)
    last = now
    if (isPaused()) return
    if (reward.hidden) pins.update(delta)
    left -= delta
    if (!isTrolled && left <= TROLL.at) {
      isTrolled = true
      left = TROLL.to
      title.textContent = 'You looked bored, so here is more!'
    }
    updateCountdown()
  }

  function start() {
    left = DURATION
    isTrolled = false
    dodges = 0
    fails = 0
    title.textContent = 'Only 1% can save him!'
    close.dataset.corner = 0
    store.hidden = true
    reward.hidden = true
    pins.reset()
    show('ad')
    updateCountdown()
    last = performance.now()
    request = requestAnimationFrame(frame)
    onStart()
  }

  function stop() {
    cancelAnimationFrame(request)
    clearTimeout(storeTimeout)
    root.close()
  }

  function openStore() {
    clearTimeout(storeTimeout)
    store.hidden = false
    storeTimeout = setTimeout(() => (store.hidden = true), STORE_DURATION)
  }

  // It runs away from the mouse, but not from a finger or a key
  close.addEventListener('pointerenter', ({ pointerType }) => {
    if (pointerType !== 'mouse' || dodges >= DODGES) return
    dodges++
    close.dataset.corner = dodges % 4
  })

  const actions = {
    watch: start,
    refuse() {
      stop()
      onRefused()
    },
    install: openStore,
    finish() {
      stop()
      onWatched()
    },
  }
  root.addEventListener('click', ({ target }) => actions[target.closest('[data-action]')?.dataset.action]?.())

  return {
    open() {
      show('offer')
      root.show()
    },
  }
}
