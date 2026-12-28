import { createSound } from './sound.js'
import { Tween, elasticOut } from './tween.js'
import Lenis from './vendor/lenis.mjs'

const radians = (degrees) => (degrees * Math.PI) / 180

const MAX_PIXELS = 1.8e6 // every pixel follows a ray, sharper than this isn't worth it
const FOV = radians(45)
const ORBIT_X = radians(40) // how far the camera travels when the pointer reaches an edge
const ORBIT_Y = radians(30)
const LOWEST = -1.2 // the camera stays above it
const ORBIT_SPEED = 3 // higher follows the pointer more tightly
const BLOB_HEIGHT = 4.75 // above the centre of the vial
const FLOOR = -1.8 // bottom of the vial, keep in sync with scene.wgsl
const FULL = 0.72 // where the liquid stops
// The vial and its cap, for the pointer
const VIAL_RADIUS = 0.8
const VIAL_BOTTOM = -1.95
const VIAL_TOP = 1.75
const LABEL = 'ACTIVATOR'
const LABEL_FONT = 'Impact, Haettenschweiler, "Arial Narrow Bold", "Arial Narrow", sans-serif'
const SCROLL_LERP = 0.08 // lower is smoother

// The volume where ripples travel, keep in sync with scene.wgsl
const RIPPLES_SIZE = [60, 124, 52]
const RIPPLES_CELL = 0.07
const RIPPLES_CENTER = [0, 2.2, 0]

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
  dark: new Tween(0),
  glow: new Tween(0),
}

const pointer = { x: 0, y: 0, active: false }
const canvas = document.querySelector('canvas')
const soundControls = document.querySelector('aside')
const soundButton = soundControls.querySelector('button')
const volumeSlider = soundControls.querySelector('input')

// Power of the broken lamp: it stutters, dies, struggles to restart, then holds until the next time.
// Never more than three flashes a second. [seconds, power], loops every LAMP_LOOP seconds.
const LAMP_LOOP = 9.4
const LAMP_FAULTS = [
  [0, 1],
  [2.6, 0.1],
  [2.72, 1],
  [3.1, 0.15],
  [3.5, 0.8],
  [3.62, 0.03],
  [4.7, 0.35],
  [4.82, 0.05],
  [5.3, 1],
  [7.9, 0.3],
  [8, 1],
]
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

function brokenLamp(seconds) {
  if (reducedMotion.matches) return 1
  const time = seconds % LAMP_LOOP
  const index = LAMP_FAULTS.findLastIndex(([start]) => start <= time)
  const [start, power] = LAMP_FAULTS[index]
  const before = LAMP_FAULTS.at(index - 1)[1]
  return power + (before - power) * Math.exp((start - time) * 30) // the tube takes a moment to fade
}

const lenis = new Lenis({ lerp: SCROLL_LERP })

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

// Easter egg: once the vial is closed, clicking it turns the lights off. The liquid takes over.
function toggleLights() {
  const off = state.dark.target === 0
  state.dark.to(off ? 1 : 0, off ? 0.15 : 0.6)
  state.glow.to(off ? 1 : 0, off ? 2.5 : 0.6)
}

// Like something unstable, but too slow and too faint to flash.
function pulse(seconds) {
  if (reducedMotion.matches) return 1
  return 1 + 0.06 * Math.sin(seconds * 2.1) + 0.03 * Math.sin(seconds * 5.3)
}

// Whether a ray from the camera through the pointer meets the vial.
function pointsAtVial({ position, right, up, forward }) {
  const ray = forward.map((v, i) => v + right[i] * pointer.x + up[i] * pointer.y)
  // where it comes closest to the axis of the vial
  const t = -(position[0] * ray[0] + position[2] * ray[2]) / (ray[0] ** 2 + ray[2] ** 2)
  const [x, y, z] = position.map((v, i) => v + ray[i] * t)
  return t > 0 && Math.hypot(x, z) < VIAL_RADIUS && y > VIAL_BOTTOM && y < VIAL_TOP
}

const DEFAULT_VOLUME = 0.5
const VOLUME_KEY = 'substance-volume'

let audio // { context, sound }, once the page is allowed to play something
let volume = readVolume()
let muted = volume === 0
volumeSlider.value = volume

function readVolume() {
  try {
    const saved = parseFloat(localStorage.getItem(VOLUME_KEY))
    if (saved >= 0 && saved <= 1) return saved
  } catch {} // storage can be blocked
  return DEFAULT_VOLUME
}

// Browsers keep a page silent until someone clicks or presses a key, so this waits for it.
function startSound() {
  if (muted) return
  if (!audio) {
    const context = new AudioContext()
    audio = { context, sound: createSound(context) }
    context.onstatechange = updateSoundButton
    audio.sound.setVolume(volume, 0.8)
  }
  if (!document.hidden) audio.context.resume()
}

function updateSoundButton() {
  const on = !muted && audio?.context.state === 'running'
  soundButton.textContent = `Sound ${on ? 'on' : 'off'}`
}

