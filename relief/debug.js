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

export async function createDebugger(settings, { looks, minDistance, maxDistance }) {
  await Promise.all([
    load('link', { rel: 'stylesheet', href: getUrl('styles.css') }),
    load('script', { src: getUrl('browser.global.js') }),
  ])
  const { createDialKit, createDialRoot } = window.DialKit

  createDialRoot({ defaultOpen: location.hash === '#debug' })
  const dial = createDialKit('relief', {
    fps: { type: 'monitor', read: createCounter(), min: 0, decimals: 0, interval: 500 },
    exaggeration: [settings.exaggeration, 1, 100, 1],
    look: { type: 'select', options: looks, default: settings.look },
    flat: settings.flat,
    map: {
      interval: [settings.interval, 100, 4000, 100],
      smoothing: [settings.smoothing, 0, 5, 0.1],
      shading: [settings.shading, 0, 1, 0.01],
      contourWidth: [settings.contourWidth, 0, 6, 0.1],
      indexWidth: [settings.indexWidth, 0, 6, 0.1],
      coastWidth: [settings.coastWidth, 0, 6, 0.1],
      gridWidth: [settings.gridWidth, 0, 6, 0.1],
      plateWidth: [settings.plateWidth, 0, 6, 0.1],
      paper: settings.paper,
      contour: settings.contour,
      index: settings.index,
      coast: settings.coast,
      grid: settings.grid,
      plate: settings.plate,
    },
    clay: {
      color: settings.color,
      background: settings.background,
    },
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

  // The wheel moves the camera and a click unrolls the globe too, so only a change of the panel counts
  let { distance, flat } = settings
  dial.subscribe(({ exaggeration, look, map, clay, light, camera, ...values }) => {
    Object.assign(settings, { exaggeration, look }, map, clay, light, { spin: camera.spin })
    if (camera.distance !== distance) settings.distance = distance = camera.distance
    if (values.flat !== flat) settings.flat = flat = values.flat
  })
}
