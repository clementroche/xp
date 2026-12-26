import { Brush } from './brush.js'
import { Chips } from './chips.js'
import { readDrawing, strokeEnd, strokeSegments, wholeStroke } from './drawing.js'
import { Scratch } from './sound.js'
import { Tween } from './tween.js'

const radians = (degrees) => (degrees * Math.PI) / 180
const clamp = (v, min, max) => Math.min(Math.max(v, min), max)

// Millimeters. The size and the thickness are the real ones, 9 × 6 × 0.05 inches.
const HALF = [114.3, 76.2, 0.635]
const CORNER = 11
const HOLE = { x: 107.3, y: 41.5, radius: 3 }
const DRAWING_SCALE = 0.0612 // of plaque.svg
const LIFT = 2.6 // above the cloth
const FLIP_LIFT = 135

const MAP_WIDTH = 4096
const FRESH_WIDTH = 1024
const RANGE = 1.6
const COOLING = 1.1 // per second, how fast a new cut gets as dark as the others

const CHIPS = 1.6 // per mm

const FOV = radians(26)
const SHOW = {
  yaw: radians(-37),
  pitch: radians(38),
  zoom: 1.12,
  x: 0,
  y: 0,
  lampX: 60,
  lampY: 400,
}
const WRITE = { yaw: 0, pitch: radians(13), zoom: 1, x: 0, y: 0, lampX: -190, lampY: 150 }
const SHOW_TIME = 1.3 // seconds on the first view
const MAX_ZOOM = 8
const MAX_YAW = radians(70)
const MAX_PITCH = radians(62)

const LAMP = { height: 520, reach: 70 } // reach is how far the pointer moves it
const STORAGE = 'pioneer'

const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

const canvas = document.querySelector('canvas')
const [flipButton, undoButton, clearButton] = ['flip', 'undo', 'clear'].map((id) =>
  document.getElementById(id),
)

// The strokes of the visitor on each side: lists of [x, y, radius], as read from that side
const strokes = loadStrokes()

const view = Object.fromEntries(Object.entries(SHOW).map(([key, v]) => [key, new Tween(v)]))
const flip = new Tween(0)
const pointers = new Map()
const lamp = { x: 0, y: 0, goalX: 0, goalY: 0 }
const chips = new Chips()

let introduced = false // whether the camera has left the first view
let side = 0
let stroke // being drawn
let brush
let pinch
let tilting = false
let travelled = 0 // by the tool, since the last frame
let chipsDue = 0
let scratch
let engraver

function loadStrokes() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE))
    if (saved?.length === 2) return saved
  } catch {}
  return [[], []]
}

function saveStrokes() {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(strokes))
  } catch {} // an embedded page may not be allowed to
}

function updateButtons() {
  undoButton.disabled = clearButton.disabled = !strokes[side].length
}

// Camera

const subtract = (a, b) => a.map((v, i) => v - b[i])
const scale = (v, s) => v.map((x) => x * s)
const add = (...vectors) => vectors[0].map((_, i) => vectors.reduce((sum, v) => sum + v[i], 0))

function getCamera() {
  const [yaw, pitch] = [view.yaw.value, view.pitch.value]
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
  const back = [sy * sp, -cy * sp, cp]
  const aspect = canvas.width / canvas.height
  const tan = Math.tan(FOV / 2)
  // The whole plaque fits in the screen when the zoom is 1
  const distance = Math.max((HALF[0] * 1.14) / (tan * aspect), (HALF[1] * 1.22) / tan)
  const top = LIFT + HALF[2] * 2
  return {
    eye: add([view.x.value, view.y.value, top], scale(back, distance / view.zoom.value)),
    right: scale([cy, sy, 0], tan * aspect),
    up: scale([-sy * cp, cy * cp, sp], tan),
    forward: scale(back, -1),
    pixel: (2 * tan) / canvas.height,
  }
}

