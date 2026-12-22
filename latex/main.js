import { Tween, elasticOut } from './tween.js'

const radians = (degrees) => (degrees * Math.PI) / 180

const MAX_PIXELS = 2.5e6 // every pixel follows a ray, sharper than this isn't worth it
const FOV = radians(45)
const ORBIT_X = radians(40) // how far the camera travels when the pointer reaches an edge
const ORBIT_Y = radians(30)
const ORBIT_SPEED = 3 // higher follows the pointer more tightly
const BLOB_HEIGHT = 2.7 // above the centre of the shoe
const LANDING = 0.4 // where the stream meets the laces
const SCROLL_SPEED = 5 // higher follows the scroll more tightly

// Keep in sync with shoe/generate.js
const MOLD_SIZE = [144, 72, 56]

// The volume where ripples travel, keep in sync with scene.wgsl
const RIPPLES_SIZE = [72, 96, 64]
const RIPPLES_CELL = 0.058
const RIPPLES_CENTER = [0, 1.75, 0]

const RIPPLE_STEP = 1 / 120
const RIPPLE_RADIUS = 0.29
const RIPPLE_SPEED = 0.31 // cells per step, unstable above 0.57
const RIPPLE_FORCE = 0.28
const VISCOSITY = 0.98

const IDLE = { frequency: 0.7, amplitude: 0.7, speed: 1, viscosity: VISCOSITY }
const PRESSED = { frequency: 2, amplitude: 0.8, speed: 2, viscosity: 0 }

const orbit = { yaw: 0, pitch: 0 }

const state = {
  frequency: new Tween(IDLE.frequency),
  amplitude: new Tween(IDLE.amplitude),
  speed: new Tween(IDLE.speed),
  viscosity: new Tween(IDLE.viscosity),
}

const pointer = { x: 0, y: 0, active: false }
const canvas = document.querySelector('canvas')

function scrollProgress() {
  const length = document.documentElement.scrollHeight - window.innerHeight
  return length > 0 ? Math.min(Math.max(window.scrollY / length, 0), 1) : 0
}

function onPointerMove(event) {
  pointer.x = (event.clientX / window.innerWidth) * 2 - 1
  pointer.y = 1 - (event.clientY / window.innerHeight) * 2
  pointer.active = true
}

function press(target) {
  state.amplitude.to(target.amplitude, 2, elasticOut)
  state.frequency.to(target.frequency, 0.5)
  state.speed.to(target.speed, 0.5)
  state.viscosity.to(target.viscosity, 0.5)
}

// Ease towards the pointer's side of the blob, at the same pace on any display.
function updateOrbit(delta) {
  const t = 1 - Math.exp(-ORBIT_SPEED * delta)
  orbit.yaw += (pointer.x * ORBIT_X - orbit.yaw) * t
  orbit.pitch += (pointer.y * ORBIT_Y - orbit.pitch) * t
}

// The camera circles the latex, and always looks at it.
function getCamera(target) {
  const [sinYaw, cosYaw] = [Math.sin(orbit.yaw), Math.cos(orbit.yaw)]
  const [sinPitch, cosPitch] = [Math.sin(orbit.pitch), Math.cos(orbit.pitch)]
  const distance = canvas.width < canvas.height ? 10 : 7
  const back = [sinYaw * cosPitch, sinPitch, cosYaw * cosPitch]
  const tan = Math.tan(FOV / 2)
  return {
    position: [back[0] * distance, back[1] * distance + target, back[2] * distance],
    right: [cosYaw, 0, -sinYaw].map((v) => (v * tan * canvas.width) / canvas.height),
    up: [-sinYaw * sinPitch, cosPitch, -cosYaw * sinPitch].map((v) => v * tan),
    forward: back.map((v) => -v),
    pixel: (2 * tan) / canvas.height,
  }
}

const smoothstep = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}
const mix = (a, b, t) => a + (b - a) * t

// What the latex does along the scroll. Everything follows from the progress, so scrolling back
// up pours it back into the blob.
function pour(progress, reach) {
  // the blob sags, then empties itself
  const emptied = smoothstep(0.26, 0.77, progress)
  const size = Math.cbrt(1 - emptied * 0.985) * (1 - smoothstep(0.73, 0.79, progress))
  const height = BLOB_HEIGHT

  // the stream falls faster and faster, thins out, and its tail comes last
  const falling = Math.min(Math.max((progress - 0.06) / 0.18, 0), 1)
  const bottom = mix(height - 1, LANDING, falling ** 2.4)
  const cut = Math.min(Math.max((progress - 0.77) / 0.1, 0), 1)
  const top = mix(height, LANDING - 0.1, cut ** 1.8)
  const radius =
    smoothstep(0.03, 0.12, progress) *
    mix(0.2, 0.12, smoothstep(0.1, 0.3, progress)) *
    (1 - smoothstep(0.86, 0.92, progress))

  // it spreads over the mold, from the laces down to the sole
  const front = mix(-0.2, reach + 0.45, Math.min(Math.max((progress - 0.235) / 0.7, 0), 1) ** 1.15)

  // and the camera goes down with it
  const descent = (smoothstep(0.04, 0.24, progress) + smoothstep(0.62, 0.95, progress)) / 2
  const target = mix(height, 0, descent)
  return { height, size, top, bottom, radius, front, target }
}

