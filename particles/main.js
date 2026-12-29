const COUNT = 2 ** 16
const BACKGROUND = { r: 0.953, g: 0.949, b: 0.933, a: 1 } // same as in index.html
const DISTANCE = 2.6 // from the eye to the center of the sphere, whose radius is 1. Close, so that the back looks smaller
const FILL = 0.66 // how much of the smallest side of the screen the sphere takes
const TILT = 0.32
const SPIN = 0.25 // radians per second
const STEP = 1 / 90 // longest step of the simulation, in seconds
const BLAST = 7

const FOCAL = FILL * Math.sqrt(DISTANCE ** 2 - 1)

const canvas = document.querySelector('canvas')
const pointer = { x: 0, y: 0, previous: null, active: false, touching: 0, wind: [0, 0], blast: false }

// Evenly spread over the sphere, then shaken so that no spiral shows
function createHomes() {
  const homes = new Float32Array(COUNT * 4)
  const golden = Math.PI * (3 - Math.sqrt(5))
  const spacing = Math.sqrt((4 * Math.PI) / COUNT)
  const shake = () => (Math.random() - 0.5) * spacing * 1.1
  for (let i = 0; i < COUNT; i++) {
    const y = 1 - (2 * i + 1) / COUNT
    const radius = Math.sqrt(1 - y * y)
    const angle = i * golden
    const point = [Math.cos(angle) * radius + shake(), y + shake(), Math.sin(angle) * radius + shake()]
    const length = Math.hypot(...point)
    homes.set([...point.map((v) => v / length), Math.random()], i * 4)
  }
  return homes
}

// Grains start as a cloud and gather
function createGrains(homes) {
  const grains = new Float32Array(COUNT * 8)
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  for (let i = 0; i < COUNT; i++) {
    const height = still ? 1 : 1.2 + 2 * Math.random() ** 2
    for (let axis = 0; axis < 3; axis++) {
      grains[i * 8 + axis] = homes[i * 4 + axis] * height + (still ? 0 : (Math.random() - 0.5) * 0.6)
    }
  }
  return grains
}

function onPointerMove(event) {
  // In units of the world, on the plane that goes through the center of the sphere
  const unit = (Math.min(window.innerWidth, window.innerHeight) / 2) * (FOCAL / DISTANCE)
  pointer.x = (event.clientX - window.innerWidth / 2) / unit
  pointer.y = (window.innerHeight / 2 - event.clientY) / unit
  // A finger that lands comes from nowhere, it has no speed yet
  if (!pointer.active) pointer.previous = null
  pointer.active = true
}

function onPointerLeave() {
  pointer.active = false
}

function updatePointer(delta) {
  const { x, y, previous } = pointer
  const speed = previous && delta ? [(x - previous[0]) / delta, (y - previous[1]) / delta] : [0, 0]
  const t = 1 - Math.exp(-18 * delta)
  pointer.wind = pointer.wind.map((v, axis) => v + (speed[axis] - v) * t)
  pointer.touching += ((pointer.active ? 1 : 0) - pointer.touching) * (1 - Math.exp(-8 * delta))
  pointer.previous = [x, y]
}

