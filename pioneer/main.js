import { Backdrop } from './backdrop.js'
import { readDrawing } from './drawing.js'
import { createFigure } from './meshes.js'
import { FIGURES, findScene, SCENES } from './scenes.js'
import { Show } from './show.js'
import { Stage } from './stage.js'
import { OrbitControls, PerspectiveCamera } from './three/orbit-controls.js'
import { Tween } from './tween.js'
import { getAxes, getTurn, Turn } from './turn.js'
import { add, clamp, dot, normalize, scale, subtract } from './vector.js'

const radians = (degrees) => (degrees * Math.PI) / 180

// Millimeters. The size and the thickness are the real ones, 9 × 6 × 0.05 inches.
const HALF = [114.3, 76.2, 0.635]
const CORNER = 9
// The top two are round, the bottom two are slots
const HOLES = { x: 108.9, top: 43.6, radius: 2.6, bottom: -42.9, slotRadius: 2.7, slotHalf: 1.7 }
const DRAWING = { width: 3063, height: 2427, scale: 0.0632, x: -1.5 } // plaque.svg
const SURFACE = HALF[2] * 2 // height of the front of the plaque

const MAP_WIDTH = 4096
const SHINE_WIDTH = 1024
const RANGE = 1.6
const GLOW_EVERY = 200 // ms, of the lines under the pointer
const COOLING = 1.1 // per second, how fast they get as dark as the others

const FOV = 26 // degrees
const TAN = Math.tan(radians(FOV) / 2)
const HORIZON = 1e4 // mm, for what the pointer aims at above the horizon
// Degrees, seen from above the plaque
const HOME = { yaw: 0, pitch: 13 }
const FIRST_VIEW = {
  turn: getTurn({ yaw: -37, pitch: 38 }),
  zoom: 1.12,
  x: 0,
  y: 0,
  z: 0,
  lampX: 60,
  lampY: 400,
}
const HOME_VIEW = { turn: getTurn(HOME), zoom: 1, x: 0, y: 0, z: 0, lampX: -190, lampY: 150 }
const SHOW_TIME = 1.3 // seconds on the first view

const CLICK = 4 // px that a pointer can move and still click
const SCENE_LAMP = { lampX: -170, lampY: -190 }
const BAR = 70 // px kept for the buttons under the text of a scene
const MARGIN = 20 // px above a scene, and under the buttons when they are there
const DIM = 0.9 // seconds
const HOME_SKY = SCENES.length // the one of the plaque, after those of the scenes
const SKY_SLIDE = 5.6 / (2 * Math.PI) // heights of the screen per radian, twice a sky in a full turn

const LAMP = { height: 520, reach: 70 } // reach is how far the pointer moves it

const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

const canvas = document.querySelector('canvas')
const caption = document.querySelector('[aria-live]')
const partsList = document.getElementById('parts')
const labels = document.getElementById('labels')
const closeButton = document.getElementById('close')

const { turn: firstTurn, ...firstView } = FIRST_VIEW
const turn = new Turn(firstTurn) // of the camera
const view = Object.fromEntries(Object.entries(firstView).map(([key, v]) => [key, new Tween(v)]))
const camera = new PerspectiveCamera(FOV)
const lamp = { x: 0, y: 0, goalX: 0, goalY: 0 }

let introduced = false // whether the camera has left the first view
let engraver
let show
let controls
let backdrop
const dim = new Tween(0)
let pressed // where a click may be starting
let hovered = -1 // the part under the pointer
let lastGlow = 0

// Camera

const isLying = (index) => index < SCENES.length

// The camera turns around the height of the plaque, as if it stood upright. In the scenes the plaque
// is the ground, and the camera turns around what stands on it.
const UPRIGHT = [0, 1, 0]
const LYING = [0, 0, 1]

function getCamera() {
  const [right, up, back] = getAxes(turn.value)
  const aspect = canvas.width / canvas.height
  return {
    eye: add(getTarget(), scale(back, getFullDistance() / view.zoom.value)),
    right: scale(right, TAN * aspect),
    up: scale(up, TAN),
    forward: scale(back, -1),
    pixel: (2 * TAN) / canvas.height,
  }
}

const getTarget = () => [view.x.value, view.y.value, SURFACE + view.z.value]

// From where the whole plaque fits in the screen, when the zoom is 1
const getFullDistance = () =>
  Math.max((HALF[0] * 1.14 * canvas.height) / (TAN * canvas.width), (HALF[1] * 1.22) / TAN)

// OrbitControls moves the camera of three.js. The view follows it, and moves it for the transitions.
function createControls(axis) {
  controls?.dispose()
  camera.up.set(...axis)
  controls = new OrbitControls(camera, canvas)
  controls.addEventListener('change', readCamera)
  placeCamera()
}

function readCamera() {
  if (!controls.enabled) return
  const { target } = controls
  turn.to(camera.quaternion, 0)
  view.zoom.to(getFullDistance() / camera.position.distanceTo(target), 0)
  view.x.to(target.x, 0)
  view.y.to(target.y, 0)
  view.z.to(target.z - SURFACE, 0)
}