// Where a point of the screen falls on the plane of the plaque
function project(x, y) {
  const camera = getCamera()
  const screen = [(x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2]
  const ray = add(camera.forward, scale(camera.right, screen[0]), scale(camera.up, screen[1]))
  const t = (LIFT + HALF[2] * 2 - camera.eye[2]) / ray[2]
  return [camera.eye[0] + ray[0] * t, camera.eye[1] + ray[1] * t]
}

const isOnPlaque = ([x, y]) => Math.abs(x) < HALF[0] && Math.abs(y) < HALF[1]

function isOnMetal([x, y]) {
  const corner = Math.hypot(
    Math.max(Math.abs(x) - HALF[0] + CORNER, 0),
    Math.max(Math.abs(y) - HALF[1] + CORNER, 0),
  )
  const hole = Math.hypot(Math.abs(x) - HOLE.x, Math.abs(y) - HOLE.y)
  return isOnPlaque([x, y]) && corner < CORNER && hole > HOLE.radius
}

const isFlipping = () => flip.elapsed < flip.duration

const isMoving = () => !introduced || view.yaw.elapsed < view.yaw.duration

function moveView(goal, duration, ease) {
  for (const key in goal) view[key].to(goal[key], duration, ease)
}

function introduce(duration) {
  introduced = true
  moveView(WRITE, duration, easeInOut)
}

// Zooms, and keeps the same point of the plaque under the pointer
function zoomAt(x, y, zoom, point = project(x, y)) {
  view.zoom.to(clamp(zoom, 1, MAX_ZOOM), 0)
  const moved = project(x, y)
  const room = 1 - 1 / view.zoom.value
  const limit = (key, shift, half) =>
    view[key].to(clamp(view[key].value + shift, -half * room, half * room), 0)
  limit('x', point[0] - moved[0], HALF[0])
  limit('y', point[1] - moved[1], HALF[1])
}

// Pointer

const getPosition = ({ clientX, clientY }) => [clientX, clientY]

const getPressure = ({ pointerType, pressure }) =>
  pointerType === 'pen' && pressure > 0 ? pressure : undefined

function engrave(point) {
  if (!point) return
  const last = stroke.at(-1)
  stroke.push(point.map((v) => Math.round(v * 1000) / 1000))
  engraver.engrave(side, strokeSegments(stroke, stroke.length - 1))
  if (!last || !isOnMetal(point)) return
  const distance = Math.hypot(point[0] - last[0], point[1] - last[1])
  if (!distance) return
  travelled += distance
  const direction = [(point[0] - last[0]) / distance, (point[1] - last[1]) / distance]
  for (chipsDue += distance * CHIPS; chipsDue > 1; chipsDue--)
    chips.spawn([point[0], point[1], LIFT + HALF[2] * 2], direction)
}

function startStroke(event) {
  const point = project(...getPosition(event))
  brush = new Brush(point, getPressure(event))
  stroke = []
  engrave([...point, brush.radius])
}

function endStroke() {
  if (!stroke) return
  engrave(brush.end())
  engraver.engrave(side, strokeEnd(stroke))
  strokes[side].push(stroke)
  stroke = undefined
  saveStrokes()
  updateButtons()
}

// A second finger means that the first one was not drawing
function cancelStroke() {
  if (!stroke) return
  stroke = undefined
  engraver.redraw(side)
}

function startPinch() {
  const [a, b] = [...pointers.values()]
  const center = scale(add(a, b), 0.5)
  pinch = {
    distance: Math.hypot(...subtract(a, b)),
    zoom: view.zoom.value,
    point: project(...center),
  }
}

function onPointerDown(event) {
  if (event.button !== 0 || !engraver) return
  canvas.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, getPosition(event))
  if (isMoving()) {
    introduce(0.6) // a line drawn while the camera moves would be crooked
    return
  }
  if (pointers.size === 2) {
    cancelStroke()
    tilting = false
    startPinch()
    return
  }
  if (pointers.size > 2 || isFlipping()) return
  if (isOnPlaque(project(...getPosition(event)))) {
    scratch ??= new Scratch()
    scratch.context.resume()
    startStroke(event)
  } else tilting = true
}

