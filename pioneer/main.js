import { Brush } from './brush.js'
import { Chips } from './chips.js'
import { Explanation, findScene } from './explanation.js'
import { readDrawing, strokeEnd, strokeSegments, wholeStroke } from './drawing.js'
import { SCENES } from './scenes.js'
import { Scratch } from './sound.js'
import { Tween } from './tween.js'

const radians = (degrees) => (degrees * Math.PI) / 180
const clamp = (v, min, max) => Math.min(Math.max(v, min), max)

// Millimeters. The size and the thickness are the real ones, 9 × 6 × 0.05 inches.
const HALF = [114.3, 76.2, 0.635]
const CORNER = 9
// The top two are round, the bottom two are slots
const HOLES = { x: 108.9, top: 43.6, radius: 2.6, bottom: -42.9, slotRadius: 2.7, slotHalf: 1.7 }
const DRAWING = { width: 3063, height: 2427, scale: 0.0632, x: -1.5 } // plaque.svg
const LIFT = 2.6 // above the cloth
const FLIP_LIFT = 135

const MAP_WIDTH = 4096
const FRESH_WIDTH = 1024
const EXPLANATION_SIZE = [2048, 1536]
const RANGE = 1.6
const GLOW_EVERY = 200 // ms, of the lines under the pointer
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

const CLICK = 4 // px that a pointer can move and still click
const EXPLAIN = { yaw: 0, pitch: radians(5), lampX: -170, lampY: 175 }
const BAR = 60 // px kept for the buttons under an explanation
const TOOL_SPEED = 90 // mm per second, for the sound of an explanation
const TOOL_CHIPS = 26 // per second

const LAMP = { height: 520, reach: 70 } // reach is how far the pointer moves it
const STORAGE = 'pioneer'

const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

const canvas = document.querySelector('canvas')
const caption = document.querySelector('[aria-live]')
const partsList = document.getElementById('parts')
const [flipButton, undoButton, clearButton, closeButton, previousButton, nextButton] = [
  'flip',
  'undo',
  'clear',
  'close',
  'previous',
  'next',
].map((id) => document.getElementById(id))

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
let explanation
let pressed // where a click on a part may be starting
let hovered = -1 // the part under the pointer
let lastGlow = 0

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

// Between plaque.svg and the plaque
const toMillimeters = ([x, y]) => [
  (x - DRAWING.width / 2) * DRAWING.scale + DRAWING.x,
  (DRAWING.height / 2 - y) * DRAWING.scale,
]
const toDrawing = ([x, y]) => [
  (x - DRAWING.x) / DRAWING.scale + DRAWING.width / 2,
  DRAWING.height / 2 - y / DRAWING.scale,
]

const isOnPlaque = ([x, y]) => Math.abs(x) < HALF[0] && Math.abs(y) < HALF[1]

