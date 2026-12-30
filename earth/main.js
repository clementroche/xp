const MAX_COUNT = 2 ** 17

const MODES = {
  // Ink on paper: a grain takes its color away from what is already there
  subtractive: {
    background: { r: 0.953, g: 0.949, b: 0.933, a: 1 },
    blend: { srcFactor: 'dst', dstFactor: 'zero' },
    trailBlend: { operation: 'min', srcFactor: 'one', dstFactor: 'one' },
  },
  // Light in the dark: a grain adds its color
  additive: {
    background: { r: 0.031, g: 0.031, b: 0.035, a: 1 }, // same as in index.html
    blend: { srcFactor: 'one', dstFactor: 'one' },
    trailBlend: { operation: 'max', srcFactor: 'one', dstFactor: 'one' },
  },
}
const SHAPES = ['disc', 'square', 'cross', 'hexagon', 'triangle', 'mixed'] // same order as in draw.wgsl
// Fewer, bigger and more even grains, for shapes that can be told apart. ?shape=cross in the address starts with them
const BIG = { count: 16384, size: 0.0065, jitter: 0.3 }
const FILL = 0.76 // how much of the smallest side of the screen the sphere takes
const START = { longitude: 15, latitude: 18 } // what faces the eye at first, in degrees
const MAX_TILT = 1.4 // in radians, short of the poles
const DRAG = 6 // how far the pointer goes before it is a drag and not a click, in pixels
const MAX_THROW = 2.5 // radians per second, faster would smear the map
const STEP = 1 / 90 // longest step of the simulation, in seconds
const BLAST = 7
const FILM_RATE = 24 // how many times per second the film grain changes
const MAX_HISTORY = 64 // as many as fit in a buffer that any graphics card takes
// Places per second in a trail. A bit more than 60, so that a screen at 60 Hz remembers every frame
const HISTORY_RATE = 75
const MAX_POINTS = MAX_HISTORY + 1 // of a trail, same as in trail.wgsl

// The debug panel changes these
const settings = {
  additive: true,
  jitter: 1, // how far a grain may be from its even place, 1 is the space between two grains
  count: MAX_COUNT,
  shape: 'disc',
  wander: 0.01, // how far a grain strays from its place over time, when the radius of the sphere is 1
  wanderSpeed: 3, // in radians per second
  size: 0.002, // radius of a grain, when the radius of the sphere is 1
  sizeRandom: 0.38, // from 0 to 1, how much the size changes from a grain to another
  sizeNoise: 0, // the same, in patches that flow over the surface
  noiseScale: 0.1, // higher for smaller patches
  light: 0, // from 0 to 1, how much the light and the edge hide grains
  ripple: 0, // how far the surface moves, when the radius of the sphere is 1
  dust: 0.5, // how far a few loose grains hover, 1 is about a tenth of the radius
  push: 0.15, // how hard the pointer brushes grains off. A click has its own force
  filmGrain: 0.25, // from 0 to 1
  back: 0.12, // from 0 to 1, how much of the far side shows through the globe
  distance: 3.2, // from the eye to the center of the sphere
  spin: 0.12, // radians per second
  trail: 0.2, // how long the trail of a grain lasts, in seconds. 0 for no trail
}

const shape = new URLSearchParams(location.search).get('shape')
if (SHAPES.includes(shape)) Object.assign(settings, BIG, { shape })

const getFocal = () => FILL * Math.sqrt(settings.distance ** 2 - 1)

const isLocal = /(^|\.)localhost$|\.local$|^127\./.test(location.hostname)
const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const canvas = document.querySelector('canvas')
const toRadians = (degrees) => (degrees * Math.PI) / 180
const view = { yaw: -toRadians(START.longitude), tilt: toRadians(START.latitude), speed: 0 }
const pointer = { x: 0, y: 0, previous: null, active: false, touching: 0, wind: [0, 0], blast: false, drag: null }

// Drawn once, so that a grain keeps its place, its ink and its threshold when the settings change
const randoms = Float32Array.from({ length: MAX_COUNT }, () => Math.random())

