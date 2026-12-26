import { COLUMN, layers, MARGIN as INSET, ROW, updateDisplay, VOLUME } from './display.js'
import { World } from './physics.js'
import { createSolid } from './solids.js'
import { createSound } from './sound.js'
import { Tween } from './tween.js'

const SAMPLES = 4
const PICTURE = 'rgba16float' // colours of the tape go under 0 and over 1
const FLOATS_PER_VERTEX = 6

const FOV = (40 * Math.PI) / 180
const DISTANCE = 10 // from the camera to the headline
const NEAR = 0.1
const FAR = 100

// Still hosted by the original
const HEADLINE = 'https://2021.basement.studio/images/textures/hero.png'
const HEADLINE_WIDTH = 6 / (2 * Math.tan(FOV / 2) * DISTANCE) // over the width of the screen
const TILT = 0.1 // radians, when the pointer is on a side
const TILT_EASING = 4 // per second

// Solids float on two layers, in front of the headline (1) and behind it (-1), and stay on theirs
const SOLIDS = [
  ['box', 1],
  ['icosahedron', -1],
  ['octahedron', 1],
  ['tetrahedron', -1],
  ['triangularPrism', 1],
  ['hexagonalPrism', -1],
  ['dodecahedron', 1],
  ['pyramid', -1],
  ['cuboctahedron', -1],
]
const SMALL = { below: 768, size: 0.65, count: 6 } // only the first ones
const LAYER = { from: 0.25, to: 3.75 }
const MARGIN = 0.75 // between the walls and the sides of the screen
const LINE = 1 // half the width of an edge, in CSS pixels

// The tape, in good condition and when it skips
const REST = { wave: 0.7, jitter: 0.15, speed: 0.08, roll: 0, wear: 1, color: 1.2 }
const GLITCH = { wave: 30, jitter: 30, speed: 0.5, roll: 5, wear: 8, color: 1.6 }
const PITCH = 2.5 // height of a line, in CSS pixels
const SCANLINES = 0.28
const NOISE = 0.11
const GLOW = 0.25
const HIT = { from: 3, to: 12, fade: 5 } // speeds that shake the tape a little and a lot, then per second
// The tracking is lost now and then, in a band that goes up: seconds between two, to cross the screen
const BAND = { every: [9, 18], duration: 4.5, from: 1.2, to: -0.2 }
const RING = { from: 0.6, to: 9, pause: 0.07 } // speeds that ring a little and a lot, seconds between two
const DROPOUTS = 2 // heard per second, when the tape doesn't skip
const INTRO = 4 // seconds
const HICCUP = { amount: 0.35, duration: 1.2 } // on a click

const easeInQuint = (t) => t ** 5
const easeOutQuint = (t) => 1 - (1 - t) ** 5
const canvas = document.querySelector('canvas')
const cursor = document.querySelector('.cursor')
const controls = document.querySelector('.sound')
const button = controls.querySelector('button')
const slider = controls.querySelector('input')
const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

const isLocal = /(^|\.)local(host)?$|^127\.0\.0\.1$/.test(location.hostname)
const random = ([min, max]) => min + Math.random() * (max - min)

const sound = createSound(slider.valueAsNumber)
const glitch = new Tween(0)
const band = { wait: random(BAND.every), y: BAND.from }
let skipping = 0 // seconds left
const impact = { y: 0, strength: 0 }
const tilt = { x: 0, y: 0, targetX: 0, targetY: 0 }

// What the camera sees, in the plane of the headline
const view = {
  height: 2 * Math.tan(FOV / 2) * DISTANCE,
  get width() {
    return (this.height * canvas.clientWidth) / canvas.clientHeight
  },
}

const world = new World({
  getWalls: (layer) => [
    { normal: [1, 0, 0], distance: view.width / 2 - MARGIN },
    { normal: [-1, 0, 0], distance: view.width / 2 - MARGIN },
    { normal: [0, 1, 0], distance: view.height / 2 - MARGIN },
    { normal: [0, -1, 0], distance: view.height / 2 - MARGIN },
    { normal: [0, 0, layer], distance: LAYER.to },
    { normal: [0, 0, -layer], distance: -LAYER.from },
  ],
  project: (point, depth) => point.map((v) => (v * (DISTANCE - depth)) / DISTANCE),
  onHit,
})

