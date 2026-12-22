import { Tween, elasticOut } from './tween.js'

const GRID = 128 // ripple simulation, ripple speed and size depend on it
const SEGMENTS = 256 // sphere mesh
const SAMPLES = 4
const BACKGROUND = { r: 10 / 255, g: 10 / 255, b: 10 / 255, a: 1 }

const FOV = (45 * Math.PI) / 180
const NEAR = 0.1
const FAR = 20
const HIT_RADIUS = 1.4 // the pointer hits a plain sphere, not the distorted one

const RIPPLE_STEP = 1 / 60
const RIPPLE_RADIUS = 20 / 512
const VISCOSITY = 0.98
const OUTSIDE = [-100, -100]

const IDLE = { frequency: 0.7, amplitude: 0.7, speed: 1, viscosity: VISCOSITY }
const PRESSED = { frequency: 2, amplitude: 0.8, speed: 2, viscosity: 0 }

const radians = (degrees) => (degrees * Math.PI) / 180

const state = {
  x: new Tween(0),
  y: new Tween(0),
  z: new Tween(0),
  rotation: new Tween(radians(-45)),
  lightX: new Tween(0),
  lightY: new Tween(-500),
  frequency: new Tween(IDLE.frequency),
  amplitude: new Tween(IDLE.amplitude),
  speed: new Tween(IDLE.speed),
  viscosity: new Tween(IDLE.viscosity),
}

const pointer = { x: 0, y: 0, active: false }
const canvas = document.querySelector('canvas')

function onPointerMove(event) {
  const x = (pointer.x = (event.clientX / window.innerWidth) * 2 - 1)
  const y = (pointer.y = 1 - (event.clientY / window.innerHeight) * 2)
  pointer.active = true

  state.lightX.to(1000 * x - 600, 0.75)
  state.lightY.to(1000 * y - 100, 0.75)
  state.rotation.to(radians(25 * x - 45) / 2, 0.25)
  state.x.to(x / 2, 1)
  state.y.to(y / 2, 1)
  state.z.to(-y, 1)
}

function press(target) {
  state.amplitude.to(target.amplitude, 2, elasticOut)
  state.frequency.to(target.frequency, 0.5)
  state.speed.to(target.speed, 0.5)
  state.viscosity.to(target.viscosity, 0.5)
}

function cameraZ() {
  return canvas.width < canvas.height ? 10 : 7
}

// Where the pointer touches the sphere, in the uv space of the ripple grid.
function pointerUV() {
  if (!pointer.active) return OUTSIDE

  const tan = Math.tan(FOV / 2)
  const dx = pointer.x * tan * (canvas.width / canvas.height)
  const dy = pointer.y * tan
  const length = Math.hypot(dx, dy, 1)
  const direction = [dx / length, dy / length, -1 / length]
  const origin = [-state.x.value, -state.y.value, cameraZ() - state.z.value]

  const b = origin[0] * direction[0] + origin[1] * direction[1] + origin[2] * direction[2]
  const c = origin[0] ** 2 + origin[1] ** 2 + origin[2] ** 2 - HIT_RADIUS ** 2
  const discriminant = b * b - c
  if (discriminant < 0) return OUTSIDE

  const t = -b - Math.sqrt(discriminant)
  const [wx, wy, wz] = origin.map((o, i) => (o + direction[i] * t) / HIT_RADIUS)

  // back to object space
  const cos = Math.cos(state.rotation.value)
  const sin = Math.sin(state.rotation.value)
  const x = cos * wx - sin * wz
  const z = sin * wx + cos * wz

  const u = Math.atan2(z, -x) / (2 * Math.PI)
  const v = 1 - Math.acos(Math.min(Math.max(wy, -1), 1)) / Math.PI
  return [u < 0 ? u + 1 : u, v]
}

function sphereIndices() {
  const indices = new Uint32Array(SEGMENTS * SEGMENTS * 6)
  let i = 0
  for (let y = 0; y < SEGMENTS; y++) {
    for (let x = 0; x < SEGMENTS; x++) {
      const b = y * (SEGMENTS + 1) + x
      const a = b + 1
      const c = b + SEGMENTS + 1
      const d = c + 1
      indices.set([a, b, d, b, c, d], i)
      i += 6
    }
  }
  return indices
}

async function loadShader(device, name) {
  const response = await fetch(new URL(name, import.meta.url))
  return device.createShaderModule({ label: name, code: await response.text() })
}

