import { Backdrop } from './backdrop.js'
import { Brush } from './brush.js'
import { Chips } from './chips.js'
import { readDrawing, strokeEnd, strokeSegments, wholeStroke } from './drawing.js'
import { createFigure } from './meshes.js'
import { FIGURES, findScene, SCENES } from './scenes.js'
import { Show } from './show.js'
import { Scratch } from './sound.js'
import { Stage } from './stage.js'
import { OrbitControls, PerspectiveCamera } from './three/orbit-controls.js'
import { Tween } from './tween.js'
import { add, clamp, dot, normalize, scale, subtract } from './vector.js'

const radians = (degrees) => (degrees * Math.PI) / 180

// Millimeters. The size and the thickness are the real ones, 9 × 6 × 0.05 inches.
const HALF = [114.3, 76.2, 0.635]
const CORNER = 9
// The top two are round, the bottom two are slots
const HOLES = { x: 108.9, top: 43.6, radius: 2.6, bottom: -42.9, slotRadius: 2.7, slotHalf: 1.7 }
const DRAWING = { width: 3063, height: 2427, scale: 0.0632, x: -1.5 } // plaque.svg
const SURFACE = HALF[2] * 2 // height of the front of the plaque
const FLIP_LIFT = 135

const MAP_WIDTH = 4096
const FRESH_WIDTH = 1024
const RANGE = 1.6
const GLOW_EVERY = 200 // ms, of the lines under the pointer
const COOLING = 1.1 // per second, how fast a new cut gets as dark as the others

const CHIPS = 1.6 // per mm

const FOV = 26 // degrees
const TAN = Math.tan(radians(FOV) / 2)
const HORIZON = 1e4 // mm, for what the pointer aims at above the horizon
const SHOW = {
  yaw: radians(-37),
  pitch: radians(38),
  zoom: 1.12,
  x: 0,
  y: 0,
  z: 0,
  lampX: 60,
  lampY: 400,
}
const WRITE = { yaw: 0, pitch: radians(13), zoom: 1, x: 0, y: 0, z: 0, lampX: -190, lampY: 150 }
const SHOW_TIME = 1.3 // seconds on the first view

const CLICK = 4 // px that a pointer can move and still click
const SCENE_LAMP = { lampX: -170, lampY: -190 }
const BAR = 70 // px kept for the buttons under the text of a scene
const MARGIN = 20 // px above a scene, and under the buttons when they are there
const DIM = 0.9 // seconds
const HOME_SKY = SCENES.length // the one of the plaque, after those of the scenes
const SKY_SLIDE = 5.6 / (2 * Math.PI) // heights of the screen per radian, twice a sky in a full turn

const LAMP = { height: 520, reach: 70 } // reach is how far the pointer moves it
const STORAGE = 'pioneer'

const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

const canvas = document.querySelector('canvas')
const caption = document.querySelector('[aria-live]')
const partsList = document.getElementById('parts')
const labels = document.getElementById('labels')
const [flipButton, undoButton, clearButton, closeButton] = ['flip', 'undo', 'clear', 'close'].map(
  (id) => document.getElementById(id),
)

// The strokes of the visitor on each side: lists of [x, y, radius], as read from that side
const strokes = loadStrokes()

const view = Object.fromEntries(Object.entries(SHOW).map(([key, v]) => [key, new Tween(v)]))
const VIEW_KEYS = ['yaw', 'pitch', 'zoom', 'x', 'y', 'z'] // the lamp apart
const flip = new Tween(0)
const pointers = new Map()
const camera = new PerspectiveCamera(FOV)
camera.up.set(0, 0, 1)
const lamp = { x: 0, y: 0, goalX: 0, goalY: 0 }
const chips = new Chips()

let introduced = false // whether the camera has left the first view
let side = 0 // that faces up
let seen = 0 // the side that the camera sees, the other one from under the plaque
let stroke // being drawn
let brush
let travelled = 0 // by the tool, since the last frame
let chipsDue = 0
let scratch
let engraver
let show
let controls
let backdrop
const dim = new Tween(0)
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
  undoButton.disabled = clearButton.disabled = !strokes[seen].length
}

// Camera

function getCamera() {
  const [yaw, pitch] = [view.yaw.value, view.pitch.value]
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
  const back = [sy * sp, -cy * sp, cp]
  const aspect = canvas.width / canvas.height
  return {
    eye: add(getTarget(), scale(back, getFullDistance() / view.zoom.value)),
    right: scale([cy, sy, 0], TAN * aspect),
    up: scale([-sy * cp, cy * cp, sp], TAN),
    forward: scale(back, -1),
    pixel: (2 * TAN) / canvas.height,
  }
}