function addSolids() {
  const isSmall = window.innerWidth <= SMALL.below
  const size = isSmall ? SMALL.size : 1
  const solids = isSmall ? SOLIDS.slice(0, SMALL.count) : SOLIDS
  const room = [view.width - 2 * MARGIN, view.height - 2 * MARGIN]
  const isWide = room[0] > room[1]
  for (const layer of [-1, 1]) {
    const names = solids.filter((solid) => solid[1] === layer).map(([name]) => name)
    // Spread along the longest side of the screen, so that none starts inside another
    const places = names.map((_, i) => (i + 0.5) / names.length - 0.5)
    places.sort(() => Math.random() - 0.5)
    names.forEach((name, i) => {
      const along = places[i] * Math.max(...room)
      const across = (Math.random() - 0.5) * Math.max(Math.min(...room) - 2 * size, 0)
      const z = (layer * (LAYER.from + LAYER.to)) / 2
      const position = isWide ? [along, across, z] : [across, along, z]
      const body = world.add(createSolid(name, size), layer, position)
      body.name = name
      body.rang = 0 // when
    })
  }
}

function onHit(point, speed, ...bodies) {
  shake(point, speed)
  const strength = Math.min((speed - RING.from) / (RING.to - RING.from), 1)
  if (strength <= 0) return
  for (const body of bodies) {
    // Pushing goes on for a while, it's not many hits
    const now = performance.now() / 1000
    const isNew = now - body.rang > RING.pause
    body.rang = now
    if (isNew) sound.hit(body.name, strength, (point[0] / view.width) * 2)
  }
}

// A hit shakes the lines around it, unless they already shake more
function shake([, y, z], speed) {
  const strength = Math.min((speed - HIT.from) / (HIT.to - HIT.from), 1)
  if (isCalm || strength <= impact.strength) return
  impact.y = 0.5 - (y * DISTANCE) / (DISTANCE - z) / view.height
  impact.strength = strength
}

function onPointerMove(event) {
  const x = (event.clientX / window.innerWidth) * 2 - 1
  const y = 1 - (event.clientY / window.innerHeight) * 2
  world.movePointer([(x * view.width) / 2, (y * view.height) / 2])
  tilt.targetX = -y * TILT
  tilt.targetY = x * TILT
  cursor.style.translate = `${event.clientX}px ${event.clientY}px`
  cursor.classList.toggle('visible', event.target === canvas)
}

function onPointerLeave() {
  world.movePointer(null)
  cursor.classList.remove('visible')
}

function onPointerUp(event) {
  if (event.pointerType !== 'mouse') world.movePointer(null)
}

// The tape skips, then the picture comes back
function skip() {
  if (isCalm) return
  skipping = HICCUP.duration
  glitch.to(Math.max(glitch.value, HICCUP.amount), 0)
  glitch.to(0, HICCUP.duration, easeOutQuint)
}

function loseTracking() {
  band.wait = 0
  band.y = BAND.from
}

const isBandOn = () => !isCalm && band.wait <= 0

function moveBand(delta) {
  band.wait -= delta
  if (band.wait > 0) return
  band.y += ((BAND.to - BAND.from) * delta) / BAND.duration
  if (band.y > BAND.to) return
  band.wait = random(BAND.every)
  band.y = BAND.from
}

// Throws a solid at random
function throwOne() {
  const body = world.bodies[Math.floor(Math.random() * world.bodies.length)]
  const angle = Math.random() * 2 * Math.PI
  body.velocity = [Math.cos(angle) * 12, Math.sin(angle) * 12, 0]
}

function updateButton() {
  button.setAttribute('aria-pressed', sound.isOn)
}

function toggleSound() {
  sound.toggle()
  updateButton()
}

