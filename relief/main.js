const SIZE = [4096, 2048] // of the map of heights
const UNIT = 8 // of the heights in the file, in meters
const GRID = [1536, 768] // cells around the globe and from pole to pole, same as in relief.wgsl
const FILL = 0.76 // how much of the smallest side of the screen the globe takes
const HOME = 3.6 // distance where it does
const START = { longitude: 82, latitude: 14 } // what faces the eye at first, in degrees
const MAX_TILT = 1.4 // in radians, short of the poles
const DRAG = 6 // how far the pointer goes before it is a drag and not a click, in pixels
const MAX_THROW = 2.5 // radians per second
const MIN_DISTANCE = 1.5
const MAX_DISTANCE = 6
const MAX_LATITUDE = 84.9 // of the flat map, in degrees. Heights are not measured further
const UNROLL = 1.6 // how long the globe takes to become a map, in seconds
const PLATE_STEP = 0.005 // longest piece of the border of a plate, in radians
const LOOKS = ['map', 'clay']

// The debug panel changes these
const settings = {
  look: 'map',
  flat: false, // the globe or a flat map, a click switches
  exaggeration: 40, // 1 is the real scale, where the Earth looks like a smooth ball
  spin: 0.08, // radians per second
  distance: HOME, // from the eye to the center of the globe, in radiuses. The wheel changes it too
  // The map
  paper: '#b8f3bb', // same as in index.html
  contour: '#8a5a1c',
  index: '#5c2c0e',
  coast: '#10160f',
  grid: '#6fb765',
  plate: '#c8102e',
  contourWidth: 1.1, // in pixels
  indexWidth: 2.4,
  coastWidth: 2.2,
  gridWidth: 1,
  plateWidth: 2, // 0 for no plates
  interval: 1000, // between two contours, in meters. Halved each time the view gets twice as close
  smoothing: 2.4, // of the contours, each step is twice as smooth
  shading: 0, // from 0 to 1, how much of the light of the clay shows on the map
  // The clay
  color: '#e9e2d4',
  background: '#c8452b',
  sun: 1.05,
  ambient: 0.3,
  shadow: 1, // from 0 to 1
  sky: 1, // from 0 to 1, how much hollows darken
  lightAngle: 145, // around the globe as it is seen, in degrees. 0 is the right and 90 the top
  lightHeight: 28, // towards the eye, in degrees. Lower for longer shadows
}

// ?view=flat and ?look=clay in the address start with them
const search = new URLSearchParams(location.search)
settings.flat = search.get('view') === 'flat'
if (LOOKS.includes(search.get('look'))) settings.look = search.get('look')

const FOCAL = FILL * Math.sqrt(HOME ** 2 - 1)

const isLocal = /(^|\.)localhost$|\.local$|^127\./.test(location.hostname)
const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const canvas = document.querySelector('canvas')
const toRadians = (degrees) => (degrees * Math.PI) / 180
const clamp = (value, min, max) => Math.min(Math.max(value, min), max)
// It starts at the real scale, then the relief grows
const view = {
  yaw: -toRadians(START.longitude),
  tilt: toRadians(START.latitude),
  speed: 0,
  distance: settings.distance,
  exaggeration: still ? settings.exaggeration : 1,
  flatness: settings.flat ? 1 : 0,
}
let drag = null

function onPointerDown(event) {
  if (drag) return
  canvas.setPointerCapture(event.pointerId)
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, speed: 0, moved: false }
  view.speed = 0
}

function onPointerMove(event) {
  if (drag?.id !== event.pointerId) return
  if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG) return
  drag.moved = true
  // The ground in the middle of the globe follows the pointer
  const unit = (Math.min(window.innerWidth, window.innerHeight) / 2) * FOCAL
  const turn = (view.distance - 1) / unit
  const x = (event.clientX - drag.x) * turn
  view.yaw += x
  // The flat map is bigger away from the equator
  const scale = settings.flat ? Math.cos(view.tilt) : 1
  view.tilt = clamp(view.tilt + (event.clientY - drag.y) * turn * scale, -MAX_TILT, MAX_TILT)
  const elapsed = Math.max((event.timeStamp - drag.time) / 1000, 1e-3)
  drag.speed += (x / elapsed - drag.speed) * 0.4
  Object.assign(drag, { x: event.clientX, y: event.clientY, time: event.timeStamp })
}

