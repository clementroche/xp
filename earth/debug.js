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

export async function createDebugger(settings, { maxCount, shapes }) {
  await Promise.all([
    load('link', { rel: 'stylesheet', href: getUrl('styles.css') }),
    load('script', { src: getUrl('browser.global.js') }),
  ])
  const { createDialKit, createDialRoot } = window.DialKit

  createDialRoot({ defaultOpen: location.hash === '#debug' })
  const dial = createDialKit('earth', {
    fps: { type: 'monitor', read: createCounter(), min: 0, decimals: 0, interval: 500 },
    additive: settings.additive,
    shape: { type: 'select', options: shapes, default: settings.shape },
    light: [settings.light, 0, 1, 0.01],
    filmGrain: [settings.filmGrain, 0, 1, 0.01],
    trail: [settings.trail, 0, 1, 0.01],
    spread: {
      jitter: [settings.jitter, 0, 10, 0.01],
      count: [settings.count, 256, maxCount, 256],
      wander: [settings.wander, 0, 0.3, 0.005],
      wanderSpeed: [settings.wanderSpeed, 0, 10, 0.1],
    },
    size: {
      size: [settings.size, 0.0005, 0.15, 0.0005],
      sizeRandom: [settings.sizeRandom, 0, 1, 0.01],
      sizeNoise: [settings.sizeNoise, 0, 1, 0.01],
      noiseScale: [settings.noiseScale, 0.1, 5, 0.1],
    },
    elevation: {
      ripple: [settings.ripple, 0, 0.3, 0.001],
      dust: [settings.dust, 0, 10, 0.1],
    },
    pointer: {
      push: [settings.push, 0, 1, 0.01],
    },
    camera: {
      back: [settings.back, 0, 1, 0.01],
      distance: [settings.distance, 1.5, 8, 0.1],
      spin: [settings.spin, -2, 2, 0.01],
    },
  })

  dial.subscribe(({ additive, shape, light, filmGrain, trail, spread, size, elevation, pointer, camera }) =>
    Object.assign(settings, { additive, shape, light, filmGrain, trail }, spread, size, elevation, pointer, camera),
  )
}