// White is land and black is water, from 180° west to 180° east and from the north pole to the south pole
async function loadLand() {
  const response = await fetch(new URL('./land.png', import.meta.url))
  if (!response.ok) throw new Error('Could not load land.png')
  const image = await createImageBitmap(await response.blob())
  const { width, height } = image
  const context = new OffscreenCanvas(width, height).getContext('2d')
  context.drawImage(image, 0, 0)
  const { data } = context.getImageData(0, 0, width, height)

  // Rows get shorter towards the poles
  let area = 0
  let total = 0
  for (let y = 0; y < height; y++) {
    const weight = Math.sin(((y + 0.5) / height) * Math.PI)
    for (let x = 0; x < width; x++) if (data[(y * width + x) * 4] > 127) area += weight
    total += weight * width
  }
  const share = area / total

  return {
    share, // of the globe
    shakes: Float32Array.from({ length: Math.ceil(MAX_COUNT / share) * 3 }, () => Math.random() * 2 - 1),
    // y goes to the north pole, and z to where the equator meets the meridian of Greenwich
    has(x, y, z) {
      const column = Math.floor((Math.atan2(x, z) / (2 * Math.PI) + 0.5) * width) % width
      const row = Math.min(Math.floor((Math.acos(y) / Math.PI) * height), height - 1)
      return data[(row * width + column) * 4] > 127
    },
  }
}

// A Fibonacci sphere: evenly spread, then shaken so that no spiral shows. It has as many places as it
// takes for about `count` of them to land on land, and the others are left out
function createHomes({ share, shakes, has }, { count, jitter }) {
  const total = Math.ceil(count / share)
  const lands = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  const shake = jitter * Math.sqrt((4 * Math.PI) / total)
  for (let i = 0; i < total; i++) {
    const height = 1 - (2 * i + 1) / total
    const radius = Math.sqrt(1 - height * height)
    const angle = i * golden
    const x = Math.cos(angle) * radius + shakes[i * 3] * shake
    const y = height + shakes[i * 3 + 1] * shake
    const z = Math.sin(angle) * radius + shakes[i * 3 + 2] * shake
    const length = Math.hypot(x, y, z)
    if (has(x / length, y / length, z / length)) lands.push([x / length, y / length, z / length])
  }

  // There are a few too many or too few: skip or repeat some, all over the globe
  const homes = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    homes.set([...lands[Math.floor((i * lands.length) / count)], randoms[i]], i * 4)
  }
  return homes
}

// Grains start as a cloud and gather
function createGrains(land) {
  const homes = createHomes(land, { count: MAX_COUNT, jitter: settings.jitter })
  const grains = new Float32Array(MAX_COUNT * 8)
  for (let i = 0; i < MAX_COUNT; i++) {
    const height = still ? 1 : 1.2 + 2 * Math.random() ** 2
    for (let axis = 0; axis < 3; axis++) {
      grains[i * 8 + axis] = homes[i * 4 + axis] * height + (still ? 0 : (Math.random() - 0.5) * 0.6)
    }
  }
  return grains
}

function onPointerMove(event) {
  // In units of the world, on the plane that goes through the center of the sphere
  const unit = (Math.min(window.innerWidth, window.innerHeight) / 2) * (getFocal() / settings.distance)
  pointer.x = (event.clientX - window.innerWidth / 2) / unit
  pointer.y = (window.innerHeight / 2 - event.clientY) / unit
  // A finger that lands comes from nowhere, it has no speed yet
  if (!pointer.active) pointer.previous = null
  pointer.active = true

  const { drag } = pointer
  if (!drag) return
  const [x, y] = [event.clientX - drag.x, event.clientY - drag.y]
  if (!drag.moved && Math.hypot(x, y) < DRAG) return
  drag.moved = true
  drag.x = event.clientX
  drag.y = event.clientY
  // The land in the middle of the globe follows the pointer
  const turn = (settings.distance - 1) / (unit * settings.distance)
  view.yaw += x * turn
  view.tilt = Math.min(Math.max(view.tilt + y * turn, -MAX_TILT), MAX_TILT)
  const elapsed = Math.max((event.timeStamp - drag.time) / 1000, 1e-3)
  drag.speed += ((x * turn) / elapsed - drag.speed) * 0.4
  drag.time = event.timeStamp
}

function onPointerDown(event) {
  onPointerMove(event)
  canvas.setPointerCapture(event.pointerId)
  pointer.drag = { x: event.clientX, y: event.clientY, time: event.timeStamp, speed: 0, moved: false }
  view.speed = 0
}