function onPointerMove(event) {
  const position = getPosition(event)
  lamp.goalX = (position[0] / canvas.clientWidth) * 2 - 1
  lamp.goalY = 1 - (position[1] / canvas.clientHeight) * 2
  canvas.classList.toggle('engraving', !tilting && isOnPlaque(project(...position)))
  const last = pointers.get(event.pointerId)
  if (!last) return
  pointers.set(event.pointerId, position)
  if (isMoving()) return
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    const distance = Math.hypot(...subtract(a, b))
    zoomAt(...scale(add(a, b), 0.5), (pinch.zoom * distance) / pinch.distance, pinch.point)
  } else if (stroke) {
    // One point per frame, like tldraw: the time between points sets the smoothing and the thickness
    engrave(brush.move(project(...position), getPressure(event) ?? brush.pressure))
  } else if (tilting) {
    const [dx, dy] = subtract(position, last)
    view.yaw.to(clamp(view.yaw.value - dx * 0.004, -MAX_YAW, MAX_YAW), 0)
    view.pitch.to(clamp(view.pitch.value - dy * 0.004, 0, MAX_PITCH), 0)
  }
}

function onPointerUp(event) {
  pointers.delete(event.pointerId)
  if (event.type === 'pointercancel') cancelStroke()
  endStroke()
  tilting = false
  pinch = undefined
}

function onWheel(event) {
  event.preventDefault()
  if (stroke || isMoving() || isFlipping()) return
  zoomAt(...getPosition(event), view.zoom.value * Math.exp(-event.deltaY * 0.0015))
}

function turnOver() {
  if (isFlipping() || isMoving() || stroke) return
  side = 1 - side
  flip.to(flip.target + Math.PI, 1.3, easeInOut)
  moveView({ zoom: 1, x: 0, y: 0 }, 0.6)
  updateButtons()
}

function undo() {
  if (stroke || !strokes[side].pop()) return
  engraver.redraw(side)
  saveStrokes()
  updateButtons()
}

function clear() {
  if (stroke) return
  strokes[side] = []
  engraver.redraw(side)
  saveStrokes()
  updateButtons()
}

function onKeyDown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    undo()
  }
}

// GPU

const loadText = async (name) => {
  const response = await fetch(new URL(name, import.meta.url))
  if (!response.ok) throw new Error(`Could not load ${name}`)
  return response.text()
}

const SEGMENT_LAYOUT = {
  arrayStride: 24,
  stepMode: 'instance',
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'float32x3' },
  ],
}

function createBuffer(device, data, usage) {
  const buffer = device.createBuffer({ size: data.byteLength, usage, mappedAtCreation: true })
  new Float32Array(buffer.getMappedRange()).set(data)
  buffer.unmap()
  return buffer
}