function isOnMetal([x, y]) {
  const corner = Math.hypot(
    Math.max(Math.abs(x) - HALF[0] + CORNER, 0),
    Math.max(Math.abs(y) - HALF[1] + CORNER, 0),
  )
  const side = Math.abs(x) - HOLES.x
  const slot = Math.hypot(side, Math.max(Math.abs(y - HOLES.bottom) - HOLES.slotHalf, 0))
  return (
    isOnPlaque([x, y]) &&
    corner < CORNER &&
    Math.hypot(side, y - HOLES.top) > HOLES.radius &&
    slot > HOLES.slotRadius
  )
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

// Explanations

function openPart(index) {
  if (isFlipping() || stroke) return
  introduced = true
  if (side) turnOver()
  pressed = undefined
  wakeSound()
  showFrame(explanation.open(index), 1.4)
  onExplain()
}

// Brings the camera in front of a part, above the buttons
function showFrame({ center, half }, duration) {
  const tan = Math.tan(FOV / 2)
  const { clientWidth: width, clientHeight: height } = canvas
  const aspect = width / height
  const free = 1 - BAR / height
  const fit = (halfWidth, halfHeight) => Math.max(halfWidth / (tan * aspect), halfHeight / tan)
  const distance = fit(half[0] * 1.05, (half[1] * 1.05) / free)
  const zoom = fit(HALF[0] * 1.14, HALF[1] * 1.22) / distance
  const y = center[1] - distance * tan * (1 - free)
  moveView({ ...EXPLAIN, zoom, x: center[0], y }, duration, easeInOut)
}

function closeExplanation() {
  if (!explanation.isOpen) return
  explanation.close()
  moveView(WRITE, 1.2, easeInOut)
  onExplain()
}

function showNext() {
  const { index, step } = explanation
  if (step + 1 < SCENES[index].steps.length) explanation.goTo(step + 1)
  else if (index + 1 < SCENES.length) return openPart(index + 1)
  else return closeExplanation()
  onExplain()
}

function showPrevious() {
  const { index, step } = explanation
  if (!step) return openPart(index - 1)
  explanation.goTo(step - 1)
  onExplain()
}

function onExplain() {
  const { isOpen, index, step, text } = explanation
  document.body.classList.toggle('explaining', isOpen)
  caption.textContent = text
  previousButton.disabled = !index && !step
  updateParts()
}

function updateParts() {
  const shown = explanation.isOpen ? explanation.index : hovered
  ;[...partsList.children].forEach((button, i) => {
    button.classList.toggle('shown', i === shown)
    button.setAttribute('aria-pressed', explanation.isOpen && i === shown)
  })
}

function hover(index) {
  if (index === hovered) return
  hovered = index
  lastGlow = 0
  updateParts()
}

function createParts() {
  SCENES.forEach(({ title }, i) => {
    const button = document.createElement('button')
    button.textContent = title
    button.addEventListener('click', () => openPart(i))
    button.addEventListener('pointerenter', () => hover(i))
    button.addEventListener('pointerleave', () => hover(-1))
    partsList.append(button)
  })
}

function wakeSound() {
  scratch ??= new Scratch()
  scratch.context.resume()
}

// The tools that engrave an explanation throw chips, and are heard
function followTools(delta) {
  const { tips } = explanation.pen
  if (!tips.length) return
  travelled += TOOL_SPEED * delta
  for (chipsDue += TOOL_CHIPS * delta; chipsDue > 1; chipsDue--) {
    const [x, y] = tips[Math.floor(Math.random() * tips.length)]
    chips.spawn([x, y, LIFT + HALF[2] * 2], [0, 0])
  }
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

function startStroke(event, point = project(...getPosition(event))) {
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
  if (explanation.isOpen) {
    pressed = { position: getPosition(event) }
    return
  }
  if (isMoving()) {
    introduce(0.6) // a line drawn while the camera moves would be crooked
    return
  }
  if (pointers.size === 2) {
    cancelStroke()
    pressed = undefined
    tilting = false
    startPinch()
    return
  }
  if (pointers.size > 2 || isFlipping()) return
  const point = project(...getPosition(event))
  if (!isOnPlaque(point)) {
    tilting = true
    return
  }
  wakeSound()
  // On a part of the drawing, a click explains it, and a line only starts when the pointer moves
  const part = getPart(point)
  if (part >= 0) pressed = { position: getPosition(event), point, part }
  else startStroke(event)
}

const getPart = (point) => (side || explanation.isVisible ? -1 : findScene(toDrawing(point)))

const hasMoved = (event) => Math.hypot(...subtract(getPosition(event), pressed.position)) > CLICK

function onPointerMove(event) {
  const position = getPosition(event)
  lamp.goalX = (position[0] / canvas.clientWidth) * 2 - 1
  lamp.goalY = 1 - (position[1] / canvas.clientHeight) * 2
  const point = project(...position)
  if (explanation.isOpen) {
    explanation.point(point)
    canvas.style.cursor = 'pointer'
    return
  }
  const canExplain = !stroke && !tilting && !pinch && !isMoving() && event.pointerType !== 'touch'
  hover(canExplain ? getPart(point) : -1)
  canvas.style.cursor = hovered >= 0 ? 'pointer' : ''
  canvas.classList.toggle('engraving', !tilting && isOnPlaque(point))
  const last = pointers.get(event.pointerId)
  if (!last) return
  pointers.set(event.pointerId, position)
  if (isMoving()) return
  if (pressed && hasMoved(event)) {
    startStroke(event, pressed.point)
    pressed = undefined
  }
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    const distance = Math.hypot(...subtract(a, b))
    zoomAt(...scale(add(a, b), 0.5), (pinch.zoom * distance) / pinch.distance, pinch.point)
  } else if (stroke) {
    // One point per frame, like tldraw: the time between points sets the smoothing and the thickness
    engrave(brush.move(point, getPressure(event) ?? brush.pressure))
  } else if (tilting) {
    const [dx, dy] = subtract(position, last)
    view.yaw.to(clamp(view.yaw.value - dx * 0.004, -MAX_YAW, MAX_YAW), 0)
    view.pitch.to(clamp(view.pitch.value - dy * 0.004, 0, MAX_PITCH), 0)
  }
}

function onPointerUp(event) {
  if (!pointers.delete(event.pointerId)) return
  if (pressed && event.type === 'pointerup' && !hasMoved(event)) {
    if (explanation.isOpen) showNext()
    else openPart(pressed.part)
  }
  pressed = undefined
  if (event.type === 'pointercancel') cancelStroke()
  endStroke()
  tilting = false
  pinch = undefined
}

function onWheel(event) {
  event.preventDefault()
  if (stroke || explanation.isOpen || isMoving() || isFlipping()) return
  zoomAt(...getPosition(event), view.zoom.value * Math.exp(-event.deltaY * 0.0015))
}

function onFlip() {
  if (isFlipping() || isMoving() || stroke || explanation.isOpen) return
  turnOver()
}

function turnOver() {
  side = 1 - side
  flip.to(flip.target + Math.PI, 1.3, easeInOut)
  moveView({ zoom: 1, x: 0, y: 0 }, 0.6)
  updateButtons()
}

function undo() {
  if (stroke || explanation.isOpen || !strokes[side].pop()) return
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
  if (!explanation.isOpen) return
  if (event.key === 'Escape') closeExplanation()
  if (event.key === 'ArrowRight') showNext()
  if (event.key === 'ArrowLeft' && !previousButton.disabled) showPrevious()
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
const HEATED_LAYOUT = {
  ...SEGMENT_LAYOUT,
  arrayStride: 28,
  attributes: [...SEGMENT_LAYOUT.attributes, { shaderLocation: 2, offset: 24, format: 'float32' }],
}

function createBuffer(device, data, usage) {
  const buffer = device.createBuffer({ size: data.byteLength, usage, mappedAtCreation: true })
  new Float32Array(buffer.getMappedRange()).set(data)
  buffer.unmap()
  return buffer
}

// Keeps two maps of each side: the grooves, and where the metal has just been cut.
// A third one is for the explanations, engraved again on each frame.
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

  const moving = device.createTexture({
    size: EXPLANATION_SIZE,
    format: 'rg8unorm',
    usage: RENDER_ATTACHMENT | TEXTURE_BINDING,
  })
  const movingView = moving.createView()

  const createPipeline = (entryPoint, format, vertex = 'vertex', buffer = SEGMENT_LAYOUT) => {
    const largest = { operation: 'max', srcFactor: 'one', dstFactor: 'one' }
    return device.createRenderPipeline({
      layout,
      vertex: { module, entryPoint: vertex, buffers: [buffer] },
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
  const movingPipeline = createPipeline('heated', moving.format, 'heatedVertex', HEATED_LAYOUT)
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
  const createMapUniforms = () => {
    const buffer = createBuffer(
      device,
      new Float32Array([HALF[0], HALF[1], 0, 0, RANGE, 0, 0, 0]),
      GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    )
    const entries = [{ binding: 0, resource: { buffer } }]
    return { buffer, bindGroup: device.createBindGroup({ layout: bindGroupLayout, entries }) }
  }
  const { bindGroup } = createMapUniforms()
  const movingUniforms = createMapUniforms()
  let movingBuffer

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
    moving,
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

    // Makes lines shine as if they were new
    heat(side, segments) {
      draw(views[1][side], freshPipeline, segments, 'load')
      cooling[side] = 6 / COOLING
    },

    explain(encoder, { data, count }, { center, half }) {
      if (!movingBuffer || movingBuffer.size < data.byteLength) {
        movingBuffer?.destroy()
        const usage = GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
        movingBuffer = device.createBuffer({ size: data.byteLength, usage })
      }
      device.queue.writeBuffer(movingBuffer, 0, data, 0, count * 7)
      device.queue.writeBuffer(movingUniforms.buffer, 0, new Float32Array([...half, ...center]))
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: movingView, loadOp: 'clear', storeOp: 'store' }],
      })
      pass.setPipeline(movingPipeline)
      pass.setBindGroup(0, movingUniforms.bindGroup)
      pass.setVertexBuffer(0, movingBuffer)
      pass.draw(4, count)
      pass.end()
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

function createScene(device, context, code, { grooves, fresh, moving }) {
  const format = navigator.gpu.getPreferredCanvasFormat()
  context.configure({ device, format, alphaMode: 'opaque' })
  const module = device.createShaderModule({ code })
  const uniforms = device.createBuffer({
    size: 144,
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
      { binding: 4, resource: moving.createView() },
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
    ...[...right, explanation.polish.value],
    ...[...up, height],
    ...[...forward, angle],
    ...[...light, RANGE],
    ...[...HALF, CORNER],
    ...[HOLES.x, HOLES.top, HOLES.radius, HOLES.bottom],
    ...[canvas.width, canvas.height, HOLES.slotRadius, HOLES.slotHalf],
    ...explanation.frame.center,
    ...explanation.frame.half,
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
  const drawing = readDrawing(svg)
  const place = ([ax, ay, ar, bx, by, br]) => [
    ...toMillimeters([ax, ay]),
    ar * DRAWING.scale,
    ...toMillimeters([bx, by]),
    br * DRAWING.scale,
  ]
  engraver = createEngraver(device, engravingCode, Object.values(drawing).flat().map(place))
  explanation = new Explanation(drawing, toMillimeters)
  const parts = SCENES.map((scene) => scene.parts.flatMap((id) => drawing[id]).map(place))
  createParts()
  engraver.redraw(0)
  engraver.redraw(1)
  const drawScene = createScene(device, context, sceneCode, engraver)

  const onResize = () => {
    resize(device.limits.maxTextureDimension2D)
    explanation.setTall(canvas.clientWidth < canvas.clientHeight)
    if (explanation.isOpen) showFrame(explanation.frame, 0)
  }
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
    if (hovered >= 0 && !explanation.isVisible && !side && !stroke && now - lastGlow > GLOW_EVERY) {
      lastGlow = now
      engraver.heat(0, parts[hovered])
    }
    const isExplaining = explanation.isVisible
    if (isExplaining) {
      explanation.update(delta)
      followTools(delta)
    }
    const hadChips = chips.count > 0
    chips.update(delta, LIFT + HALF[2] * 2 + 0.05)
    if (delta) scratch?.update(travelled / delta)
    travelled = 0

    // A still image doesn't need to be drawn again
    const uniforms = getUniforms()
    const key = Array.from(uniforms, (v) => v.toFixed(3)).join()
    if (key !== drawn || engraver.changed || engraver.isCooling || hadChips || isExplaining) {
      drawn = key
      engraver.changed = false
      const encoder = device.createCommandEncoder()
      engraver.cool(encoder, delta)
      if (isExplaining) engraver.explain(encoder, explanation.pen, explanation.frame)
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
  flipButton.addEventListener('click', onFlip)
  undoButton.addEventListener('click', undo)
  clearButton.addEventListener('click', clear)
  closeButton.addEventListener('click', closeExplanation)
  previousButton.addEventListener('click', showPrevious)
  nextButton.addEventListener('click', showNext)
}

start().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