// Browsers only allow sound after a click, a tap or a key
function startSound({ target }) {
  window.removeEventListener('pointerup', startSound)
  window.removeEventListener('keydown', startSound)
  if (!controls.contains(target) && !sound.isOn) toggleSound()
}

// Over what the display shows of them, whose lines are `line` CSS pixels high
function placeControls(line) {
  const { style } = controls
  style.setProperty('--row', `${ROW * line}px`)
  style.setProperty('--step', `${VOLUME.width * COLUMN}px`)
  style.setProperty('--bars', VOLUME.bars)
  style.top = `${(INSET.y - 3) * line}px`
  style.right = `${INSET.x * COLUMN}px`
}

function setVolume() {
  sound.setVolume(slider.valueAsNumber)
  // Moving it turns the sound on
  if (!sound.isOn) toggleSound()
}

let rolls = 0

function updateSound(delta) {
  sound.update({
    skip: glitch.value,
    // Fades in and out at the ends of the screen
    band: isBandOn() ? Math.min(Math.max(Math.min(band.y, 1 - band.y) * 5 + 0.5, 0), 1) : 0,
  })
  const newRolls = Math.round(glitch.value * GLITCH.roll)
  if (newRolls < rolls) sound.roll()
  rolls = newRolls
  const wear = 1 + glitch.value * 6
  if (!isCalm && Math.random() < delta * DROPOUTS * wear) sound.dropout()
}

function viewProjection() {
  const f = 1 / Math.tan(FOV / 2)
  const depth = FAR / (NEAR - FAR)
  // prettier-ignore
  return [
    (f * canvas.height) / canvas.width, 0, 0, 0,
    0, f, 0, 0,
    0, 0, depth, -1,
    0, 0, depth * (NEAR - DISTANCE), DISTANCE,
  ]
}

const loadText = async (name) => {
  const response = await fetch(new URL(name, import.meta.url))
  if (!response.ok) throw new Error(`Could not load ${name}`)
  return response.text()
}

// Same words and same places as the picture, for when it can't be loaded
function drawHeadline() {
  const picture = new OffscreenCanvas(2048, 2048)
  const context = picture.getContext('2d')
  context.lineWidth = 6
  context.lineJoin = 'round'
  context.strokeStyle = '#fff'
  const write = (text, [left, right, bottom], { size, weight = 900, outline = false }) => {
    context.font = `${weight} ${size}px 'Archivo Black', 'Arial Black', system-ui, sans-serif`
    context.save()
    context.translate(left, bottom)
    context.scale((right - left) / context.measureText(text).width, 1)
    if (outline) context.strokeText(text, 0, 0)
    context.fillStyle = outline ? '#000' : '#fff'
    context.fillText(text, 0, 0)
    context.restore()
  }
  write('A', [135, 420, 951], { size: 350, outline: true })
  write('DIGITAL', [500, 1920, 951], { size: 350 })
  write('STUDIO', [500, 1920, 1260], { size: 350, outline: true })
  write('making cool shit that performs.', [1265, 1915, 1362], { size: 52, weight: 500 })
  return picture.convertToBlob()
}

async function loadHeadline() {
  const response = await fetch(HEADLINE).catch(() => null)
  return response?.ok ? response.blob() : drawHeadline()
}

// With its smaller versions, for the thin lines not to break
async function createTexture(device, blob) {
  const { width, height } = await createImageBitmap(blob)
  const { COPY_DST, RENDER_ATTACHMENT, TEXTURE_BINDING } = GPUTextureUsage
  const texture = device.createTexture({
    size: [width, height],
    format: 'rgba8unorm',
    mipLevelCount: Math.log2(Math.min(width, height)) + 1,
    usage: COPY_DST | RENDER_ATTACHMENT | TEXTURE_BINDING,
  })
  await Promise.all(
    Array.from({ length: texture.mipLevelCount }, async (_, mipLevel) => {
      const size = [width >> mipLevel, height >> mipLevel]
      const source = await createImageBitmap(blob, {
        resizeWidth: size[0],
        resizeHeight: size[1],
        resizeQuality: 'high',
      })
      const destination = { texture, mipLevel, premultipliedAlpha: true }
      device.queue.copyExternalImageToTexture({ source }, destination, size)
    }),
  )
  return texture
}