function onPointerUp(event) {
  if (drag?.id !== event.pointerId) return
  if (event.type === 'pointerup' && !drag.moved) settings.flat = !settings.flat
  // It keeps the speed of the throw, unless the pointer stopped first
  else if (event.type === 'pointerup' && event.timeStamp - drag.time < 80) {
    view.speed = clamp(drag.speed, -MAX_THROW, MAX_THROW)
  }
  drag = null
}

function onWheel(event) {
  event.preventDefault()
  const lines = event.deltaMode === 1 ? 16 : 1
  // From the ground, so that it slows down close to it
  const height = (settings.distance - 1) * Math.exp(event.deltaY * lines * (event.ctrlKey ? 0.01 : 0.001))
  settings.distance = clamp(height + 1, MIN_DISTANCE, MAX_DISTANCE)
}

const toMercator = (latitude) => Math.asinh(Math.tan(latitude))

// Keeps the edges of the flat map out of the screen
function fitMap() {
  const [width, height] = [canvas.width, canvas.height].map((side) => side / Math.min(canvas.width, canvas.height))
  const top = toMercator(toRadians(MAX_LATITUDE))
  const reach = Math.min((Math.PI * 0.99) / width, (top * 0.99) / height) * FOCAL
  settings.distance = Math.min(settings.distance, reach + 1)
  const limit = Math.max(top - (height * (view.distance - 1)) / FOCAL, 0)
  view.tilt = Math.atan(Math.sinh(clamp(toMercator(view.tilt), -limit, limit)))
}

// Columns of the matrix that turns the globe
function getRotation({ yaw, tilt }) {
  const [sinYaw, cosYaw] = [Math.sin(yaw), Math.cos(yaw)]
  const [sinTilt, cosTilt] = [Math.sin(tilt), Math.cos(tilt)]
  return [
    [cosYaw, sinTilt * sinYaw, -cosTilt * sinYaw],
    [0, cosTilt, sinTilt],
    [sinYaw, -sinTilt * cosYaw, cosTilt * cosYaw],
  ]
}

function getLight() {
  const [angle, height] = [toRadians(settings.lightAngle), toRadians(settings.lightHeight)]
  return [Math.cos(angle) * Math.cos(height), Math.sin(angle) * Math.cos(height), Math.sin(height)]
}

// Light adds up in linear space
const toColor = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const toLinear = (hex) => toColor(hex).map((value) => value ** 2.2)

async function load(name) {
  const response = await fetch(new URL(name, import.meta.url))
  if (!response.ok) throw new Error(`Could not load ${name}`)
  return response
}

// Heights of the rock from 180° west to 180° east and from the north pole to the south pole. The file
// has the difference of each one with the one on its left, all the low bytes and then all the high ones,
// deflated
async function loadHeights() {
  const { body } = await load('./heights.bin')
  const bytes = new Uint8Array(await new Response(body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer())
  const [width, height] = SIZE
  const count = width * height
  const heights = new Int16Array(count)
  for (let y = 0; y < height; y++) {
    let value = 0
    for (let i = y * width; i < (y + 1) * width; i++) {
      value += ((bytes[i] | (bytes[i + count] << 8)) << 16) >> 16
      heights[i] = value * UNIT
    }
  }
  return heights
}

// Every whole number of meters as a half float, the only format of one number that all graphics cards
// can blend
function createHalves() {
  const halves = new Uint16Array(65536)
  for (let i = 0; i < 65536; i++) {
    const value = (i << 16) >> 16
    const size = Math.abs(value)
    if (!size) continue
    const exponent = 31 - Math.clz32(size)
    // Added rather than combined, as rounding may carry over to the exponent
    const bits = ((exponent + 15) << 10) + Math.round((size / 2 ** exponent - 1) * 1024)
    halves[i] = bits | (value < 0 ? 0x8000 : 0)
  }
  return halves
}

function createHeightTexture(device, heights) {
  let [width, height] = SIZE
  const levels = Math.log2(height) + 1
  const texture = device.createTexture({
    size: SIZE,
    format: 'r16float',
    mipLevelCount: levels,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  })
  const halves = createHalves()
  for (let mipLevel = 0; mipLevel < levels; mipLevel++) {
    const data = Uint16Array.from(heights, (value) => halves[value & 0xffff])
    device.queue.writeTexture({ texture, mipLevel }, data, { bytesPerRow: width * 2 }, [width, height])
    const half = new Int16Array((width * height) / 4)
    for (let y = 0; y < height >> 1; y++) {
      for (let x = 0; x < width >> 1; x++) {
        const i = (y * width + x) * 2
        half[(y * width) / 2 + x] = (heights[i] + heights[i + 1] + heights[i + width] + heights[i + width + 1]) / 4
      }
    }
    heights = half
    width >>= 1
    height >>= 1
  }
  return texture
}

function createIndices() {
  const [columns, rows] = GRID
  const indices = new Uint32Array(columns * rows * 6)
  const side = columns + 1
  for (let y = 0, i = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++, i += 6) {
      const corner = y * side + x
      indices.set([corner, corner + 1, corner + side, corner + side, corner + 1, corner + side + 1], i)
    }
  }
  return indices
}

