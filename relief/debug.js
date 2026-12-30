// A DialKit panel that changes the relief, the light and the view. #debug in the address opens it.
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

export async function createDebugger(settings, { minDistance, maxDistance }) {
  await Promise.all([
    load('link', { rel: 'stylesheet', href: getUrl('styles.css') }),
    load('script', { src: getUrl('browser.global.js') }),
  ])
  const { createDialKit, createDialRoot } = window.DialKit

  createDialRoot({ defaultOpen: location.hash === '#debug' })
  const dial = createDialKit('relief', {
    fps: { type: 'monitor', read: createCounter(), min: 0, decimals: 0, interval: 500 },
    exaggeration: [settings.exaggeration, 1, 100, 1],
    color: settings.color,
    background: settings.background,
    light: {
      lightAngle: [settings.lightAngle, 0, 360, 1],
      lightHeight: [settings.lightHeight, -20, 90, 1],
      sun: [settings.sun, 0, 3, 0.01],
      ambient: [settings.ambient, 0, 1, 0.01],
      shadow: [settings.shadow, 0, 1, 0.01],
      sky: [settings.sky, 0, 1, 0.01],
    },
    camera: {
      distance: [settings.distance, minDistance, maxDistance, 0.01],
      spin: [settings.spin, -1, 1, 0.01],
    },
  })

  let { distance } = settings
  dial.subscribe(({ exaggeration, color, background, light, camera }) => {
    Object.assign(settings, { exaggeration, color, background }, light, { spin: camera.spin })
    // The wheel moves the camera too, so only a change of the slider counts
    if (camera.distance !== distance) settings.distance = distance = camera.distance
  })
}