async function init() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()

  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  const [sceneCode, vhsCode, headline] = await Promise.all([
    loadText('./scene.wgsl'),
    loadText('./vhs.wgsl'),
    loadHeadline().then((blob) => createTexture(device, blob)),
  ])
  const sceneModule = device.createShaderModule({ label: 'scene', code: sceneCode })
  const vhsModule = device.createShaderModule({ label: 'vhs', code: vhsCode })

  addSolids()
  const vertices = []
  const planes = []
  for (const body of world.bodies) {
    const { solid } = body
    body.vertices = [solid.triangles.length, vertices.length]
    body.planes = [planes.length, solid.planes.length]
    vertices.push(...solid.triangles)
    planes.push(...solid.planes)
  }

  const { VERTEX, FRAGMENT } = GPUShaderStage
  const sceneLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} },
      { binding: 1, visibility: VERTEX | FRAGMENT, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: FRAGMENT, texture: {} },
      { binding: 3, visibility: FRAGMENT, sampler: {} },
      { binding: 4, visibility: FRAGMENT, buffer: { type: 'read-only-storage' } },
    ],
  })
  const vhsLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: FRAGMENT, buffer: {} },
      { binding: 1, visibility: FRAGMENT, sampler: {} },
      { binding: 2, visibility: FRAGMENT, texture: {} },
      { binding: 3, visibility: FRAGMENT, texture: {} },
      { binding: 4, visibility: FRAGMENT, texture: {} },
    ],
  })
  const layout = (bindGroupLayout) =>
    device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] })

  const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
  const createScenePipeline = (name, { buffers, topology, target, depth }) =>
    device.createRenderPipelineAsync({
      layout: layout(sceneLayout),
      vertex: { module: sceneModule, entryPoint: `${name}Vertex`, buffers },
      fragment: {
        module: sceneModule,
        entryPoint: `${name}Fragment`,
        targets: [{ format: PICTURE, ...target }],
      },
      primitive: { topology },
      depthStencil: { format: 'depth24plus', ...depth },
      multisample: { count: SAMPLES },
    })
  const createPass = (entryPoint, targetFormat, constants) =>
    device.createRenderPipelineAsync({
      layout: layout(vhsLayout),
      vertex: { module: vhsModule },
      fragment: { module: vhsModule, entryPoint, constants, targets: [{ format: targetFormat }] },
    })
  const [
    solidPipeline,
    headlinePipeline,
    stampPipeline,
    tapePipeline,
    blurX,
    blurY,
    screenPipeline,
  ] = await Promise.all([
    createScenePipeline('solid', {
      buffers: [
        {
          arrayStride: FLOATS_PER_VERTEX * 4,
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'float32x3' },
          ],
        },
      ],
      depth: { depthWriteEnabled: true, depthCompare: 'less' },
    }),
    createScenePipeline('headline', {
      topology: 'triangle-strip',
      target: { blend: { color: blend, alpha: blend } },
      // Always between the two layers, by the order they are drawn in
      depth: { depthWriteEnabled: false, depthCompare: 'always' },
    }),
    createScenePipeline('stamp', {
      topology: 'triangle-strip',
      target: { blend: { color: blend, alpha: blend } },
      depth: { depthWriteEnabled: false, depthCompare: 'always' },
    }),
    createPass('tapeFragment', PICTURE),
    createPass('blur', PICTURE, { HORIZONTAL: 1 }),
    createPass('blur', PICTURE, { HORIZONTAL: 0 }),
    createPass('screenFragment', format),
  ])

  const createBuffer = (size, usage) =>
    device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST })
  const createFilled = (rows, usage) => {
    const data = new Float32Array(rows.flat())
    const buffer = createBuffer(data.byteLength, usage)
    device.queue.writeBuffer(buffer, 0, data)
    return buffer
  }
  const vertexBuffer = createFilled(vertices, GPUBufferUsage.VERTEX)
  const planesBuffer = createFilled(planes, GPUBufferUsage.STORAGE)
  const sceneBuffer = createBuffer(112, GPUBufferUsage.UNIFORM)
  const solidsBuffer = createBuffer(world.bodies.length * 48, GPUBufferUsage.STORAGE)
  const tapeBuffer = createBuffer(64, GPUBufferUsage.UNIFORM)
  const trilinear = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 4,
  })
  const repeated = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
  })

  const bind = (layout, ...resources) =>
    device.createBindGroup({
      layout,
      entries: resources.map((resource, binding) => ({
        binding,
        resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
      })),
    })
  const bindScene = (picture) =>
    bind(sceneLayout, sceneBuffer, solidsBuffer, picture.createView(), trilinear, planesBuffer)
  const sceneGroup = bindScene(headline)

  // The exact number of pixels, when the browser tells: the scanlines would show any stretching
  let exact = [0, 0]
  const observer = new ResizeObserver(([{ devicePixelContentBoxSize: box }]) => {
    exact = [box[0].inlineSize, box[0].blockSize]
  })
  try {
    observer.observe(canvas, { box: 'device-pixel-content-box' })
  } catch {
    // Not in Safari
  }

  let targets
  function resize() {
    const ratio = Math.min(window.devicePixelRatio, 2)
    const limit = device.limits.maxTextureDimension2D
    const fit = (v) => Math.max(1, Math.min(Math.round(v), limit))
    // Only to correct the rounding: it can be late, or for a denser screen
    const correct = (v, i) => fit(Math.abs(exact[i] - v) <= 1 ? exact[i] : v)
    const width = correct(canvas.clientWidth * ratio, 0)
    const height = correct(canvas.clientHeight * ratio, 1)
    if (targets && canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height

    targets?.textures.forEach((texture) => texture.destroy())
    const textures = []
    const create = (size, options) => {
      const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      const texture = device.createTexture({ size, format: PICTURE, usage, ...options })
      textures.push(texture)
      return texture.createView()
    }
    const size = [width, height]
    const multisampled = { sampleCount: SAMPLES, usage: GPUTextureUsage.RENDER_ATTACHMENT }
    // Its lines are those of the screen
    const pitch = Math.max(2, Math.round(PITCH * ratio))
    const display = [Math.ceil(canvas.clientWidth / COLUMN), Math.ceil(height / pitch)]
    const createDisplay = () => {
      const { COPY_DST, RENDER_ATTACHMENT, TEXTURE_BINDING } = GPUTextureUsage
      const usage = COPY_DST | RENDER_ATTACHMENT | TEXTURE_BINDING
      const texture = device.createTexture({ size: display, format: 'rgba8unorm', usage })
      textures.push(texture)
      return texture
    }
    const [player, camera] = [createDisplay(), createDisplay()]
    const playerView = player.createView()
    placeControls((pitch * canvas.clientHeight) / height)
    // The glow is as wide on a dense screen as on any other
    const half = [fit(canvas.clientWidth / 2), fit(canvas.clientHeight / 2)]
    const [scene, picture, glowX, glowY] = [create(size), create(size), create(half), create(half)]
    const read = (source, blurred = source) =>
      bind(vhsLayout, tapeBuffer, repeated, source, blurred, playerView)
    targets = {
      textures,
      pitch,
      display,
      written: { player, camera },
      isWritten: false,
      stampGroup: bindScene(camera),
      scene,
      color: create(size, multisampled),
      depth: create(size, { ...multisampled, format: 'depth24plus' }),
      passes: [
        [tapePipeline, picture, read(scene)],
        [blurX, glowX, read(picture)],
        [blurY, glowY, read(glowX)],
      ],
      screenGroup: read(picture, glowY),
    }
  }

  function drawDisplay() {
    const changes = updateDisplay(...targets.display, {
      time,
      isSkipping: skipping > 0,
      isTracking: isBandOn(),
      isOn: sound.isOn,
      volume: slider.valueAsNumber,
    })
    for (const [name, texture] of Object.entries(targets.written)) {
      if (!changes[name] && targets.isWritten) continue
      device.queue.copyExternalImageToTexture(
        { source: layers[name] },
        { texture, premultipliedAlpha: true },
        targets.display,
      )
    }
    targets.isWritten = true
  }

  function drawFullscreen(encoder, pipeline, view, group) {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, group)
    pass.draw(3)
    pass.end()
  }

  function drawLayer(pass, layer) {
    pass.setPipeline(solidPipeline)
    world.bodies.forEach((body, i) => {
      if (body.layer !== layer) return
      const [count, first] = body.vertices
      pass.draw(count, 1, first, i)
    })
  }

  let last
  let time = 0

  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now
    resize()
    time += delta
    skipping -= delta
    glitch.update(delta)
    moveBand(delta)
    updateSound(delta)
    drawDisplay()

    const easing = 1 - Math.exp(-delta * TILT_EASING)
    tilt.x += (tilt.targetX - tilt.x) * easing
    tilt.y += (tilt.targetY - tilt.y) * easing

    const poses = world.update(delta)
    const solids = poses.flatMap(({ position, rotation }, i) => {
      return [...rotation, ...position, 0, ...world.bodies[i].planes, 0, 0]
    })
    device.queue.writeBuffer(solidsBuffer, 0, new Float32Array(solids))
    const ratio = canvas.width / canvas.clientWidth
    // prettier-ignore
    device.queue.writeBuffer(sceneBuffer, 0, new Float32Array([
      ...viewProjection(),
      tilt.x, tilt.y, view.width * HEADLINE_WIDTH, 0,
      LINE * ratio, DISTANCE, view.height / DISTANCE / canvas.height, 0,
      canvas.clientWidth / COLUMN / targets.display[0], canvas.height / targets.pitch / targets.display[1], 0, 0,
    ]))
    impact.strength *= Math.exp(-delta * HIT.fade)
    const mix = (name) => REST[name] + (GLITCH[name] - REST[name]) * glitch.value
    // prettier-ignore
    device.queue.writeBuffer(tapeBuffer, 0, new Float32Array([
      canvas.clientWidth, canvas.clientHeight, time, targets.pitch,
      mix('wave'), mix('jitter'), mix('speed'), mix('roll'),
      impact.y, impact.strength, isCalm ? 0 : mix('wear'), SCANLINES,
      mix('color'), NOISE, GLOW, band.y,
    ]))

    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view: targets.color, resolveTarget: targets.scene, loadOp: 'clear', storeOp: 'discard' },
      ],
      depthStencilAttachment: {
        view: targets.depth,
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
      },
    })
    pass.setBindGroup(0, sceneGroup)
    pass.setVertexBuffer(0, vertexBuffer)
    drawLayer(pass, -1)
    pass.setPipeline(headlinePipeline)
    pass.draw(4)
    drawLayer(pass, 1)
    pass.setPipeline(stampPipeline)
    pass.setBindGroup(0, targets.stampGroup)
    pass.draw(4)
    pass.end()

    for (const step of targets.passes) drawFullscreen(encoder, ...step)
    drawFullscreen(
      encoder,
      screenPipeline,
      context.getCurrentTexture().createView(),
      targets.screenGroup,
    )
    device.queue.submit([encoder.finish()])
    requestAnimationFrame(frame)
  }

  canvas.addEventListener('pointerdown', (event) => {
    onPointerMove(event)
    skip()
  })
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', startSound)
  window.addEventListener('keydown', startSound)
  button.addEventListener('click', toggleSound)
  slider.addEventListener('input', setVolume)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
  document.documentElement.addEventListener('pointerleave', onPointerLeave)

  if (!isCalm) {
    glitch.to(1, 0)
    glitch.to(0, INTRO, easeInQuint)
  }
  document.body.classList.add('ready')
  if (isLocal) {
    const tries = { tracking: loseTracking, glitch: skip, hits: throwOne }
    import('./debug.js').then(({ createDebugger }) => createDebugger(sound, tries))
  }
  requestAnimationFrame(frame)
}

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