// Keeps two maps of each side: the grooves, and where the metal has just been cut.
function createEngraver(device, code, drawing) {
  const module = device.createShaderModule({ code })
  const { RENDER_ATTACHMENT, TEXTURE_BINDING } = GPUTextureUsage
  const createMap = (width, format) =>
    device.createTexture({
      size: [width, Math.round((width * HALF[1]) / HALF[0]), 2],
      format,
      usage: RENDER_ATTACHMENT | TEXTURE_BINDING,
    })
  const grooves = createMap(MAP_WIDTH, 'r8unorm')
  const fresh = createMap(FRESH_WIDTH, 'r16float')
  const views = [grooves, fresh].map((texture) =>
    [0, 1].map((baseArrayLayer) =>
      texture.createView({ dimension: '2d', baseArrayLayer, arrayLayerCount: 1 }),
    ),
  )

  const createPipeline = (entryPoint, format) => {
    const largest = { operation: 'max', srcFactor: 'one', dstFactor: 'one' }
    return device.createRenderPipeline({
      layout,
      vertex: { module, entryPoint: 'vertex', buffers: [SEGMENT_LAYOUT] },
      fragment: {
        module,
        entryPoint,
        targets: [{ format, blend: { color: largest, alpha: largest } }],
      },
      primitive: { topology: 'triangle-strip' },
    })
  }
  const bindGroupLayout = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
        buffer: { type: 'uniform' },
      },
    ],
  })
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] })
  const groovePipeline = createPipeline('fragment', grooves.format)
  const freshPipeline = createPipeline('fresh', fresh.format)
  const scaled = { operation: 'add', srcFactor: 'zero', dstFactor: 'constant' }
  const fadePipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'everywhere' },
    fragment: {
      module,
      entryPoint: 'fade',
      targets: [{ format: fresh.format, blend: { color: scaled, alpha: scaled } }],
    },
  })
  const uniforms = createBuffer(
    device,
    new Float32Array([HALF[0], HALF[1], RANGE, 0]),
    GPUBufferUsage.UNIFORM,
  )
  const bindGroup = device.createBindGroup({
    layout: bindGroupLayout,
    entries: [{ binding: 0, resource: { buffer: uniforms } }],
  })

  const cooling = [0, 0] // seconds left, for each side

  function draw(view, pipeline, segments, loadOp) {
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp, storeOp: 'store' }],
    })
    let buffer
    if (segments.length) {
      buffer = createBuffer(device, new Float32Array(segments.flat()), GPUBufferUsage.VERTEX)
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, bindGroup)
      pass.setVertexBuffer(0, buffer)
      pass.draw(4, segments.length)
    }
    pass.end()
    device.queue.submit([encoder.finish()])
    buffer?.destroy()
  }

  return {
    grooves,
    fresh,
    changed: true, // since the last frame
    get isCooling() {
      return cooling.some((time) => time > 0)
    },

    engrave(side, segments) {
      if (!segments.length) return
      draw(views[0][side], groovePipeline, segments, 'load')
      draw(views[1][side], freshPipeline, segments, 'load')
      cooling[side] = 6 / COOLING
    },

    redraw(side) {
      const segments = strokes[side].flatMap(wholeStroke)
      draw(views[0][side], groovePipeline, side ? segments : [...drawing, ...segments], 'clear')
      draw(views[1][side], freshPipeline, [], 'clear')
      cooling[side] = 0
      this.changed = true
    },

    cool(encoder, delta) {
      cooling.forEach((time, side) => {
        if (time <= 0) return
        cooling[side] -= delta
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view: views[1][side], loadOp: 'load', storeOp: 'store' }],
        })
        pass.setPipeline(fadePipeline)
        const rest = Math.exp(-delta * COOLING)
        pass.setBlendConstant([rest, rest, rest, rest])
        pass.draw(3)
        pass.end()
      })
    },
  }
}

function createScene(device, context, code, { grooves, fresh }) {
  const format = navigator.gpu.getPreferredCanvasFormat()
  context.configure({ device, format, alphaMode: 'opaque' })
  const module = device.createShaderModule({ code })
  const uniforms = device.createBuffer({
    size: 128,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const chipBuffer = device.createBuffer({
    size: chips.data.byteLength,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  })
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertex' },
    fragment: { module, entryPoint: 'fragment', targets: [{ format }] },
  })
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
  const chipPipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module,
      entryPoint: 'chipVertex',
      buffers: [
        {
          arrayStride: 24,
          stepMode: 'instance',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'float32' },
            { shaderLocation: 2, offset: 16, format: 'float32x2' },
          ],
        },
      ],
    },
    fragment: {
      module,
      entryPoint: 'chipFragment',
      targets: [{ format, blend: { color: over, alpha: over } }],
    },
    primitive: { topology: 'triangle-strip' },
  })
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniforms } },
      {
        binding: 1,
        resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
      },
      { binding: 2, resource: grooves.createView() },
      { binding: 3, resource: fresh.createView() },
    ],
  })
  const chipBindGroup = device.createBindGroup({
    layout: chipPipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: uniforms } }],
  })

  return (encoder, data) => {
    device.queue.writeBuffer(uniforms, 0, data)
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: context.getCurrentTexture().createView(),
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.draw(3)
    if (chips.count) {
      device.queue.writeBuffer(chipBuffer, 0, chips.data, 0, chips.count * 6)
      pass.setPipeline(chipPipeline)
      pass.setBindGroup(0, chipBindGroup)
      pass.setVertexBuffer(0, chipBuffer)
      pass.draw(4, chips.count)
    }
    pass.end()
  }
}