function onPointerUp(event) {
  const { drag } = pointer
  pointer.drag = null
  if (!drag) return
  if (!drag.moved) pointer.blast = true
  // It keeps the speed of the throw, unless the pointer stopped first
  else if (event.timeStamp - drag.time < 80) view.speed = Math.min(Math.max(drag.speed, -MAX_THROW), MAX_THROW)
}

function onPointerCancel() {
  pointer.drag = null
  onPointerLeave()
}

function onPointerLeave() {
  pointer.active = false
}

function updatePointer(delta) {
  const { x, y, previous } = pointer
  const speed = previous && delta ? [(x - previous[0]) / delta, (y - previous[1]) / delta] : [0, 0]
  const t = 1 - Math.exp(-18 * delta)
  pointer.wind = pointer.wind.map((v, axis) => v + (speed[axis] - v) * t)
  // A pointer that turns the globe doesn't brush it
  pointer.touching += ((pointer.active && !pointer.drag ? 1 : 0) - pointer.touching) * (1 - Math.exp(-8 * delta))
  pointer.previous = [x, y]
}

// Columns of the matrix that turns the sphere
function getRotation({ yaw, tilt }) {
  const [sinYaw, cosYaw] = [Math.sin(yaw), Math.cos(yaw)]
  const [sinTilt, cosTilt] = [Math.sin(tilt), Math.cos(tilt)]
  return [
    [cosYaw, sinTilt * sinYaw, -cosTilt * sinYaw],
    [0, cosTilt, sinTilt],
    [sinYaw, -sinTilt * cosYaw, cosTilt * cosYaw],
  ]
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const normalize = (v) => v.map((value) => value / Math.hypot(...v))

// Where the pointer lands on the sphere, or the closest place when it misses
function getHit(ray) {
  const { distance } = settings
  const along = distance * -ray[2]
  const inside = 1 - (distance ** 2 - along ** 2)
  const reach = along - Math.sqrt(Math.max(inside, 0))
  return normalize([ray[0] * reach, ray[1] * reach, distance + ray[2] * reach])
}

const loadText = async (name) => {
  const response = await fetch(new URL(name, import.meta.url))
  if (!response.ok) throw new Error(`Could not load ${name}`)
  return response.text()
}

async function init() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()

  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  const [land, grainsCode, moveCode, drawCode, trailCode, filmCode] = await Promise.all([
    loadLand(),
    ...['./grains.wgsl', './move.wgsl', './draw.wgsl', './trail.wgsl', './film.wgsl'].map(loadText),
  ])
  const moveModule = device.createShaderModule({ label: 'move', code: grainsCode + moveCode })
  const drawModule = device.createShaderModule({ label: 'draw', code: grainsCode + drawCode + trailCode })
  const filmModule = device.createShaderModule({ label: 'film', code: filmCode })

  // In both modes, the order of the grains doesn't matter
  const modes = Object.values(MODES)
  const [movePipeline, rememberPipeline, filmPipeline, ...drawPipelines] = await Promise.all([
    device.createComputePipelineAsync({ layout: 'auto', compute: { module: moveModule } }),
    device.createComputePipelineAsync({ layout: 'auto', compute: { module: drawModule, entryPoint: 'remember' } }),
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: filmModule },
      fragment: { module: filmModule, targets: [{ format }] },
    }),
    ...modes.map(({ trailBlend }) =>
      device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module: drawModule, entryPoint: 'trailVertex' },
        fragment: {
          module: drawModule,
          entryPoint: 'trailFragment',
          targets: [{ format, blend: { color: trailBlend, alpha: trailBlend } }],
        },
        primitive: { topology: 'triangle-strip' },
      }),
    ),
    ...modes.map(({ blend }) =>
      device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module: drawModule, entryPoint: 'vertex' },
        fragment: {
          module: drawModule,
          entryPoint: 'fragment',
          targets: [{ format, blend: { color: blend, alpha: blend } }],
        },
        primitive: { topology: 'triangle-strip' },
      }),
    ),
  ])

  const { UNIFORM, STORAGE, COPY_SRC, COPY_DST } = GPUBufferUsage
  const buffers = [
    device.createBuffer({ size: 176, usage: UNIFORM | COPY_DST }),
    device.createBuffer({ size: MAX_COUNT * 16, usage: STORAGE | COPY_DST }),
    device.createBuffer({ size: MAX_COUNT * 32, usage: STORAGE | COPY_DST }),
    device.createBuffer({ size: (MAX_POINTS + 1) * 16, usage: UNIFORM | COPY_DST }),
  ]
  device.queue.writeBuffer(buffers[2], 0, createGrains(land))
  const [scene, homes, grains, trail] = buffers.map((buffer) => ({ buffer }))
  const createGroup = (pipeline, resources) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: Object.entries(resources).map(([binding, resource]) => ({ binding: Number(binding), resource })),
    })
  const moveGroup = createGroup(movePipeline, [scene, homes, grains])
  const trailPipelines = drawPipelines.splice(0, modes.length)
  const drawGroups = drawPipelines.map((pipeline) => createGroup(pipeline, [scene, homes, grains]))

  // The places that the grains remember. The buffer grows with the trails and keeps what is in it, so
  // that they don't blink when their length changes
  let memories = [] // the slot of each place and when the grains were there, the latest first
  let history // how many places the trails need
  let slots = 0 // how many the buffer has
  let places
  let rememberGroup
  let trailGroups
  function updateHistory() {
    history = Math.min(Math.max(Math.ceil(settings.trail * HISTORY_RATE) + 1, 2), MAX_HISTORY)
    memories = memories.slice(0, history)
    if (history <= slots) return
    const previous = places
    places = device.createBuffer({ size: MAX_COUNT * history * 16, usage: STORAGE | COPY_SRC | COPY_DST })
    if (previous) {
      const encoder = device.createCommandEncoder()
      encoder.copyBufferToBuffer(previous, 0, places, 0, previous.size)
      device.queue.submit([encoder.finish()])
      previous.destroy()
    }
    slots = history
    // Written at 4 and read at 5
    rememberGroup = createGroup(rememberPipeline, { 0: scene, 2: grains, 3: trail, 4: { buffer: places } })
    trailGroups = trailPipelines.map((pipeline) =>
      createGroup(pipeline, { 0: scene, 1: homes, 2: grains, 3: trail, 5: { buffer: places } }),
    )
  }

  // What the film grain goes over, as big as the canvas
  const filmBuffer = device.createBuffer({ size: 16, usage: UNIFORM | COPY_DST })
  let image
  let filmGroup
  function createImage() {
    image?.destroy()
    image = device.createTexture({
      size: [canvas.width, canvas.height],
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
    filmGroup = createGroup(filmPipeline, [{ buffer: filmBuffer }, image.createView()])
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio, 2)
    const limit = device.limits.maxTextureDimension2D
    const width = Math.max(1, Math.min(Math.round(canvas.clientWidth * ratio), limit))
    const height = Math.max(1, Math.min(Math.round(canvas.clientHeight * ratio), limit))
    if (image && canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height
    createImage()
  }

  // Grains then travel to their new homes by themselves
  let placed
  function placeHomes() {
    const { count, jitter } = settings
    if (placed?.count === count && placed.jitter === jitter) return
    // New grains have been nowhere yet
    if (placed?.count !== count) memories = []
    placed = { count, jitter }
    device.queue.writeBuffer(buffers[1], 0, createHomes(land, settings))
  }

  // The points of the trails, see trail.wgsl
  function getPoints() {
    const points = [[-1, -1, 0, 1]]
    let newer = { slot: -1, time }
    for (const memory of memories) {
      const age = time - memory.time
      // The last point slides between two places, so that the end of a trail doesn't jump
      const part = age > settings.trail ? (settings.trail - time + newer.time) / (newer.time - memory.time) : 1
      points.push([newer.slot, memory.slot, part, Math.max(1 - age / settings.trail, 0) ** 2])
      if (part < 1) break
      newer = memory
    }
    while (points.length < MAX_POINTS) points.push(points.at(-1))
    return points
  }

  let time = 0
  let wanderTime = 0
  let last

  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now
    time += delta
    // A throw slows down until only the spin is left
    view.speed *= Math.exp(-1.6 * delta)
    if (!pointer.drag) view.yaw += delta * (settings.spin + view.speed)
    wanderTime += delta * settings.wanderSpeed

    resize()
    placeHomes()
    updateHistory()
    updatePointer(delta)

    const steps = Math.ceil(delta / STEP)
    const rotation = getRotation(view)
    // The rotation keeps lengths, so its transpose brings the world back to the sphere's own space
    const toSphere = (v) => rotation.map((column) => dot(column, v))
    const ray = normalize([pointer.x, pointer.y, -settings.distance])
    const blast = steps && pointer.blast ? BLAST / steps : 0
    if (blast) pointer.blast = false

    const { count, size, distance, additive } = settings
    const mode = additive ? 1 : 0
    const focal = getFocal()
    const side = Math.min(canvas.width, canvas.height)
    // prettier-ignore
    device.queue.writeBuffer(buffers[0], 0, new Float32Array([
      ...rotation.flatMap((column) => [...column, 0]),
      ...toSphere([0, 0, distance]), time,
      ...toSphere(ray), steps ? delta / steps : 0,
      ...toSphere([...pointer.wind, 0]), pointer.touching * settings.push,
      ...toSphere(getHit(ray)), blast,
      (focal * side) / canvas.width, (focal * side) / canvas.height, distance, 2 / (focal * side),
      size, mode, settings.light, settings.sizeRandom,
      settings.sizeNoise, settings.noiseScale, settings.ripple, settings.dust,
      settings.wander, wanderTime, settings.back, SHAPES.indexOf(settings.shape),
    ]))

    const { background } = modes[mode]
    const points = getPoints()
    // Spaced so that all the places together are just enough for a trail
    const remembers = !memories.length || time - memories[0].time >= settings.trail / (history - 1)
    // The first slot that no trail needs anymore
    const used = new Set(memories.slice(0, history - 1).map((memory) => memory.slot))
    let slot = 0
    while (used.has(slot)) slot++
    if (remembers) memories = [{ slot, time }, ...memories].slice(0, history)
    const { r, g, b } = background
    device.queue.writeBuffer(buffers[3], 0, new Float32Array([...points.flat(), r, g, b, slot]))

    // About as big as a pixel of the page, on every screen
    const speck = Math.max(1, Math.round(canvas.width / canvas.clientWidth))
    const film = still ? 0 : Math.floor(time * FILM_RATE)
    device.queue.writeBuffer(filmBuffer, 0, new Float32Array([settings.filmGrain, speck, film, 0]))

    const encoder = device.createCommandEncoder()
    const compute = encoder.beginComputePass()
    compute.setPipeline(movePipeline)
    compute.setBindGroup(0, moveGroup)
    for (let i = 0; i < steps; i++) compute.dispatchWorkgroups(Math.ceil(count / 64))
    compute.end()

    const render = encoder.beginRenderPass({
      colorAttachments: [{ view: image.createView(), clearValue: background, loadOp: 'clear', storeOp: 'store' }],
    })
    render.setPipeline(drawPipelines[mode])
    render.setBindGroup(0, drawGroups[mode])
    render.draw(4, count)
    if (settings.trail) {
      render.setPipeline(trailPipelines[mode])
      render.setBindGroup(0, trailGroups[mode])
      render.draw((history + 1) * 2, count)
    }
    render.end()

    const target = context.getCurrentTexture().createView()
    const develop = encoder.beginRenderPass({ colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store' }] })
    develop.setPipeline(filmPipeline)
    develop.setBindGroup(0, filmGroup)
    develop.draw(3)
    develop.end()

    if (remembers) {
      // After the trails, that still need the oldest place
      const remember = encoder.beginComputePass()
      remember.setPipeline(rememberPipeline)
      remember.setBindGroup(0, rememberGroup)
      remember.dispatchWorkgroups(Math.ceil(count / 64))
      remember.end()
    }

    device.queue.submit([encoder.finish()])
    requestAnimationFrame(frame)
  }

  // Only on the canvas, the debug panel has its own use of the pointer
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('pointerup', (event) => {
    onPointerUp(event)
    if (event.pointerType !== 'mouse') onPointerLeave()
  })
  window.addEventListener('pointercancel', onPointerCancel)
  canvas.addEventListener('pointerleave', onPointerLeave)

  requestAnimationFrame(frame)

  if (isLocal) {
    import('./debug.js')
      .then(({ createDebugger }) => createDebugger(settings, { maxCount: MAX_COUNT, shapes: SHAPES }))
      .catch(console.error)
  }
}

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