function toggleSound() {
  muted = !muted && audio?.context.state === 'running'
  if (!muted && volume === 0) {
    volume = volumeSlider.valueAsNumber = DEFAULT_VOLUME
    saveVolume()
  }
  startSound()
  audio?.sound.setVolume(muted ? 0 : volume)
  updateSoundButton()
}

function changeVolume() {
  volume = volumeSlider.valueAsNumber
  muted = volume === 0
  startSound()
  audio?.sound.setVolume(volume)
  updateSoundButton()
}

function saveVolume() {
  try {
    localStorage.setItem(VOLUME_KEY, volume)
  } catch {}
}

// Ease towards the pointer's side of the blob, at the same pace on any display.
function updateOrbit(delta) {
  const t = 1 - Math.exp(-ORBIT_SPEED * delta)
  orbit.yaw += (pointer.x * ORBIT_X - orbit.yaw) * t
  orbit.pitch += (pointer.y * ORBIT_Y - orbit.pitch) * t
}

// The camera circles the liquid, and always looks at it.
function getCamera({ target, distance: base }) {
  const [sinYaw, cosYaw] = [Math.sin(orbit.yaw), Math.cos(orbit.yaw)]
  const distance = canvas.width < canvas.height ? base * 1.4 : base
  // never below what the vial stands on
  const sinPitch = Math.max(Math.sin(orbit.pitch), (LOWEST - target) / distance)
  const cosPitch = Math.sqrt(1 - sinPitch ** 2)
  const back = [sinYaw * cosPitch, sinPitch, cosYaw * cosPitch]
  const tan = Math.tan(FOV / 2)
  return {
    position: [back[0] * distance, back[1] * distance + target, back[2] * distance],
    right: [cosYaw, 0, -sinYaw].map((v) => (v * tan * canvas.width) / canvas.height),
    up: [-sinYaw * sinPitch, cosPitch, -cosYaw * sinPitch].map((v) => v * tan),
    forward: back.map((v) => -v),
    pixel: (2 * tan) / canvas.height,
    focus: distance,
  }
}

const smoothstep = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}
const mix = (a, b, t) => a + (b - a) * t

const ramp = (a, b, x) => Math.min(Math.max((x - a) / (b - a), 0), 1)