// Viscosity is defined for one step per frame at 60 fps, like in 2019. These coefficients give
// the same wave when that frame is split in two steps.
function rippleCoefficients(viscosity) {
  const damping = Math.sqrt(viscosity)
  const carry = Math.sqrt((damping * (1 + damping)) / 2)
  const force = (RIPPLE_FORCE * (1 - 2 * carry + damping)) / (1 - viscosity)
  return [carry, damping, force]
}

const load = async (name) => {
  const response = await fetch(new URL(name, import.meta.url))
  if (!response.ok) throw new Error(`Could not load ${name}`)
  return response
}
const loadText = async (name) => (await load(name)).text()

// The mold as a texture: distance to the shoe, and when the latex gets there.
function createMold(device, file) {
  const count = MOLD_SIZE.reduce((a, b) => a * b)
  const reach = new Float32Array(file, 0, 1)[0]
  const distances = new Int16Array(file, 4, count)
  const arrivals = new Uint8Array(file, 4 + count * 2, count)

  const texels = new Uint16Array(count * 2)
  for (let i = 0; i < count; i++) {
    texels[i * 2] = halfFloat((distances[i] / 32767) * 0.5)
    texels[i * 2 + 1] = halfFloat((arrivals[i] / 255) * reach)
  }

  const [width, height] = MOLD_SIZE
  const texture = device.createTexture({
    size: MOLD_SIZE,
    dimension: '3d',
    format: 'rg16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  })
  device.queue.writeTexture({ texture }, texels, { bytesPerRow: width * 4, rowsPerImage: height }, MOLD_SIZE)
  return { reach, texture }
}

const float = new Float32Array(1)
const bits = new Uint32Array(float.buffer)
// for values between -65504 and 65504, the tiniest ones become 0
function halfFloat(value) {
  float[0] = value
  const sign = (bits[0] >>> 16) & 0x8000
  const magnitude = ((bits[0] & 0x7fffffff) + 0x1000) >>> 13
  return magnitude < 0x1c400 ? sign : sign | (magnitude - 0x1c000)
}

async function init() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()

  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  const [moldFile, sceneCode, latexCode, pickCode, ripplesCode] = await Promise.all([
    load('./shoe/shoe.bin').then((response) => response.arrayBuffer()),
    loadText('./scene.wgsl'),
    loadText('./latex.wgsl'),
    loadText('./pick.wgsl'),
    loadText('./ripples.wgsl'),
  ])
  const createModule = (label, code) => device.createShaderModule({ label, code })
  const latexModule = createModule('latex', sceneCode + latexCode)
  const pickModule = createModule('pick', sceneCode + pickCode)
  const ripplesModule = createModule('ripples', ripplesCode)

  // The scene and the ripples are shared by several pipelines
  const { COMPUTE, FRAGMENT } = GPUShaderStage
  const sceneLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: COMPUTE | FRAGMENT, buffer: {} },
      { binding: 1, visibility: COMPUTE | FRAGMENT, sampler: {} },
      { binding: 2, visibility: COMPUTE | FRAGMENT, texture: { viewDimension: '3d' } },
      { binding: 3, visibility: COMPUTE | FRAGMENT, texture: { viewDimension: '3d' } },
    ],
  })
  const touchLayout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: COMPUTE, buffer: { type: 'storage' } }],
  })
  const paramsLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: COMPUTE, buffer: {} },
      { binding: 1, visibility: COMPUTE, buffer: { type: 'read-only-storage' } },
    ],
  })
  const heightsLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: COMPUTE, buffer: { type: 'storage' } },
      { binding: 2, visibility: COMPUTE, storageTexture: { format: 'rgba16float', viewDimension: '3d' } },
    ],
  })
  const layout = (...bindGroupLayouts) => device.createPipelineLayout({ bindGroupLayouts })

  const [latexPipeline, pickPipeline, stepPipeline, copyPipeline] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: layout(sceneLayout),
      vertex: { module: latexModule },
      fragment: { module: latexModule, targets: [{ format }] },
    }),
    device.createComputePipelineAsync({
      layout: layout(sceneLayout, touchLayout),
      compute: { module: pickModule },
    }),
    ...['step', 'copy'].map((entryPoint) =>
      device.createComputePipelineAsync({
        layout: layout(paramsLayout, heightsLayout),
        compute: { module: ripplesModule, entryPoint },
      }),
    ),
  ])

  const { reach, texture: moldTexture } = createMold(device, moldFile)
  const ripplesTexture = device.createTexture({
    size: RIPPLES_SIZE,
    dimension: '3d',
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  })
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })

  const { UNIFORM, STORAGE, COPY_DST } = GPUBufferUsage
  const sceneBuffer = device.createBuffer({ size: 96, usage: UNIFORM | COPY_DST })
  const paramsBuffer = device.createBuffer({ size: 48, usage: UNIFORM | COPY_DST })
  const touchBuffer = device.createBuffer({ size: 16, usage: STORAGE })
  const cells = RIPPLES_SIZE.reduce((a, b) => a * b)
  const heights = [0, 1].map(() => device.createBuffer({ size: cells * 4, usage: STORAGE }))

  const bind = (layout, ...resources) =>
    device.createBindGroup({
      layout,
      entries: resources.map((resource, binding) => ({
        binding,
        resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
      })),
    })
  const sceneGroup = bind(
    sceneLayout,
    sceneBuffer,
    sampler,
    moldTexture.createView(),
    ripplesTexture.createView(),
  )
  const touchGroup = bind(touchLayout, touchBuffer)
  const paramsGroup = bind(paramsLayout, paramsBuffer, touchBuffer)
  // indexed by which of the two buffers holds the current heights
  const heightGroups = [0, 1].map((i) =>
    bind(heightsLayout, heights[i], heights[1 - i], ripplesTexture.createView()),
  )

  const params = new ArrayBuffer(48)
  new Uint32Array(params).set(RIPPLES_SIZE)
  new Float32Array(params).set([RIPPLES_CELL, ...RIPPLES_CENTER, RIPPLE_RADIUS], 3)

  function resize() {
    const area = canvas.clientWidth * canvas.clientHeight
    const ratio = Math.min(window.devicePixelRatio, 2, Math.sqrt(MAX_PIXELS / area))
    const limit = device.limits.maxTextureDimension2D
    const width = Math.max(1, Math.min(Math.round(canvas.clientWidth * ratio), limit))
    const height = Math.max(1, Math.min(Math.round(canvas.clientHeight * ratio), limit))
    if (canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height
  }

  let current = 0
  let time = 0
  let rippleTime = 0
  let scroll = scrollProgress()
  let last

  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now

    resize()
    for (const tween of Object.values(state)) tween.update(delta)
    updateOrbit(delta)
    time += delta * state.speed.value
    scroll += (scrollProgress() - scroll) * (1 - Math.exp(-SCROLL_SPEED * delta))

    const latex = pour(scroll, reach)
    const camera = getCamera(latex.target)
    // prettier-ignore
    device.queue.writeBuffer(sceneBuffer, 0, new Float32Array([
      ...camera.position, time,
      ...camera.right, state.frequency.value,
      ...camera.up, state.amplitude.value,
      ...camera.forward, camera.pixel,
      ...(pointer.active ? [pointer.x, pointer.y] : [9, 9]), latex.height, latex.size,
      latex.top, latex.bottom, latex.radius, latex.front,
    ]))

    new Float32Array(params).set([...rippleCoefficients(state.viscosity.value), RIPPLE_SPEED ** 2], 8)
    device.queue.writeBuffer(paramsBuffer, 0, params)

    const encoder = device.createCommandEncoder()
    const compute = encoder.beginComputePass()
    compute.setPipeline(pickPipeline)
    compute.setBindGroup(0, sceneGroup)
    compute.setBindGroup(1, touchGroup)
    compute.dispatchWorkgroups(1)

    // Fixed steps, so ripples travel at the same speed on any display.
    const groups = RIPPLES_SIZE.map((size) => Math.ceil(size / 4))
    compute.setPipeline(stepPipeline)
    compute.setBindGroup(0, paramsGroup)
    for (rippleTime += delta; rippleTime >= RIPPLE_STEP; rippleTime -= RIPPLE_STEP) {
      compute.setBindGroup(1, heightGroups[current])
      compute.dispatchWorkgroups(...groups)
      current = 1 - current
    }
    compute.setPipeline(copyPipeline)
    compute.setBindGroup(1, heightGroups[current])
    compute.dispatchWorkgroups(...groups)
    compute.end()

    const view = context.getCurrentTexture().createView()
    const render = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
    })
    render.setPipeline(latexPipeline)
    render.setBindGroup(0, sceneGroup)
    render.draw(3)
    render.end()

    device.queue.submit([encoder.finish()])
    requestAnimationFrame(frame)
  }

  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerdown', (event) => {
    onPointerMove(event)
    press(PRESSED)
  })
  window.addEventListener('pointerup', () => press(IDLE))
  window.addEventListener('pointercancel', () => press(IDLE))

  requestAnimationFrame(frame)
}

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