const getTarget = () => [view.x.value, view.y.value, SURFACE + view.z.value]

// From where the whole plaque fits in the screen, when the zoom is 1
const getFullDistance = () =>
  Math.max((HALF[0] * 1.14 * canvas.height) / (TAN * canvas.width), (HALF[1] * 1.22) / TAN)

// OrbitControls moves the camera of three.js. The view follows it, and moves it for the transitions.
function createControls() {
  camera.position.set(...getCamera().eye)
  controls = new OrbitControls(camera, canvas)
  controls.addEventListener('start', () => {
    introduced = true
    for (const key of VIEW_KEYS) view[key].to(view[key].value, 0)
  })
  controls.addEventListener('change', readCamera)
}

function readCamera() {
  const [x, y, z] = camera.position.clone().sub(controls.target)
  const distance = Math.hypot(x, y, z)
  const { target } = controls
  const values = {
    yaw: Math.atan2(x, -y),
    pitch: Math.acos(z / distance),
    zoom: getFullDistance() / distance,
    x: target.x,
    y: target.y,
    z: target.z - SURFACE,
  }
  for (const key of VIEW_KEYS) view[key].to(values[key], 0)
}

function placeCamera() {
  camera.position.set(...getCamera().eye)
  controls.target.set(...getTarget())
  camera.lookAt(controls.target)
  camera.updateMatrix()
  controls.enabled = show.isOpen || !(isMoving() || isFlipping())
}

const isUnder = () => getCamera().eye[2] < HALF[2]

function updateSeen() {
  const next = isUnder() ? 1 - side : side
  if (next === seen) return
  seen = next
  updateButtons()
}

// Where a point is on the screen, in px
function toScreen(point) {
  const { eye, right, up, forward } = getCamera()
  const v = subtract(point, eye)
  const depth = dot(v, forward)
  const x = dot(v, right) / dot(right, right) / depth
  const y = dot(v, up) / dot(up, up) / depth
  return [((x + 1) / 2) * canvas.clientWidth, ((1 - y) / 2) * canvas.clientHeight]
}