// What the liquid does along the scroll. Everything follows from the progress, so scrolling back
// up pours it back into the blob.
function pour(progress) {
  const height = BLOB_HEIGHT

  // it fills the vial, up to the shoulder
  const filling = ramp(0.26, 0.84, progress)
  const fill = filling > 0 ? mix(FLOOR + 0.02, FULL, filling ** 1.1) : FLOOR
  const pouring = smoothstep(0.25, 0.3, progress) * (1 - smoothstep(0.82, 0.92, progress))

  // meanwhile the blob empties itself
  const emptied = smoothstep(0.26, 0.76, progress)
  const size = Math.cbrt(1 - emptied * 0.985) * (1 - smoothstep(0.72, 0.78, progress))

  // the stream falls faster and faster, thins out, and its tail comes last
  const bottom = mix(height - 1, fill, ramp(0.05, 0.25, progress) ** 2.4)
  const top = mix(height, fill - 0.2, ramp(0.76, 0.86, progress) ** 1.8)
  const radius =
    smoothstep(0.03, 0.12, progress) *
    mix(0.2, 0.13, smoothstep(0.1, 0.3, progress)) *
    (1 - smoothstep(0.84, 0.88, progress))

  // then the cap comes down
  const cap = progress < 0.8 ? 9 : 4 * (1 - ramp(0.82, 0.96, progress)) ** 2

  // the camera goes down with the liquid, and steps back to see both ends of the stream
  const down = smoothstep(0.04, 0.26, progress)
  const closer = smoothstep(0.66, 0.96, progress)
  const target = mix(mix(height, 2.1, down), -0.15, closer)
  const distance = mix(mix(7, 11, down), 6.6, closer)
  return { height, size, top, bottom, radius, fill, pouring, cap, target, distance }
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

// Printed on the vial, white on black. The shader turns it upright.
function createLabel(device) {
  const image = new OffscreenCanvas(1024, 310)
  const context = image.getContext('2d')
  context.fillRect(0, 0, image.width, image.height)
  context.fillStyle = 'white'
  context.textBaseline = 'alphabetic'
  context.font = `280px ${LABEL_FONT}`
  // stretched to fill the label, whichever font is there
  const box = context.measureText(LABEL)
  const [width, height] = [box.width, box.actualBoundingBoxAscent + box.actualBoundingBoxDescent]
  context.scale((image.width - 32) / width, (image.height - 32) / height)
  context.fillText(
    LABEL,
    (16 * width) / (image.width - 32),
    box.actualBoundingBoxAscent + (16 * height) / (image.height - 32),
  )

  const texture = device.createTexture({
    size: [image.width, image.height],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  })
  device.queue.copyExternalImageToTexture({ source: image }, { texture }, [image.width, image.height])
  return texture
}

async function init() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()

  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  const [sceneCode, liquidCode, lensCode, pickCode, ripplesCode] = await Promise.all([
    loadText('./scene.wgsl'),
    loadText('./liquid.wgsl'),
    loadText('./lens.wgsl'),
    loadText('./pick.wgsl'),
    loadText('./ripples.wgsl'),
  ])
  const createModule = (label, code) => device.createShaderModule({ label, code })
  const liquidModule = createModule('liquid', sceneCode + liquidCode)
  const lensModule = createModule('lens', lensCode)
  const pickModule = createModule('pick', sceneCode + pickCode)
  const ripplesModule = createModule('ripples', ripplesCode)

  // The scene and the ripples are shared by several pipelines
  const { COMPUTE, FRAGMENT } = GPUShaderStage
  const sceneLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: COMPUTE | FRAGMENT, buffer: {} },
      { binding: 1, visibility: COMPUTE | FRAGMENT, sampler: {} },
      { binding: 2, visibility: COMPUTE | FRAGMENT, texture: {} },
      { binding: 3, visibility: COMPUTE | FRAGMENT, texture: { viewDimension: '3d' } },
    ],
  })
  const lensLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: FRAGMENT, texture: {} },
      { binding: 1, visibility: FRAGMENT, sampler: {} },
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

  const [liquidPipeline, lensPipeline, pickPipeline, stepPipeline, copyPipeline] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: layout(sceneLayout),
      vertex: { module: liquidModule },
      fragment: { module: liquidModule, targets: [{ format: 'rgba16float' }] },
    }),
    device.createRenderPipelineAsync({
      layout: layout(lensLayout),
      vertex: { module: lensModule },
      fragment: { module: lensModule, targets: [{ format }] },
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
  const sceneBuffer = device.createBuffer({ size: 128, usage: UNIFORM | COPY_DST })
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
    createLabel(device).createView(),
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

  // what the lens looks at, as large as the canvas
  let picture
  let lensGroup

  function resize() {
    const area = canvas.clientWidth * canvas.clientHeight
    const ratio = Math.min(window.devicePixelRatio, 2, Math.sqrt(MAX_PIXELS / area)) * quality
    const limit = device.limits.maxTextureDimension2D
    const width = Math.max(1, Math.min(Math.round(canvas.clientWidth * ratio), limit))
    const height = Math.max(1, Math.min(Math.round(canvas.clientHeight * ratio), limit))
    if (picture && canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height
    picture?.destroy()
    picture = device.createTexture({
      size: [width, height],
      format: 'rgba16float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
    lensGroup = bind(lensLayout, picture.createView(), sampler)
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
    lenis.raf(now)

    const liquid = pour(lenis.progress)
    const camera = getCamera(liquid)
    const lamp = brokenLamp(now / 1000)
    if (audio?.context.state === 'running') {
      audio.sound.update(lamp, state.dark.target === 1, Math.sin(orbit.yaw))
    }
    // prettier-ignore
    device.queue.writeBuffer(sceneBuffer, 0, new Float32Array([
      ...camera.position, time,
      ...camera.right, state.frequency.value,
      ...camera.up, state.amplitude.value,
      ...camera.forward, camera.pixel,
      ...(pointer.active ? [pointer.x, pointer.y] : [9, 9]), liquid.height, liquid.size,
      liquid.top, liquid.bottom, liquid.radius, liquid.fill,
      liquid.pouring, liquid.cap, lamp, camera.focus,
      state.dark.value, state.glow.value * pulse(now / 1000), 0, 0,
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

    const draw = (texture, pipeline, group) => {
      const render = encoder.beginRenderPass({
        colorAttachments: [{ view: texture.createView(), loadOp: 'clear', storeOp: 'store' }],
      })
      render.setPipeline(pipeline)
      render.setBindGroup(0, group)
      render.draw(3)
      render.end()
    }
    draw(picture, liquidPipeline, sceneGroup)
    draw(context.getCurrentTexture(), lensPipeline, lensGroup)

    device.queue.submit([encoder.finish()])
    if (!busy) measure()
    requestAnimationFrame(frame)
  }

  soundButton.addEventListener('click', toggleSound)
  volumeSlider.addEventListener('input', changeVolume)
  volumeSlider.addEventListener('change', () => {
    changeVolume() // a finger only allows sound once it lets go
    saveVolume()
  })
  // the controls take care of themselves, and don't disturb the liquid
  for (const type of ['pointermove', 'pointerdown', 'keydown']) {
    soundControls.addEventListener(type, (event) => event.stopPropagation())
  }
  for (const type of ['pointerdown', 'pointerup', 'keydown']) {
    window.addEventListener(type, (event) => {
      if (!soundControls.contains(event.target)) startSound()
    })
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio?.context.suspend()
    else audio?.context.resume()
  })

  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerdown', (event) => {
    onPointerMove(event)
    press(PRESSED)
  })
  canvas.addEventListener('click', (event) => {
    onPointerMove(event)
    const liquid = pour(lenis.progress)
    if (liquid.cap < 0.05 && pointsAtVial(getCamera(liquid))) toggleLights()
  })
  window.addEventListener('pointerup', () => press(IDLE))
  window.addEventListener('pointercancel', () => press(IDLE))

  requestAnimationFrame(frame)
}

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