async function init() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()

  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  const [ripplesModule, blobModule] = await Promise.all([
    loadShader(device, './ripples.wgsl'),
    loadShader(device, './blob.wgsl'),
  ])

  const [ripplesPipeline, blobPipeline] = await Promise.all([
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: ripplesModule, constants: { GRID } },
    }),
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: blobModule, constants: { GRID, SEGMENTS } },
      fragment: { module: blobModule, targets: [{ format }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: SAMPLES },
    }),
  ])

  const indices = sphereIndices()
  const indexBuffer = device.createBuffer({
    size: indices.byteLength,
    usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
  })
  device.queue.writeBuffer(indexBuffer, 0, indices)

  const rippleParams = new Float32Array(4)
  const rippleParamsBuffer = device.createBuffer({
    size: rippleParams.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })

  const uniforms = new Float32Array(28)
  const uniformBuffer = device.createBuffer({
    size: uniforms.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })

  const heights = [0, 1].map(() =>
    device.createBuffer({ size: GRID * GRID * 4, usage: GPUBufferUsage.STORAGE }),
  )

  const bind = (pipeline, group, ...buffers) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(group),
      entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
    })

  const rippleParamsGroup = bind(ripplesPipeline, 0, rippleParamsBuffer)
  const uniformsGroup = bind(blobPipeline, 0, uniformBuffer)
  // indexed by which of the two buffers holds the current heights
  const rippleGroups = [0, 1].map((i) => bind(ripplesPipeline, 1, heights[i], heights[1 - i]))
  const heightGroups = [0, 1].map((i) => bind(blobPipeline, 1, heights[i]))

  let colorTexture
  let depthTexture

  function resize() {
    const ratio = Math.min(window.devicePixelRatio, 2)
    const limit = device.limits.maxTextureDimension2D
    const width = Math.max(1, Math.min(Math.round(canvas.clientWidth * ratio), limit))
    const height = Math.max(1, Math.min(Math.round(canvas.clientHeight * ratio), limit))
    if (colorTexture && canvas.width === width && canvas.height === height) return

    canvas.width = width
    canvas.height = height
    colorTexture?.destroy()
    depthTexture?.destroy()
    const target = { size: [width, height], sampleCount: SAMPLES, usage: GPUTextureUsage.RENDER_ATTACHMENT }
    colorTexture = device.createTexture({ ...target, format })
    depthTexture = device.createTexture({ ...target, format: 'depth24plus' })
  }

  let current = 0
  let time = 0
  let rippleTime = 0
  let last

  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now

    resize()
    for (const tween of Object.values(state)) tween.update(delta)
    time += delta * state.speed.value

    rippleParams.set([...pointerUV(), RIPPLE_RADIUS, state.viscosity.value])
    device.queue.writeBuffer(rippleParamsBuffer, 0, rippleParams)

    const f = 1 / Math.tan(FOV / 2)
    const aspect = canvas.width / canvas.height
    const lightLength = Math.hypot(state.lightX.value, state.lightY.value, 400)
    // prettier-ignore
    uniforms.set([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, FAR / (NEAR - FAR), -1,
      0, 0, (NEAR * FAR) / (NEAR - FAR), 0,
      state.x.value, state.y.value, state.z.value, state.rotation.value,
      state.lightX.value / lightLength, state.lightY.value / lightLength, 400 / lightLength, cameraZ(),
      time, state.frequency.value, state.amplitude.value, 0,
    ])
    device.queue.writeBuffer(uniformBuffer, 0, uniforms)

    const encoder = device.createCommandEncoder()

    // Fixed steps, so ripples travel at the same speed on any display.
    const compute = encoder.beginComputePass()
    compute.setPipeline(ripplesPipeline)
    compute.setBindGroup(0, rippleParamsGroup)
    for (rippleTime += delta; rippleTime >= RIPPLE_STEP; rippleTime -= RIPPLE_STEP) {
      compute.setBindGroup(1, rippleGroups[current])
      compute.dispatchWorkgroups(GRID / 8, GRID / 8)
      current = 1 - current
    }
    compute.end()

    const render = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: colorTexture.createView(),
          resolveTarget: context.getCurrentTexture().createView(),
          clearValue: BACKGROUND,
          loadOp: 'clear',
          storeOp: 'discard',
        },
      ],
      depthStencilAttachment: {
        view: depthTexture.createView(),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
      },
    })
    render.setPipeline(blobPipeline)
    render.setBindGroup(0, uniformsGroup)
    render.setBindGroup(1, heightGroups[current])
    render.setIndexBuffer(indexBuffer, 'uint32')
    render.drawIndexed(indices.length)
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