// Columns of the matrix that turns the sphere
function getRotation(yaw) {
  const [sinYaw, cosYaw] = [Math.sin(yaw), Math.cos(yaw)]
  const [sinTilt, cosTilt] = [Math.sin(TILT), Math.cos(TILT)]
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
  const along = DISTANCE * -ray[2]
  const inside = 1 - (DISTANCE ** 2 - along ** 2)
  const reach = along - Math.sqrt(Math.max(inside, 0))
  return normalize([ray[0] * reach, ray[1] * reach, DISTANCE + ray[2] * reach])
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

  const [grainsCode, moveCode, drawCode] = await Promise.all(
    ['./grains.wgsl', './move.wgsl', './draw.wgsl'].map(loadText),
  )
  const moveModule = device.createShaderModule({ label: 'move', code: grainsCode + moveCode })
  const drawModule = device.createShaderModule({ label: 'draw', code: grainsCode + drawCode })

  // Multiplies, like inks on paper. The order of the grains doesn't matter
  const blend = { srcFactor: 'dst', dstFactor: 'zero' }
  const [movePipeline, drawPipeline] = await Promise.all([
    device.createComputePipelineAsync({ layout: 'auto', compute: { module: moveModule } }),
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: drawModule },
      fragment: { module: drawModule, targets: [{ format, blend: { color: blend, alpha: blend } }] },
      primitive: { topology: 'triangle-strip' },
    }),
  ])

  const { UNIFORM, STORAGE, COPY_DST } = GPUBufferUsage
  const createStorage = (data) => {
    const buffer = device.createBuffer({ size: data.byteLength, usage: STORAGE | COPY_DST })
    device.queue.writeBuffer(buffer, 0, data)
    return buffer
  }
  const homes = createHomes()
  const buffers = [
    device.createBuffer({ size: 128, usage: UNIFORM | COPY_DST }),
    createStorage(homes),
    createStorage(createGrains(homes)),
  ]
  const [moveGroup, drawGroup] = [movePipeline, drawPipeline].map((pipeline) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
    }),
  )

  function resize() {
    const ratio = Math.min(window.devicePixelRatio, 2)
    const limit = device.limits.maxTextureDimension2D
    const width = Math.max(1, Math.min(Math.round(canvas.clientWidth * ratio), limit))
    const height = Math.max(1, Math.min(Math.round(canvas.clientHeight * ratio), limit))
    if (canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height
  }

  let time = 0
  let last

  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now
    time += delta

    resize()
    updatePointer(delta)

    const steps = Math.ceil(delta / STEP)
    const rotation = getRotation(time * SPIN)
    // The rotation keeps lengths, so its transpose brings the world back to the sphere's own space
    const toSphere = (v) => rotation.map((column) => dot(column, v))
    const ray = normalize([pointer.x, pointer.y, -DISTANCE])
    const blast = steps && pointer.blast ? BLAST / steps : 0
    if (blast) pointer.blast = false

    const side = Math.min(canvas.width, canvas.height)
    // prettier-ignore
    device.queue.writeBuffer(buffers[0], 0, new Float32Array([
      ...rotation.flatMap((column) => [...column, 0]),
      ...toSphere([0, 0, DISTANCE]), time,
      ...toSphere(ray), steps ? delta / steps : 0,
      ...toSphere([...pointer.wind, 0]), pointer.touching,
      ...toSphere(getHit(ray)), blast,
      (FOCAL * side) / canvas.width, (FOCAL * side) / canvas.height, DISTANCE, 2 / (FOCAL * side),
    ]))

    const encoder = device.createCommandEncoder()
    const compute = encoder.beginComputePass()
    compute.setPipeline(movePipeline)
    compute.setBindGroup(0, moveGroup)
    for (let i = 0; i < steps; i++) compute.dispatchWorkgroups(COUNT / 64)
    compute.end()

    const view = context.getCurrentTexture().createView()
    const render = encoder.beginRenderPass({
      colorAttachments: [{ view, clearValue: BACKGROUND, loadOp: 'clear', storeOp: 'store' }],
    })
    render.setPipeline(drawPipeline)
    render.setBindGroup(0, drawGroup)
    render.draw(4, COUNT)
    render.end()

    device.queue.submit([encoder.finish()])
    requestAnimationFrame(frame)
  }

  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerdown', (event) => {
    onPointerMove(event)
    pointer.blast = true
  })
  window.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'mouse') onPointerLeave()
  })
  window.addEventListener('pointercancel', onPointerLeave)
  document.documentElement.addEventListener('pointerleave', onPointerLeave)

  requestAnimationFrame(frame)
}

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