function placeCamera() {
  camera.position.set(...getCamera().eye)
  controls.target.set(...getTarget())
  camera.quaternion.copy(turn.value)
  camera.updateMatrix()
  controls.enabled = !isMoving()
}

const isUnder = () => getCamera().eye[2] < HALF[2]

// Where a point is on the screen, in px
function toScreen(point) {
  const { eye, right, up, forward } = getCamera()
  const v = subtract(point, eye)
  const depth = dot(v, forward)
  const x = dot(v, right) / dot(right, right) / depth
  const y = dot(v, up) / dot(up, up) / depth
  return [((x + 1) / 2) * canvas.clientWidth, ((1 - y) / 2) * canvas.clientHeight]
}

// Where a point of the screen falls on the front of the plaque
function project(x, y) {
  const camera = getCamera()
  const screen = [(x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2]
  const ray = add(camera.forward, scale(camera.right, screen[0]), scale(camera.up, screen[1]))
  const t = (SURFACE - camera.eye[2]) / ray[2]
  const reach = t > 0 ? Math.min(t, HORIZON) : HORIZON
  return add(camera.eye, scale(ray, reach)).slice(0, 2)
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

const isMoving = () => !introduced || turn.isMoving

function moveView({ turn: goal, ...rest }, duration, ease) {
  turn.to(goal, duration, ease)
  for (const key in rest) view[key].to(rest[key], duration, ease)
}

function introduce(duration) {
  introduced = true
  moveView(HOME_VIEW, duration, easeInOut)
}

// Scenes

function openPart(index) {
  if (index === show.index) return
  introduced = true
  if (!show.isOpen) createControls(LYING)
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
  const goal = getTurn(SCENES[show.index].view)
  const down = (distance * TAN * (below - above)) / canvas.clientHeight
  const [, up] = getAxes(goal)
  const center = subtract([...toMillimeters([x, y]), z], scale(up, down))
  moveView(
    { ...SCENE_LAMP, turn: goal, zoom, x: center[0], y: center[1], z: center[2] },
    duration,
    easeInOut,
  )
}

function closeScene() {
  if (!show.isOpen) return
  show.close()
  createControls(UPRIGHT)
  backdrop.show(HOME_SKY)
  dim.to(0, DIM)
  moveView(HOME_VIEW, 1.2, easeInOut)
  onShow()
}

function onShow() {
  document.body.classList.toggle('showing', show.isOpen)
  const [title, text] = caption.children
  title.textContent = show.isOpen ? SCENES[show.index].title : ''
  text.textContent = show.isOpen ? SCENES[show.index].text : ''
  canvas.style.cursor = ''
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

// Pointer

const getPosition = ({ clientX, clientY }) => [clientX, clientY]

// A click opens a part. OrbitControls listens to the same events, and turns the camera on a drag.
function onPointerDown(event) {
  const isClick = event.isPrimary && event.button === 0
  pressed = isClick ? getPosition(event) : undefined
  if (!introduced) introduce(0.6)
}

// The part of the drawing at a position of the screen, or -1
function getPart(position) {
  const point = project(...position)
  return isUnder() || !isOnPlaque(point) ? -1 : findScene(toDrawing(point))
}

const hasMoved = (event) => Math.hypot(...subtract(getPosition(event), pressed)) > CLICK

function onPointerMove(event) {
  const position = getPosition(event)
  lamp.goalX = (position[0] / canvas.clientWidth) * 2 - 1
  lamp.goalY = 1 - (position[1] / canvas.clientHeight) * 2
  if (pressed && hasMoved(event)) pressed = undefined
  if (event.buttons) {
    hover(-1)
    return
  }
  if (show.isOpen) {
    show.point(position)
    return
  }
  hover(isMoving() || show.isVisible ? -1 : getPart(position))
  canvas.style.cursor = hovered >= 0 ? 'pointer' : ''
}

// Beside the parts, a click in a scene goes back to the plaque
function onPointerUp(event) {
  if (!pressed || !event.isPrimary) return
  pressed = undefined
  const part = getPart(getPosition(event))
  if (part >= 0) openPart(part)
  else closeScene()
}

function onKeyDown(event) {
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

// Keeps two maps of the front: the grooves, and where they shine.
function createEngraver(device, code) {
  const module = device.createShaderModule({ code })
  const { RENDER_ATTACHMENT, TEXTURE_BINDING } = GPUTextureUsage
  const createMap = (width, format) =>
    device.createTexture({
      size: [width, Math.round((width * HALF[1]) / HALF[0])],
      format,
      usage: RENDER_ATTACHMENT | TEXTURE_BINDING,
    })
  const grooves = createMap(MAP_WIDTH, 'r8unorm')
  const shine = createMap(SHINE_WIDTH, 'r16float')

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
  const shinePipeline = createPipeline('shine', shine.format)
  const scaled = { operation: 'add', srcFactor: 'zero', dstFactor: 'constant' }
  const fadePipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'everywhere' },
    fragment: {
      module,
      entryPoint: 'fade',
      targets: [{ format: shine.format, blend: { color: scaled, alpha: scaled } }],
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

  let cooling = 0 // seconds left

  function draw(map, pipeline, segments) {
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: map.createView(), loadOp: 'load', storeOp: 'store' }],
    })
    const buffer = createBuffer(device, new Float32Array(segments.flat()), GPUBufferUsage.VERTEX)
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.setVertexBuffer(0, buffer)
    pass.draw(4, segments.length)
    pass.end()
    device.queue.submit([encoder.finish()])
    buffer.destroy()
  }

  return {
    grooves,
    shine,
    get isCooling() {
      return cooling > 0
    },

    engrave(segments) {
      draw(grooves, groovePipeline, segments)
    },

    // Makes lines shine as if they were just cut
    heat(segments) {
      draw(shine, shinePipeline, segments)
      cooling = 6 / COOLING
    },

    cool(encoder, delta) {
      if (cooling <= 0) return
      cooling -= delta
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: shine.createView(), loadOp: 'load', storeOp: 'store' }],
      })
      pass.setPipeline(fadePipeline)
      const rest = Math.exp(-delta * COOLING)
      pass.setBlendConstant([rest, rest, rest, rest])
      pass.draw(3)
      pass.end()
    },
  }
}