// Each border is a list of longitudes and latitudes in degrees. They are cut into pieces short enough to
// follow the ground, with how far along the border each end is
function createPlates(borders) {
  const pieces = []
  for (const border of borders) {
    let along = 0
    for (let i = 0; i + 3 < border.length; i += 2) {
      const [x0, y0, x1, y1] = border.slice(i, i + 4).map(toRadians)
      const turn = x1 - x0 - Math.round((x1 - x0) / (2 * Math.PI)) * 2 * Math.PI
      const length = Math.hypot(turn * Math.cos((y0 + y1) / 2), y1 - y0)
      const count = Math.max(1, Math.ceil(length / PLATE_STEP))
      const at = (t) => [x0 + turn * t, y0 + (y1 - y0) * t, along + length * t]
      for (let j = 0; j < count; j++) pieces.push(...at(j / count), ...at((j + 1) / count))
      along += length
    }
  }
  return new Float32Array(pieces)
}

async function init() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()

  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  const [heights, borders, code] = await Promise.all([
    loadHeights(),
    load('./plates.json').then((file) => file.json()),
    load('./relief.wgsl').then((file) => file.text()),
  ])
  const module = device.createShaderModule({ code })
  const { VERTEX, FRAGMENT } = GPUShaderStage
  const groupLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} },
      { binding: 1, visibility: VERTEX | FRAGMENT, texture: {} },
      { binding: 2, visibility: VERTEX | FRAGMENT, sampler: {} },
    ],
  })
  const layout = device.createPipelineLayout({ bindGroupLayouts: [groupLayout] })
  const shared = {
    layout,
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    multisample: { count: 4 },
  }
  const over = { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }
  const [groundPipeline, platePipeline] = await Promise.all([
    device.createRenderPipelineAsync({
      ...shared,
      vertex: { module, entryPoint: 'vertex' },
      fragment: { module, entryPoint: 'fragment', targets: [{ format }] },
    }),
    device.createRenderPipelineAsync({
      ...shared,
      vertex: {
        module,
        entryPoint: 'plateVertex',
        buffers: [
          {
            arrayStride: 24,
            stepMode: 'instance',
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x3' },
            ],
          },
        ],
      },
      fragment: { module, entryPoint: 'plateFragment', targets: [{ format, blend: { color: over, alpha: over } }] },
      primitive: { topology: 'triangle-strip' },
      depthStencil: { ...shared.depthStencil, depthWriteEnabled: false },
    }),
  ])

  const indices = createIndices()
  const indexBuffer = device.createBuffer({ size: indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST })
  device.queue.writeBuffer(indexBuffer, 0, indices)
  const plates = createPlates(borders)
  const plateBuffer = device.createBuffer({ size: plates.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST })
  device.queue.writeBuffer(plateBuffer, 0, plates)
  const uniforms = device.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const group = device.createBindGroup({
    layout: groupLayout,
    entries: [
      { binding: 0, resource: { buffer: uniforms } },
      { binding: 1, resource: createHeightTexture(device, heights).createView() },
      {
        binding: 2,
        resource: device.createSampler({
          addressModeU: 'repeat',
          magFilter: 'linear',
          minFilter: 'linear',
          mipmapFilter: 'linear',
        }),
      },
    ],
  })

  let targets = []
  function resize() {
    const ratio = Math.min(window.devicePixelRatio, 2)
    const limit = device.limits.maxTextureDimension2D
    const width = clamp(Math.round(canvas.clientWidth * ratio), 1, limit)
    const height = clamp(Math.round(canvas.clientHeight * ratio), 1, limit)
    if (targets.length && canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height
    for (const target of targets) target.destroy()
    targets = [format, 'depth24plus'].map((format) =>
      device.createTexture({ size: [width, height], format, sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT }),
    )
  }

  let last
  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now
    // A throw slows down until only the spin is left
    view.speed *= Math.exp(-1.6 * delta)
    if (!drag) view.yaw += delta * ((still || settings.flat ? 0 : settings.spin) + view.speed)
    view.distance += (settings.distance - view.distance) * (1 - Math.exp(-10 * delta))
    view.exaggeration += (settings.exaggeration - view.exaggeration) * (1 - Math.exp(-2.5 * delta))
    resize()

    // In a straight line, then eased below
    const way = (settings.flat ? 1 : -1) * (still ? 1 : delta / UNROLL)
    view.flatness = clamp(view.flatness + way, 0, 1)
    if (settings.flat) fitMap()

    const isMap = settings.look === 'map'
    const focal = FOCAL * Math.min(canvas.width, canvas.height)
    // Contours are twice as close each time the view is
    const zoom = Math.max(Math.log2((HOME - 1) / (view.distance - 1)), 0)
    const background = isMap ? settings.paper : settings.background
    const inks = ['contour', 'index', 'coast', 'grid', 'plate']
    // prettier-ignore
    device.queue.writeBuffer(uniforms, 0, new Float32Array([
      ...getRotation(view).flatMap((column) => [...column, 0]),
      ...getLight(), view.exaggeration,
      ...(isMap ? toColor(settings.paper) : toLinear(settings.color)), view.distance,
      ...toLinear(background), (2 * (view.distance - 1)) / focal,
      focal / canvas.width, focal / canvas.height, -view.yaw % (2 * Math.PI), toMercator(view.tilt),
      view.flatness ** 2 * (3 - 2 * view.flatness), isMap ? 1 : 0, canvas.width / canvas.clientWidth, settings.interval / 2 ** Math.floor(zoom),
      zoom % 1, settings.smoothing, settings.shading, settings.shadow,
      settings.sky, settings.sun, settings.ambient, 0,
      canvas.width, canvas.height, 0, 0,
      ...inks.flatMap((ink) => [...toColor(settings[ink]), settings[`${ink}Width`]]),
    ]))

    const [r, g, b] = toColor(background)
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: targets[0].createView(),
          resolveTarget: context.getCurrentTexture().createView(),
          clearValue: { r, g, b, a: 1 },
          loadOp: 'clear',
          storeOp: 'discard',
        },
      ],
      depthStencilAttachment: {
        view: targets[1].createView(),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
      },
    })
    pass.setBindGroup(0, group)
    pass.setPipeline(groundPipeline)
    pass.setIndexBuffer(indexBuffer, 'uint32')
    pass.drawIndexed(indices.length)
    if (isMap && settings.plateWidth) {
      pass.setPipeline(platePipeline)
      pass.setVertexBuffer(0, plateBuffer)
      pass.draw(4, plates.length / 6)
    }
    pass.end()
    device.queue.submit([encoder.finish()])
    requestAnimationFrame(frame)
  }

  // Only on the canvas, the debug panel has its own use of the pointer
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
  canvas.addEventListener('wheel', onWheel, { passive: false })

  requestAnimationFrame(frame)

  if (isLocal) {
    import('./debug.js')
      .then(({ createDebugger }) => createDebugger(settings, { looks: LOOKS, minDistance: MIN_DISTANCE, maxDistance: MAX_DISTANCE }))
      .catch(console.error)
  }
}

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
