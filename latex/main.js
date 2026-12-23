import { Tween, elasticOut } from './tween.js'

const radians = (degrees) => (degrees * Math.PI) / 180

const MAX_PIXELS = 1.8e6 // every pixel follows a ray, sharper than this isn't worth it
const FOV = radians(45)
const ORBIT_X = radians(40) // how far the camera travels when the pointer reaches an edge
const ORBIT_Y = radians(30)
const DISTANCE = 7
const ORBIT_SPEED = 3 // higher follows the pointer more tightly

// The volume where ripples travel, keep in sync with scene.wgsl
const RIPPLES_SIZE = [56, 56, 56]
const RIPPLES_CELL = 0.07
const RIPPLES_CENTER = [0, 0, 0]

const RIPPLE_STEP = 1 / 120
const RIPPLE_RADIUS = 0.29
const RIPPLE_SPEED = 0.257 // cells per step, unstable above 0.57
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

// The camera circles the blob, and always looks at it.
function getCamera() {
  const [sinYaw, cosYaw] = [Math.sin(orbit.yaw), Math.cos(orbit.yaw)]
  const [sinPitch, cosPitch] = [Math.sin(orbit.pitch), Math.cos(orbit.pitch)]
  const distance = canvas.width < canvas.height ? DISTANCE * 1.4 : DISTANCE
  const back = [sinYaw * cosPitch, sinPitch, cosYaw * cosPitch]
  const tan = Math.tan(FOV / 2)
  return {
    position: back.map((v) => v * distance),
    right: [cosYaw, 0, -sinYaw].map((v) => (v * tan * canvas.width) / canvas.height),
    up: [-sinYaw * sinPitch, cosPitch, -cosYaw * sinPitch].map((v) => v * tan),
    forward: back.map((v) => -v),
    pixel: (2 * tan) / canvas.height,
  }
}

// Viscosity is defined for one step per frame at 60 fps, like in 2019. These coefficients give
// the same wave when that frame is split in two steps.
function rippleCoefficients(viscosity) {
  const damping = Math.sqrt(viscosity)
  const carry = Math.sqrt((damping * (1 + damping)) / 2)
  const force = (RIPPLE_FORCE * (1 - 2 * carry + damping)) / (1 - viscosity)
  return [carry, damping, force]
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

  const [sceneCode, latexCode, pickCode, ripplesCode] = await Promise.all([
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

  const ripplesTexture = device.createTexture({
    size: RIPPLES_SIZE,
    dimension: '3d',
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  })
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })

  const { UNIFORM, STORAGE, COPY_DST } = GPUBufferUsage
  const sceneBuffer = device.createBuffer({ size: 80, usage: UNIFORM | COPY_DST })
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
  const sceneGroup = bind(sceneLayout, sceneBuffer, sampler, ripplesTexture.createView())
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
    const ratio = Math.min(window.devicePixelRatio, 2, Math.sqrt(MAX_PIXELS / area)) * quality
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
  let quality = 1
  let busy = false
  let durations = []
  let last

  // Fewer pixels when the GPU can't keep up with 60 fps, more when it has time to spare.
  async function measure() {
    busy = true
    const start = performance.now()
    await device.queue.onSubmittedWorkDone()
    durations.push(performance.now() - start)
    busy = false
    if (durations.length < 24) return
    const median = durations.sort((a, b) => a - b)[durations.length >> 1]
    if (median > 14) quality = Math.max(quality * 0.86, 0.5)
    else if (median < 8) quality = Math.min(quality * 1.1, 1)
    durations = []
  }

  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now

    resize()
    for (const tween of Object.values(state)) tween.update(delta)
    updateOrbit(delta)
    time += delta * state.speed.value

    const camera = getCamera()
    // prettier-ignore
    device.queue.writeBuffer(sceneBuffer, 0, new Float32Array([
      ...camera.position, time,
      ...camera.right, state.frequency.value,
      ...camera.up, state.amplitude.value,
      ...camera.forward, camera.pixel,
      ...(pointer.active ? [pointer.x, pointer.y] : [9, 9]), 0, 0,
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
    if (!busy) measure()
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
