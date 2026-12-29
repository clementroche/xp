// A DialKit panel that changes how the grains are spread, drawn and seen. #debug in the address opens it.
// Only on a local address.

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

export async function createDebugger(settings, { maxCount }) {
  await Promise.all([
    load('link', { rel: 'stylesheet', href: getUrl('styles.css') }),
    load('script', { src: getUrl('browser.global.js') }),
  ])
  const { createDialKit, createDialRoot } = window.DialKit

  createDialRoot({ defaultOpen: location.hash === '#debug' })
  const dial = createDialKit('particles', {
    fps: { type: 'monitor', read: createCounter(), min: 0, decimals: 0, interval: 500 },
    additive: settings.additive,
    spread: {
      jitter: [settings.jitter, 0, 5, 0.01],
      count: [settings.count, 1024, maxCount, 1024],
    },
    look: {
      size: [settings.size, 0.002, 0.04, 0.0005],
      distance: [settings.distance, 1.5, 8, 0.1],
      spin: [settings.spin, -2, 2, 0.01],
    },
  })

  dial.subscribe(({ additive, spread, look }) => Object.assign(settings, { additive }, spread, look))
}
