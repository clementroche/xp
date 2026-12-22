import { icosphere } from './icosphere.js'
import { loadShoe } from './shoe/load.js'
import { Tween, elasticOut } from './tween.js'

const radians = (degrees) => (degrees * Math.PI) / 180

const SUBDIVISIONS = 6 // 40,962 vertices, about 0.019 radians apart
const SAMPLES = 4
const BACKGROUND = { r: 10 / 255, g: 10 / 255, b: 10 / 255, a: 1 }

const FOV = radians(45)
const NEAR = 0.1
const FAR = 20
const ORBIT_X = radians(40) // how far the camera travels when the pointer reaches an edge
const ORBIT_Y = radians(30)
const ORBIT_SPEED = 3 // higher follows the pointer more tightly
const PICK_RADIUS = 0.06
const BLOB_RADIUS = 4 / 3 // average, noise pushes it both ways

const MORPH_START = 0.05 // part of the scroll where the blob turns into the shoe
const MORPH_END = 0.9
const MORPH_SPREAD = 0.7 // how late the last point leaves compared to the first
const SCROLL_SPEED = 5 // higher follows the scroll more tightly

const RIPPLE_STEP = 1 / 120
const RIPPLE_RADIUS = 0.22
const RIPPLE_SPEED = 0.0134 // radians per step, unstable when close to the vertex spacing
const RIPPLE_FORCE = 0.19
const VISCOSITY = 0.98
const OUTSIDE = [0, 0, 0]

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

// The camera circles the origin, where the blob sits, and always looks at it.
function getCamera() {
  const [sinYaw, cosYaw] = [Math.sin(orbit.yaw), Math.cos(orbit.yaw)]
  const [sinPitch, cosPitch] = [Math.sin(orbit.pitch), Math.cos(orbit.pitch)]
  const distance = canvas.width < canvas.height ? 10 : 7
  const right = [cosYaw, 0, -sinYaw]
  const up = [-sinYaw * sinPitch, cosPitch, -cosYaw * sinPitch]
  const back = [sinYaw * cosPitch, sinPitch, cosYaw * cosPitch]
  return { right, up, back, distance, position: back.map((v) => v * distance) }
}

function viewProjection({ right, up, back, distance }) {
  const f = 1 / Math.tan(FOV / 2)
  const fx = f / (canvas.width / canvas.height)
  const depth = FAR / (NEAR - FAR)
  // prettier-ignore
  return [
    fx * right[0], f * up[0], depth * back[0], -back[0],
    fx * right[1], f * up[1], depth * back[1], -back[1],
    fx * right[2], f * up[2], depth * back[2], -back[2],
    0, 0, depth * (NEAR - distance), distance,
  ]
}

const smoothstep = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

// The point of the sphere that currently lies under the pointer, whatever the shape is. Looks
// for the vertices closest to the camera along the pointer's ray, and averages them.
function pickDirection({ right, up, back, position }, sphere, shoe, morph) {
  if (!pointer.active) return OUTSIDE

  const tan = Math.tan(FOV / 2)
  const dx = pointer.x * tan * (canvas.width / canvas.height)
  const dy = pointer.y * tan
  const length = Math.hypot(dx, dy, 1)
  const [rx, ry, rz] = back.map((v, i) => (right[i] * dx + up[i] * dy - v) / length)

  const hits = []
  let nearest = Infinity
  for (let i = 0; i < sphere.positions.length; i += 4) {
    const t = smoothstep(shoe.positions[i + 3], shoe.positions[i + 3] + 1, morph)
    const blob = (1 - t) * BLOB_RADIUS
    const x = sphere.positions[i] * blob + shoe.positions[i] * t - position[0]
    const y = sphere.positions[i + 1] * blob + shoe.positions[i + 1] * t - position[1]
    const z = sphere.positions[i + 2] * blob + shoe.positions[i + 2] * t - position[2]
    const depth = x * rx + y * ry + z * rz
    const weight = 1 - (x * x + y * y + z * z - depth * depth) / PICK_RADIUS ** 2
    if (weight <= 0) continue
    hits.push([i, depth, weight])
    nearest = Math.min(nearest, depth)
  }

  const sum = [0, 0, 0]
  for (const [i, depth, weight] of hits) {
    if (depth > nearest + PICK_RADIUS * 2) continue
    for (let c = 0; c < 3; c++) sum[c] += sphere.positions[i + c] * weight
  }
  const norm = Math.hypot(...sum)
  return norm > 0 ? sum.map((v) => v / norm) : OUTSIDE
}

