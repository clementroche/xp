const SIZE = [4096, 2048] // of the map of heights
const UNIT = 8 // of the heights in the file, in meters
const SEGMENTS = 384 // on a side of a face of the cube that becomes the globe
const FILL = 0.76 // how much of the smallest side of the screen the globe takes
const HOME = 3.6 // distance where it does
const START = { longitude: 82, latitude: 14 } // what faces the eye at first, in degrees
const MAX_TILT = 1.4 // in radians, short of the poles
const MAX_THROW = 2.5 // radians per second
const MIN_DISTANCE = 1.5
const MAX_DISTANCE = 6

// The debug panel changes these
const settings = {
  exaggeration: 40, // 1 is the real scale, where the Earth looks like a smooth ball
  spin: 0.08, // radians per second
  distance: HOME, // from the eye to the center of the globe, in radiuses. The wheel changes it too
  color: '#e9e2d4',
  background: '#c8452b', // same as in index.html
  sun: 1.05,
  ambient: 0.3,
  shadow: 1, // from 0 to 1
  sky: 1, // from 0 to 1, how much hollows darken
  lightAngle: 145, // around the globe as it is seen, in degrees. 0 is the right and 90 the top
  lightHeight: 28, // towards the eye, in degrees. Lower for longer shadows
}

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
}
let drag = null

function onPointerDown(event) {
  if (drag) return
  canvas.setPointerCapture(event.pointerId)
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, speed: 0 }
  view.speed = 0
}

function onPointerMove(event) {
  if (drag?.id !== event.pointerId) return
  // The ground in the middle of the globe follows the pointer
  const unit = (Math.min(window.innerWidth, window.innerHeight) / 2) * FOCAL
  const turn = (view.distance - 1) / unit
  const x = (event.clientX - drag.x) * turn
  view.yaw += x
  view.tilt = clamp(view.tilt + (event.clientY - drag.y) * turn, -MAX_TILT, MAX_TILT)
  const elapsed = Math.max((event.timeStamp - drag.time) / 1000, 1e-3)
  drag.speed += (x / elapsed - drag.speed) * 0.4
  Object.assign(drag, { x: event.clientX, y: event.clientY, time: event.timeStamp })
}

function onPointerUp(event) {
  if (drag?.id !== event.pointerId) return
  // It keeps the speed of the throw, unless the pointer stopped first
  if (event.type === 'pointerup' && event.timeStamp - drag.time < 80) {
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

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
// Light adds up in linear space
const toLinear = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2)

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
  const indices = new Uint32Array(SEGMENTS ** 2 * 6)
  const side = SEGMENTS + 1
  for (let y = 0, i = 0; y < SEGMENTS; y++) {
    for (let x = 0; x < SEGMENTS; x++, i += 6) {
      const corner = y * side + x
      indices.set([corner, corner + 1, corner + side, corner + side, corner + 1, corner + side + 1], i)
    }
  }
  return indices
}

async function init() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()

  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  const [heights, code] = await Promise.all([loadHeights(), load('./relief.wgsl').then((file) => file.text())])
  const module = device.createShaderModule({ code })
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module },
    fragment: { module, targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'back' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    multisample: { count: 4 },
  })

  const indices = createIndices()
  const indexBuffer = device.createBuffer({ size: indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST })
  device.queue.writeBuffer(indexBuffer, 0, indices)
  const uniforms = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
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
    if (!drag) view.yaw += delta * ((still ? 0 : settings.spin) + view.speed)
    view.distance += (settings.distance - view.distance) * (1 - Math.exp(-10 * delta))
    view.exaggeration += (settings.exaggeration - view.exaggeration) * (1 - Math.exp(-2.5 * delta))
    resize()

    const rotation = getRotation(view)
    const light = getLight()
    const focal = FOCAL * Math.min(canvas.width, canvas.height)
    // prettier-ignore
    device.queue.writeBuffer(uniforms, 0, new Float32Array([
      ...rotation.flatMap((column) => [...column, 0]),
      // The rotation keeps lengths, so its transpose brings the world back to the space of the globe
      ...rotation.map((column) => dot(column, light)), view.exaggeration,
      ...toLinear(settings.color), view.distance,
      ...toLinear(settings.background), (2 * (view.distance - 1)) / focal,
      focal / canvas.width, focal / canvas.height, SEGMENTS, settings.shadow,
      settings.sky, settings.sun, settings.ambient,
    ]))

    const [r, g, b] = toLinear(settings.background).map((value) => value ** (1 / 2.2))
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
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, group)
    pass.setIndexBuffer(indexBuffer, 'uint32')
    pass.drawIndexed(indices.length, 6)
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
      .then(({ createDebugger }) => createDebugger(settings, { minDistance: MIN_DISTANCE, maxDistance: MAX_DISTANCE }))
      .catch(console.error)
  }
}

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
