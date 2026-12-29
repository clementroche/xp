// A DialKit panel that changes the text, the view and the way from an object to the next.
// #debug in the address opens it. Only on a local address.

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

function createCounter(onFrame) {
  let frames = 0
  let counted = performance.now()
  let rate = 0
  requestAnimationFrame(function frame(now) {
    requestAnimationFrame(frame)
    onFrame()
    frames++
    if (now - counted < 500) return
    rate = (frames * 1000) / (now - counted)
    frames = 0
    counted = now
  })
  return () => rate
}

const WIDTHS = [
  'extra-condensed',
  'condensed',
  'semi-condensed',
  'normal',
  'semi-expanded',
  'expanded',
]

export async function createDebugger(settings, { objects, countLetters, onText }) {
  await Promise.all([
    load('link', { rel: 'stylesheet', href: getUrl('styles.css') }),
    load('script', { src: getUrl('browser.global.js') }),
  ])
  const { createDialKit, createDialRoot } = window.DialKit

  // The object also changes from the page
  let shown = settings.object
  const readRate = createCounter(() => {
    if (settings.object === shown) return
    shown = settings.object
    dial.setValue('object', shown)
  })

  createDialRoot({ defaultOpen: location.hash === '#debug' })
  const dial = createDialKit('outline', {
    fps: { type: 'monitor', read: readRate, min: 0, decimals: 0, interval: 500 },
    letters: { type: 'monitor', read: countLetters, min: 0, decimals: 0, interval: 500 },
    object: { type: 'select', options: objects, default: settings.object },
    text: {
      size: [settings.size, 0.03, 0.2, 0.001],
      spacing: [settings.spacing, -0.1, 0.5, 0.01],
      flow: [settings.flow, -6, 6, 0.1],
      weight: [settings.weight, 100, 900, 10],
      width: { type: 'select', options: WIDTHS, default: settings.width },
      hidden: [settings.hidden, 0, 1, 0.01],
    },
    view: {
      zoom: [settings.zoom, 0.1, 1, 0.01],
      distance: [settings.distance, 3, 20, 0.1],
      spin: [settings.spin, -2, 2, 0.01],
    },
    change: {
      duration: [settings.duration, 0.2, 5, 0.1],
      delay: [settings.delay, 0, 0.9, 0.01],
      bend: [settings.bend, 0, 3, 0.05],
    },
    colors: {
      ink: { type: 'color', default: settings.ink, allowGradient: false },
      grey: { type: 'color', default: settings.grey, allowGradient: false },
      yellow: { type: 'color', default: settings.yellow, allowGradient: false },
    },
  })

  let font
  dial.subscribe(({ object, text, view, change, colors }) => {
    if (object !== shown) shown = settings.object = object
    Object.assign(settings, text, view, change, colors)
    const next = [text.weight, text.width, text.spacing].join()
    if (font && next !== font) onText()
    font = next
  })
}