// Viscosity is defined for one step per frame at 60 fps, like in 2019. These coefficients give
// the same wave when that frame is split in two steps.
function rippleCoefficients(viscosity) {
  const damping = Math.sqrt(viscosity)
  const carry = Math.sqrt((damping * (1 + damping)) / 2)
  const force = (RIPPLE_FORCE * (1 - 2 * carry + damping)) / (1 - viscosity)
  return [carry, damping, force]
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

  const sphere = icosphere(SUBDIVISIONS)
  const [shoe, ripplesModule, shapeModule, blobModule] = await Promise.all([
    loadShoe(sphere, MORPH_SPREAD),
    loadShader(device, './ripples.wgsl'),
    loadShader(device, './shape.wgsl'),
    loadShader(device, './blob.wgsl'),
  ])

  const [ripplesPipeline, shapePipeline, blobPipeline] = await Promise.all([
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: ripplesModule },
    }),
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: shapeModule },
    }),
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: blobModule },
      fragment: { module: blobModule, targets: [{ format }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: SAMPLES },
    }),
  ])

  const createBuffer = (data, usage) => {
    const buffer = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST })
    device.queue.writeBuffer(buffer, 0, data)
    return buffer
  }

  const indexBuffer = createBuffer(sphere.indices, GPUBufferUsage.INDEX)
  const positionBuffer = createBuffer(sphere.positions, GPUBufferUsage.STORAGE)
  const neighbourBuffer = createBuffer(sphere.neighbours, GPUBufferUsage.STORAGE)
  const stencilBuffer = createBuffer(sphere.stencils, GPUBufferUsage.STORAGE)

  const shoeBuffer = createBuffer(shoe.positions, GPUBufferUsage.STORAGE)
  const shoeNormalBuffer = createBuffer(shoe.normals, GPUBufferUsage.STORAGE)
  const surfaceBuffer = createBuffer(sphere.positions, GPUBufferUsage.STORAGE)

  const shapeParams = new Float32Array(4)
  const shapeParamsBuffer = createBuffer(shapeParams, GPUBufferUsage.UNIFORM)

  const rippleParams = new Float32Array(8)
  const rippleParamsBuffer = createBuffer(rippleParams, GPUBufferUsage.UNIFORM)

  const uniforms = new Float32Array(20)
  const uniformBuffer = createBuffer(uniforms, GPUBufferUsage.UNIFORM)

  const heights = [0, 1].map(() => createBuffer(new Float32Array(sphere.count), GPUBufferUsage.STORAGE))

  const bind = (pipeline, group, ...buffers) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(group),
      entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
    })

  const rippleParamsGroup = bind(
    ripplesPipeline,
    0,
    rippleParamsBuffer,
    positionBuffer,
    neighbourBuffer,
    stencilBuffer,
  )
  const shapeGroup = bind(
    shapePipeline,
    0,
    shapeParamsBuffer,
    positionBuffer,
    shoeBuffer,
    shoeNormalBuffer,
    surfaceBuffer,
  )
  const uniformsGroup = bind(
    blobPipeline,
    0,
    uniformBuffer,
    positionBuffer,
    neighbourBuffer,
    stencilBuffer,
    surfaceBuffer,
  )
  // indexed by which of the two buffers holds the current heights
  const rippleGroups = [0, 1].map((i) => bind(ripplesPipeline, 1, heights[i], heights[1 - i]))
  const heightGroups = [0, 1].map((i) => bind(shapePipeline, 1, heights[i]))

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
  let scroll = scrollProgress()
  let last

  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now

    resize()
    for (const tween of Object.values(state)) tween.update(delta)
    updateOrbit(delta)
    const camera = getCamera()
    time += delta * state.speed.value
    scroll += (scrollProgress() - scroll) * (1 - Math.exp(-SCROLL_SPEED * delta))
    const morph = smoothstep(MORPH_START, MORPH_END, scroll) * (1 + MORPH_SPREAD)

    rippleParams.set([
      ...pickDirection(camera, sphere, shoe, morph),
      RIPPLE_RADIUS,
      ...rippleCoefficients(state.viscosity.value),
      RIPPLE_SPEED ** 2,
    ])
    device.queue.writeBuffer(rippleParamsBuffer, 0, rippleParams)

    shapeParams.set([time, state.frequency.value, state.amplitude.value, morph])
    device.queue.writeBuffer(shapeParamsBuffer, 0, shapeParams)

    uniforms.set([...viewProjection(camera), ...camera.position])
    device.queue.writeBuffer(uniformBuffer, 0, uniforms)

    const encoder = device.createCommandEncoder()

    // Fixed steps, so ripples travel at the same speed on any display.
    const compute = encoder.beginComputePass()
    compute.setPipeline(ripplesPipeline)
    compute.setBindGroup(0, rippleParamsGroup)
    for (rippleTime += delta; rippleTime >= RIPPLE_STEP; rippleTime -= RIPPLE_STEP) {
      compute.setBindGroup(1, rippleGroups[current])
      compute.dispatchWorkgroups(Math.ceil(sphere.count / 64))
      current = 1 - current
    }
    compute.setPipeline(shapePipeline)
    compute.setBindGroup(0, shapeGroup)
    compute.setBindGroup(1, heightGroups[current])
    compute.dispatchWorkgroups(Math.ceil(sphere.count / 64))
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
    render.setIndexBuffer(indexBuffer, 'uint32')
    render.drawIndexed(sphere.indices.length)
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