function createScene(device, context, code, { grooves, shine }, stage, backdrop) {
  const format = navigator.gpu.getPreferredCanvasFormat()
  context.configure({ device, format, alphaMode: 'opaque' })
  const module = device.createShaderModule({ code })
  const uniforms = device.createBuffer({
    size: 160,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertex' },
    fragment: { module, entryPoint: 'fragment', targets: [{ format }] },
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
        { binding: 3, resource: shine.createView() },
        { binding: 4, resource: stage.image.createView() },
        { binding: 5, resource: stage.mirror.createView() },
        { binding: 6, resource: stage.shadow.createView() },
        { binding: 7, resource: backdrop.texture.createView() },
        { binding: 8, resource: mirrored },
      ],
    })
  let bindGroup
  let image // of the bind group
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
    pass.end()
  }
}

const getLight = () => [
  view.lampX.value + lamp.x * LAMP.reach,
  view.lampY.value + lamp.y * LAMP.reach,
  LAMP.height,
]

// The skies are far: they slide when the camera turns, less than real ones would. Each one is in
// place for the view of its scene, and both slide together during a fade.
function getSkyShift(index) {
  const [x, y, z] = getAxes(turn.value)[2]
  const { yaw, pitch } = isLying(index) ? SCENES[index].view : HOME
  const [yawNow, pitchNow] = isLying(index)
    ? [Math.atan2(x, -y), Math.acos(clamp(z, -1, 1))]
    : [Math.atan2(x, z), -Math.asin(clamp(y, -1, 1))]
  return [(radians(yaw) - yawNow) * SKY_SLIDE, (pitchNow - radians(pitch)) * SKY_SLIDE]
}

function getUniforms() {
  const { eye, right, up, forward, pixel } = getCamera()
  return new Float32Array([
    ...[...eye, pixel],
    ...[...right, dim.value],
    ...[...up, 0],
    ...[...forward, 0],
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
  engraver = createEngraver(device, engravingCode)
  engraver.engrave(Object.values(drawing).flat().map(place))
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
  backdrop = new Backdrop(device, backdropCode, HOME_SKY)
  const drawScene = createScene(device, context, sceneCode, engraver, stage, backdrop)

  const onResize = () => {
    resize(device.limits.maxTextureDimension2D)
    if (show.isOpen) frameScene(0)
  }
  onResize()
  new ResizeObserver(onResize).observe(canvas)
  createControls(UPRIGHT)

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
    turn.update(delta)
    dim.update(delta)
    placeCamera()
    backdrop.update(delta)
    const amount = 1 - Math.exp(-delta * 4)
    lamp.x += (lamp.goalX - lamp.x) * amount
    lamp.y += (lamp.goalY - lamp.y) * amount
    // The lines of a part shine under the pointer, and under its scene
    const glowing = show.isOpen ? show.index : show.isVisible ? -1 : hovered
    if (glowing >= 0 && now - lastGlow > GLOW_EVERY) {
      lastGlow = now
      engraver.heat(parts[glowing])
    }
    const isShowing = show.isVisible || dim.value > 0
    if (show.isVisible) updateShow(delta)
    // A still image doesn't need to be drawn again
    const uniforms = getUniforms()
    const key = Array.from(uniforms, (v) => v.toFixed(3)).join()
    if (key !== drawn || engraver.isCooling || isShowing) {
      drawn = key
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

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  window.addEventListener('keydown', onKeyDown)
  closeButton.addEventListener('click', closeScene)
}

start().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
