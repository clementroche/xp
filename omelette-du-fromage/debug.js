// A DialKit panel that changes the characters, the grade and the edges, and shows each step of the shader
// under the portrait. #debug in the address opens it. Only on a local address.

const getUrl = (name) => new URL(`./vendor/dialkit/${name}`, import.meta.url).href

// A plain script and its styles, as DialKit has no module that runs without a bundler
function load(tag, attributes) {
  return new Promise((resolve, reject) => {
    const element = Object.assign(document.createElement(tag), attributes)
    element.onload = resolve
    element.onerror = () => reject(new Error('Could not load DialKit'))
    document.head.append(element)
  })
}

function createCounter() {
  let frames = 0
  let counted = performance.now()
  let rate = 0
  requestAnimationFrame(function frame(now) {
    requestAnimationFrame(frame)
    frames++
    if (now - counted < 500) return
    rate = (frames * 1000) / (now - counted)
    frames = 0
    counted = now
  })
  return () => rate
}

// `lists` has the choices of `charset` and `view`
export async function createDebugger(settings, lists) {
  await Promise.all([
    load('link', { rel: 'stylesheet', href: getUrl('styles.css') }),
    load('script', { src: getUrl('browser.global.js') }),
  ])
  const { createDialKit, createDialRoot } = window.DialKit

  const select = (key) => ({ type: 'select', options: lists[key], default: settings[key] })
  const range = (key, min, max) => [settings[key], min, max, 0.01]
  createDialRoot({ defaultOpen: location.hash === '#debug' })
  const dial = createDialKit('omelette-du-fromage', {
    fps: { type: 'monitor', read: createCounter(), min: 0, decimals: 0, interval: 500 },
    charset: select('charset'),
    grade: {
      brightness: range('brightness', 0, 3),
      contrast: range('contrast', 0, 3),
      saturation: range('saturation', 0, 2),
      gamma: range('gamma', 0.25, 3),
    },
    edges: {
      sigma: range('sigma', 0.3, 3),
      spread: range('spread', 1, 3),
      amount: range('amount', 0, 2),
      threshold: range('threshold', 0, 0.5),
      coverage: range('coverage', 0, 1),
    },
    time: {
      smoothing: range('smoothing', 0, 1),
      hold: range('hold', 0, 0.75),
    },
    step: {
      view: select('view'),
      opacity: range('opacity', 0, 1),
    },
  })

  dial.subscribe(({ charset, grade, edges, time, step }) => {
    const isNewView = step.view !== settings.view
    Object.assign(settings, { charset }, grade, edges, time, step)
    // Choosing a step shows it
    if (isNewView && !step.opacity) dial.setValue('step.opacity', 1)
  })
}