function getUniforms() {
  const { eye, right, up, forward, pixel } = getCamera()
  const angle = flip.value % (2 * Math.PI)
  const height = LIFT + HALF[2] + Math.abs(Math.sin(angle)) * FLIP_LIFT
  const light = [
    view.lampX.value + lamp.x * LAMP.reach,
    view.lampY.value + lamp.y * LAMP.reach,
    LAMP.height,
  ]
  return new Float32Array([
    ...[...eye, pixel],
    ...[...right, 0],
    ...[...up, height],
    ...[...forward, angle],
    ...[...light, RANGE],
    ...[...HALF, CORNER],
    ...[HOLE.x, HOLE.y, HOLE.radius, 0],
    ...[canvas.width, canvas.height, 0, 0],
  ])
}

function resize(maxSize) {
  const ratio = Math.min(window.devicePixelRatio, 2)
  canvas.width = clamp(Math.round(canvas.clientWidth * ratio), 1, maxSize)
  canvas.height = clamp(Math.round(canvas.clientHeight * ratio), 1, maxSize)
}

async function start() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
  const context = canvas.getContext('webgpu')
  if (!adapter || !context) throw new Error('WebGPU is not available')
  const [device, svg, engravingCode, sceneCode] = await Promise.all([
    adapter.requestDevice(),
    loadText('./plaque.svg'),
    loadText('./engraving.wgsl'),
    loadText('./scene.wgsl'),
  ])
  engraver = createEngraver(device, engravingCode, readDrawing(svg, DRAWING_SCALE))
  engraver.redraw(0)
  engraver.redraw(1)
  const drawScene = createScene(device, context, sceneCode, engraver)

  const onResize = () => resize(device.limits.maxTextureDimension2D)
  onResize()
  new ResizeObserver(onResize).observe(canvas)
  updateButtons()

  let last = performance.now()
  let drawn = ''
  let shown = 0
  function frame(now) {
    const delta = Math.min((now - last) / 1000, 0.05)
    last = now
    shown += delta
    if (!introduced && shown > SHOW_TIME) introduce(2.2)
    for (const tween of Object.values(view)) tween.update(delta)
    flip.update(delta)
    const amount = 1 - Math.exp(-delta * 4)
    lamp.x += (lamp.goalX - lamp.x) * amount
    lamp.y += (lamp.goalY - lamp.y) * amount
    const hadChips = chips.count > 0
    chips.update(delta, LIFT + HALF[2] * 2 + 0.05)
    if (delta) scratch?.update(travelled / delta)
    travelled = 0

    // A still image doesn't need to be drawn again
    const uniforms = getUniforms()
    const key = Array.from(uniforms, (v) => v.toFixed(3)).join()
    if (key !== drawn || engraver.changed || engraver.isCooling || hadChips) {
      drawn = key
      engraver.changed = false
      const encoder = device.createCommandEncoder()
      engraver.cool(encoder, delta)
      drawScene(encoder, uniforms)
      device.queue.submit([encoder.finish()])
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  await device.queue.onSubmittedWorkDone()
  document.body.classList.add('ready')

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('keydown', onKeyDown)
  flipButton.addEventListener('click', turnOver)
  undoButton.addEventListener('click', undo)
  clearButton.addEventListener('click', clear)
}

start().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