// Where a point of the screen falls on the plane of the plaque, as read from the side it shows
function project(x, y) {
  const camera = getCamera()
  const screen = [(x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2]
  const ray = add(camera.forward, scale(camera.right, screen[0]), scale(camera.up, screen[1]))
  const under = isUnder()
  const t = ((under ? 0 : SURFACE) - camera.eye[2]) / ray[2]
  const reach = t > 0 ? Math.min(t, HORIZON) : HORIZON
  const point = add(camera.eye, scale(ray, reach))
  return [under ? -point[0] : point[0], point[1]]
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
  // By the shortest way around
  if ('yaw' in goal) {
    const turns = Math.round((view.yaw.value - goal.yaw) / (2 * Math.PI))
    view.yaw.to(view.yaw.value - turns * 2 * Math.PI, 0)
  }
  for (const key in goal) view[key].to(goal[key], duration, ease)
}

function introduce(duration) {
  introduced = true
  moveView(WRITE, duration, easeInOut)
}

// Scenes

function openPart(index) {
  if (isFlipping() || stroke || index === show.index) return
  introduced = true
  if (side) turnOver()
  pressed = undefined
  backdrop.show(index)
  show.open(index)
  dim.to(1, DIM)
  onShow()
  frameScene(1.5)
}

// Brings the camera around what a scene shows, above the text
function frameScene(duration) {
  const { x, y, z, width, height } = SCENES[show.index].view
  const aspect = canvas.clientWidth / canvas.clientHeight
  const list = partsList.getBoundingClientRect()
  const above = MARGIN + (list.top < canvas.clientHeight / 2 ? list.bottom : 0)
  const below = BAR + caption.offsetHeight
  const free = 1 - (above + below) / canvas.clientHeight
  const distance = Math.max(width / 2 / (TAN * aspect), height / 2 / free / TAN)
  const zoom = getFullDistance() / distance
  const goal = getAngles(SCENES[show.index])
  const down = (distance * TAN * (below - above)) / canvas.clientHeight
  const [centerX, centerY] = toMillimeters([x, y])
  moveView(
    {
      ...SCENE_LAMP,
      ...goal,
      zoom,
      x: centerX + Math.sin(goal.yaw) * Math.cos(goal.pitch) * down,
      y: centerY - Math.cos(goal.yaw) * Math.cos(goal.pitch) * down,
      z: z - Math.sin(goal.pitch) * down,
    },
    duration,
    easeInOut,
  )
}

function closeScene() {
  if (!show.isOpen) return
  show.close()
  backdrop.show(HOME_SKY)
  dim.to(0, DIM)
  moveView(WRITE, 1.2, easeInOut)
  onShow()
}

function onShow() {
  document.body.classList.toggle('showing', show.isOpen)
  const [title, text] = caption.children
  title.textContent = show.isOpen ? SCENES[show.index].title : ''
  text.textContent = show.isOpen ? SCENES[show.index].text : ''
  canvas.style.cursor = ''
  canvas.classList.remove('engraving')
  updateParts()
}

function updateParts() {
  const shown = show.isOpen ? show.index : hovered
  ;[...partsList.children].forEach((button, i) => {
    button.classList.toggle('shown', i === shown)
    button.setAttribute('aria-pressed', show.isOpen && i === shown)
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

// Pointer

const getPosition = ({ clientX, clientY }) => [clientX, clientY]

const getPressure = ({ pointerType, pressure }) =>
  pointerType === 'pen' && pressure > 0 ? pressure : undefined

function engrave(point) {
  if (!point) return
  const last = stroke.at(-1)
  stroke.push(point.map((v) => Math.round(v * 1000) / 1000))
  engraver.engrave(seen, strokeSegments(stroke, stroke.length - 1))
  if (!last || isUnder() || !isOnMetal(point)) return
  const distance = Math.hypot(point[0] - last[0], point[1] - last[1])
  if (!distance) return
  travelled += distance
  const direction = [(point[0] - last[0]) / distance, (point[1] - last[1]) / distance]
  for (chipsDue += distance * CHIPS; chipsDue > 1; chipsDue--)
    chips.spawn([point[0], point[1], SURFACE], direction)
}

function startStroke(event, point = project(...getPosition(event))) {
  brush = new Brush(point, getPressure(event))
  stroke = []
  controls.enableZoom = false
  engrave([...point, brush.radius])
}

function endStroke() {
  if (!stroke) return
  engrave(brush.end())
  engraver.engrave(seen, strokeEnd(stroke))
  strokes[seen].push(stroke)
  stroke = undefined
  controls.enableZoom = true
  saveStrokes()
  updateButtons()
}

// A second finger means that the first one was not drawing
function cancelStroke() {
  if (!stroke) return
  stroke = undefined
  controls.enableZoom = true
  engraver.redraw(seen)
}

// OrbitControls listens to the same events, after these. It gets what doesn't draw.
function onPointerDown(event) {
  if (event.button !== 0) return
  canvas.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, getPosition(event))
  if (show.isOpen) {
    pressed = pointers.size === 1 ? { position: getPosition(event) } : undefined
    return
  }
  if (isMoving()) {
    introduce(0.6) // a line drawn while the camera moves would be crooked
    return
  }
  if (pointers.size > 1) {
    cancelStroke()
    pressed = undefined
    return
  }
  const point = project(...getPosition(event))
  const isPanning = event.ctrlKey || event.metaKey || event.shiftKey
  if (isFlipping() || isPanning || !isOnPlaque(point)) return
  controls.enableRotate = false
  wakeSound()
  // On a part of the drawing, a click explains it, and a line only starts when the pointer moves
  const part = getPart(point)
  if (part >= 0) pressed = { position: getPosition(event), point, part }
  else startStroke(event)
}

const getPart = (point) => (seen || show.isVisible ? -1 : findScene(toDrawing(point)))

const hasMoved = (event) => Math.hypot(...subtract(getPosition(event), pressed.position)) > CLICK

function onPointerMove(event) {
  const position = getPosition(event)
  lamp.goalX = (position[0] / canvas.clientWidth) * 2 - 1
  lamp.goalY = 1 - (position[1] / canvas.clientHeight) * 2
  const isDown = pointers.has(event.pointerId)
  if (isDown) pointers.set(event.pointerId, position)
  if (show.isOpen) {
    if (!isDown) show.point(position)
    else if (pressed && hasMoved(event)) pressed = undefined
    return
  }
  const point = project(...position)
  const canExplain = !isDown && !isMoving() && event.pointerType !== 'touch'
  hover(canExplain ? getPart(point) : -1)
  canvas.style.cursor = hovered >= 0 ? 'pointer' : ''
  canvas.classList.toggle('engraving', isOnPlaque(point) && (!isDown || !controls.enableRotate))
  if (isMoving()) return
  if (pressed && hasMoved(event)) {
    startStroke(event, pressed.point)
    pressed = undefined
  }
  // One point per frame, like tldraw: the time between points sets the smoothing and the thickness
  if (stroke) engrave(brush.move(point, getPressure(event) ?? brush.pressure))
}

// Another part opens its scene. The rest goes back to the plaque.
function clickInScene(position) {
  const point = project(...position)
  const part = !seen && isOnPlaque(point) ? findScene(toDrawing(point)) : -1
  if (part < 0) closeScene()
  else openPart(part)
}

function onPointerUp(event) {
  if (!pointers.delete(event.pointerId)) return
  if (pressed && event.type === 'pointerup' && !hasMoved(event)) {
    if (show.isOpen) clickInScene(getPosition(event))
    else openPart(pressed.part)
  }
  pressed = undefined
  if (event.type === 'pointercancel') cancelStroke()
  endStroke()
  if (!pointers.size) controls.enableRotate = true
}

function onFlip() {
  if (isFlipping() || isMoving() || stroke || show.isOpen) return
  // From under the plaque, the camera only has to come back for the other side
  if (isUnder()) moveView(WRITE, 1.3, easeInOut)
  else turnOver()
}

function turnOver() {
  side = 1 - side
  flip.to(flip.target + Math.PI, 1.3, easeInOut)
  moveView(WRITE, 1.3, easeInOut)
}

function undo() {
  if (stroke || show.isOpen || !strokes[seen].pop()) return
  engraver.redraw(seen)
  saveStrokes()
  updateButtons()
}

function clear() {
  if (stroke) return
  strokes[seen] = []
  engraver.redraw(seen)
  saveStrokes()
  updateButtons()
}

function onKeyDown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    undo()
  }
  if (!show.isOpen) return
  if (event.key === 'Escape') closeScene()
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
  if (step) openPart((show.index + step + SCENES.length) % SCENES.length)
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

    // Makes lines shine as if they were new
    heat(side, segments) {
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

function createScene(device, context, code, { grooves, fresh }, stage, backdrop) {
  const format = navigator.gpu.getPreferredCanvasFormat()
  context.configure({ device, format, alphaMode: 'opaque' })
  const module = device.createShaderModule({ code })
  const uniforms = device.createBuffer({
    size: 160,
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
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  const mirrored = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'mirror-repeat',
    addressModeV: 'mirror-repeat',
  })
  const createBindGroup = () =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniforms } },
        { binding: 1, resource: sampler },
        { binding: 2, resource: grooves.createView() },
        { binding: 3, resource: fresh.createView() },
        { binding: 4, resource: stage.image.createView() },
        { binding: 5, resource: stage.mirror.createView() },
        { binding: 6, resource: stage.shadow.createView() },
        { binding: 7, resource: backdrop.texture.createView() },
        { binding: 8, resource: mirrored },
      ],
    })
  let bindGroup
  let image // of the bind group
  const chipBindGroup = device.createBindGroup({
    layout: chipPipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: uniforms } }],
  })

  return (encoder, data) => {
    device.queue.writeBuffer(uniforms, 0, data)
    if (image !== stage.image) {
      image = stage.image
      bindGroup = createBindGroup()
    }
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

const getLight = () => [
  view.lampX.value + lamp.x * LAMP.reach,
  view.lampY.value + lamp.y * LAMP.reach,
  LAMP.height,
]

const getAngles = ({ view: { yaw, pitch } }) => ({ yaw: radians(yaw), pitch: radians(pitch) })

// The skies are far: they slide when the camera turns, less than real ones would. Each one is in
// place for the view of its scene, and both slide together during a fade.
function getSkyShift(index) {
  const { yaw, pitch } = index === HOME_SKY ? WRITE : getAngles(SCENES[index])
  return [(yaw - view.yaw.value) * SKY_SLIDE, (view.pitch.value - pitch) * SKY_SLIDE]
}

function getUniforms() {
  const { eye, right, up, forward, pixel } = getCamera()
  const angle = flip.value % (2 * Math.PI)
  const height = HALF[2] + Math.abs(Math.sin(angle)) * FLIP_LIFT
  return new Float32Array([
    ...[...eye, pixel],
    ...[...right, dim.value],
    ...[...up, height],
    ...[...forward, angle],
    ...[...getLight(), RANGE],
    ...[...HALF, CORNER],
    ...[HOLES.x, HOLES.top, HOLES.radius, HOLES.bottom],
    ...[canvas.width, canvas.height, HOLES.slotRadius, HOLES.slotHalf],
    ...backdrop.layers.flatMap(getSkyShift),
    ...[backdrop.blend.value, 0, 0, 0],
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
  const [device, svg, engravingCode, sceneCode, vizCode, backdropCode] = await Promise.all([
    adapter.requestDevice(),
    loadText('./plaque.svg'),
    loadText('./engraving.wgsl'),
    loadText('./scene.wgsl'),
    loadText('./viz.wgsl'),
    loadText('./backdrop.wgsl'),
  ])
  const drawing = readDrawing(svg)
  const place = ([ax, ay, ar, bx, by, br]) => [
    ...toMillimeters([ax, ay]),
    ar * DRAWING.scale,
    ...toMillimeters([bx, by]),
    br * DRAWING.scale,
  ]
  engraver = createEngraver(device, engravingCode, Object.values(drawing).flat().map(place))
  const figures = Object.fromEntries(
    Object.entries(FIGURES).map(([name, options]) => [name, createFigure(drawing[name], options)]),
  )
  const meshes = Object.entries(figures).map(([name, { mesh }]) => [name, mesh])
  const stage = new Stage(device, vizCode, Object.fromEntries(meshes), SURFACE)
  show = new Show(stage, labels, {
    drawing,
    figures,
    toMillimeters,
    scale: DRAWING.scale,
    top: SURFACE,
  })
  const parts = SCENES.map((scene) => scene.parts.flatMap((id) => drawing[id]).map(place))
  createParts()
  engraver.redraw(0)
  engraver.redraw(1)
  backdrop = new Backdrop(device, backdropCode, HOME_SKY)
  const drawScene = createScene(device, context, sceneCode, engraver, stage, backdrop)

  const onResize = () => {
    resize(device.limits.maxTextureDimension2D)
    if (show.isOpen) frameScene(0)
  }
  onResize()
  new ResizeObserver(onResize).observe(canvas)
  updateButtons()
  canvas.addEventListener('pointerdown', onPointerDown)
  createControls()

  let last = performance.now()
  let drawn = ''
  let shown = 0
  function updateShow(delta) {
    const { right, up, forward } = getCamera()
    show.update(delta, {
      right: normalize(right),
      up: normalize(up),
      toEye: scale(forward, -1),
      project: toScreen,
      size: [canvas.clientWidth, canvas.clientHeight],
    })
  }

  function frame(now) {
    const delta = Math.min((now - last) / 1000, 0.05)
    last = now
    shown += delta
    if (!introduced && shown > SHOW_TIME) introduce(2.2)
    for (const tween of Object.values(view)) tween.update(delta)
    flip.update(delta)
    dim.update(delta)
    placeCamera()
    updateSeen()
    backdrop.update(delta)
    const amount = 1 - Math.exp(-delta * 4)
    lamp.x += (lamp.goalX - lamp.x) * amount
    lamp.y += (lamp.goalY - lamp.y) * amount
    // The lines of a part shine under the pointer, and under its scene
    const glowing = show.isOpen ? show.index : show.isVisible || seen || stroke ? -1 : hovered
    if (glowing >= 0 && now - lastGlow > GLOW_EVERY) {
      lastGlow = now
      engraver.heat(0, parts[glowing])
    }
    const isShowing = show.isVisible || dim.value > 0
    if (show.isVisible) updateShow(delta)
    const hadChips = chips.count > 0
    chips.update(delta, SURFACE + 0.05)
    if (delta) scratch?.update(travelled / delta)
    travelled = 0

    // A still image doesn't need to be drawn again
    const uniforms = getUniforms()
    const key = Array.from(uniforms, (v) => v.toFixed(3)).join()
    if (key !== drawn || engraver.changed || engraver.isCooling || hadChips || isShowing) {
      drawn = key
      engraver.changed = false
      const encoder = device.createCommandEncoder()
      engraver.cool(encoder, delta)
      if (isShowing) {
        stage.resize(canvas.width, canvas.height)
        stage.render(encoder, { ...getCamera(), light: getLight(), half: HALF, time: now / 1000 })
      }
      drawScene(encoder, uniforms)
      device.queue.submit([encoder.finish()])
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  await device.queue.onSubmittedWorkDone()
  document.body.classList.add('ready')

  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
  window.addEventListener('keydown', onKeyDown)
  flipButton.addEventListener('click', onFlip)
  undoButton.addEventListener('click', undo)
  clearButton.addEventListener('click', clear)
  closeButton.addEventListener('click', closeScene)
}

start().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
