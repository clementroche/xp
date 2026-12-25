import { Debugger } from './debug.js'
import { CUES, HitDetector, KickDetector, Sound } from './sound.js'
import { FLOATS_PER_VERTEX, loadStatue } from './statue.js'
import { Tween } from './tween.js'

const radians = (degrees) => (degrees * Math.PI) / 180

const SAMPLES = 4
const SHARDS = 220
const BLOOM_RADII = [3, 5, 7, 9, 11] // each one works on an image half the size of the previous
const HDR = 'rgba16float'

const FOV = radians(40)
const NEAR = 1
const FAR = 100

const STATUE = { url: './statue/statue.gltf', height: 3, bottom: -0.7, shards: SHARDS }
const REST = { scale: 3, position: [0, 0, 0] }
const KICK = { scale: 8, position: [3, -10, -3] }
const POSE = radians(-50) // the front of the statue: before the music, at its start and at the close-up

const FACE = { position: [5.8, 5.2, 4.2], target: [0.8, 5.2, -0.8] } // off-centre, like her head
const BLAST = { position: [6, 2.4, 6], target: [0, 2.4, 0] } // as close, but on the middle of the statue
const LARGE = { position: [18, 0, 18], target: [0, 2.4, 0] }

const LIGHT_RADIUS = 20
const LIGHT_SPEED = 0.915 // radians per second
const LIGHT_START = -1.65
const LIGHT_EASING = 4 // per second, how fast the light catches up with the pointer
const TURN_SPEED = 0.1

const FRAME = 1 / 60 // the kick detector was tuned for 60 steps per second
const KICK_HERTZ = 8180
const AIM = 0.3 // seconds to recognise the statue before it explodes
const SHAKE = 0.35 // of the camera at the explosion
const SHAKE_FADE = 5 // per second
const BEAT_FADE = 5 // per second
const HAT_FADE = 9 // per second
const WHIRL_SPEED = 4 // radians per second, when the synths are at their loudest

// The original as it was in 2019, measured on a recording: the edit of the track, then the cuts and
// the flashes, in seconds from the start of the music.
const ORIGINAL = {
  duration: 247.6, // of the whole track, to recognise it
  parts: [
    [8.485, 25.22],
    [34.024, Infinity],
  ],
  closeUp: 17.82,
  explosion: 35.36,
  beat: {
    first: 1.89,
    every: 1.101,
    fills: [0.42, 0.72, 10.49, 10.59],
    // Where the track has no kick, so nothing should jump
    breaks: [
      [51, 53],
      [68.8, 70.5],
      [86.3, 88.1],
      [106, 158],
      [174.3, 176.2],
      [192.2, 194],
      [211.7, 213.8],
      [228.5, Infinity],
    ],
  },
}
const FLASH = 0.05

const easeOutQuart = (t) => 1 - (1 - t) ** 4
const canvas = document.querySelector('canvas')
const button = document.querySelector('button')
const volume = document.querySelector('input')

const camera = {
  position: LARGE.position.map((v) => new Tween(v)),
  target: LARGE.target.map((v) => new Tween(v)),
}

const state = {
  started: false,
  time: 0,
  angle: POSE,
  light: [0, 0, 0],
  kick: false,
  closeUp: false,
  aiming: false, // at the statue that is about to explode
  exploded: false,
  age: 0, // of the explosion, in seconds
  beats: 0, // since the explosion
  pulse: 0, // 1 on a beat, then fades
  bass: 0, // how loud it is, from 0 to 1
  whirl: 0, // how far the synths have turned the shards, in radians
  hats: 0, // hits of the hi-hat since the explosion
  knock: 0, // 1 on a hit of the hi-hat, then fades
}

// Around the statue, before the music: where the light is, and where the pointer wants it
const idleLight = { angle: radians(45), height: 10 }
const pointerLight = { ...idleLight }

const detector = new KickDetector({ threshold: 100, decay: 1 })
const hatDetector = new HitDetector({ rise: 0.15, fade: 8 })
// What is heard now, whether or not it moves anything
const heard = { zoom: 0, beat: 0, bass: 0, synths: 0, hats: 0 }
const hits = new Set()

let sound
let cues
let rehearsal // the promise of a track, from the first click on
let firstTrack // loads while the visitor looks at the statue

function moveCamera({ position, target }, duration) {
  position.forEach((v, i) => camera.position[i].to(v, duration, easeOutQuart))
  target.forEach((v, i) => camera.target[i].to(v, duration, easeOutQuart))
}

function restart() {
  state.time = 0
  state.angle = POSE
  state.beats = state.pulse = 0
  state.bass = state.whirl = state.hats = state.knock = 0
  state.age = 0
  state.closeUp = state.aiming = state.exploded = state.kick = false
  moveCamera(LARGE, 0)
}

function setTrack(buffer) {
  cues = Math.abs(buffer.duration - ORIGINAL.duration) < 0.5 ? ORIGINAL : CUES
  sound.setTrack(buffer, cues.parts)
  panel.setShots([
    { name: 'Wide', from: 0, seek: 0 },
    { name: 'Close-up', from: cues.closeUp, seek: cues.closeUp },
    { name: 'Explosion', from: cues.explosion, seek: cues.explosion - 1 },
  ])
}

function updateButton() {
  button.setAttribute('aria-pressed', sound.playing)
  button.setAttribute('aria-label', sound.playing ? 'Pause' : 'Play')
}

async function toggle() {
  if (!rehearsal) {
    sound = new Sound(volume.valueAsNumber)
    solo(panel.solo)
    rehearsal = firstTrack.then(async (response) =>
      setTrack(await sound.context.decodeAudioData(await response.arrayBuffer())),
    )
    await rehearsal
    state.started = true
    restart()
    sound.play()
  } else if (state.started) {
    if (sound.playing) sound.pause()
    else sound.play()
  } else return
  updateButton()
}

// The beat and the zoom are heard in the kick, which is in the bass
function solo(name) {
  sound?.solo(name === 'beat' || name === 'zoom' ? 'bass' : name)
}

function seek(time) {
  restart()
  state.time = time
  state.age = Math.max(0, time - cues.explosion)
  sound.seek(time)
  followCues()
  updateButton()
}

const panel = new Debugger({ onSolo: solo, onSeek: seek })

// Where dropped files are kept. An embedded page may not be allowed to use it.
const openCache = async () => caches.open('pursuit')

// The last file dropped on the page, else the original track, else the track of the experiment. The
// original is not in the repository: it only plays where original.mp3 was put next to this file.
async function loadTrack() {
  const dropped = await openCache()
    .then((cache) => cache.match('./track'))
    .catch(() => null)
  if (dropped) return dropped
  const original = await fetch(new URL('./original.mp3', import.meta.url)).catch(() => null)
  return original?.ok ? original : fetch(new URL('./track.mp3', import.meta.url))
}

// Drop an audio file on the page to play it instead, now and on the next visits. It stays in this
// browser.
async function onDrop(event) {
  event.preventDefault()
  const [file] = event.dataTransfer.files
  if (!file) return
  sound ??= new Sound(volume.valueAsNumber)
  rehearsal ??= Promise.resolve()
  const [track] = await Promise.all([
    file.arrayBuffer().then((data) => sound.context.decodeAudioData(data)),
    rehearsal,
  ])
  openCache()
    .then((cache) => cache.put('./track', new Response(file)))
    .catch(console.warn)
  setTrack(track)
  state.started = true
  restart()
  sound.play()
  updateButton()
}

// Before the music starts, the light goes around the statue after the pointer.
function onPointerMove(event) {
  pointerLight.angle = radians(45) + (0.5 - event.clientX / window.innerWidth) * 2 * Math.PI
  pointerLight.height = (window.innerHeight / 2 - event.clientY) / 20
}

function moveIdleLight(delta) {
  const amount = 1 - Math.exp(-delta * LIGHT_EASING)
  idleLight.angle += (pointerLight.angle - idleLight.angle) * amount
  idleLight.height += (pointerLight.height - idleLight.height) * amount
  state.light = [
    Math.cos(idleLight.angle) * LIGHT_RADIUS,
    idleLight.height,
    Math.sin(idleLight.angle) * LIGHT_RADIUS,
  ]
}

function isFlashing({ first, every, fills, breaks }, time) {
  if (breaks.some(([start, end]) => time >= start && time < end)) return false
  const since = [(time - first) % every, ...fills.map((fill) => time - fill)]
  return since.some((elapsed) => elapsed >= 0 && elapsed < FLASH)
}

function listen(steps) {
  for (let i = 0; i < steps; i++) {
    const wasKick = state.kick
    state.kick = cues.beat
      ? isFlashing(cues.beat, sound.time)
      : detector.update(sound.getLevel(KICK_HERTZ))
    // What makes the statue flash makes the shards jump. Their light stays still, or they would flash
    if (!state.exploded && state.kick && !(cues.beat && wasKick)) {
      state.light[1] = Math.random() * 20 - 10
    }
    if (state.kick && !wasKick) {
      heard.beat = 1
      hits.add('beat')
      if (!state.exploded) hits.add('zoom')
      if (state.exploded && panel.isOn('beat')) {
        state.beats++
        state.pulse = 1
      }
    }
  }
  if (sound.ended) {
    sound.stop()
    restart()
    sound.play()
  }
  followCues()
}

function followCues() {
  if (!state.closeUp && sound.time > cues.closeUp) {
    state.closeUp = true
    state.angle = POSE
    moveCamera(FACE, 0)
  }
  if (!state.aiming && sound.time > cues.explosion - AIM) {
    state.aiming = true
    state.angle = POSE
    moveCamera(BLAST, 0)
  }
  if (sound.time > cues.explosion) state.exploded = true
}

// The shards follow what is heard: the bass swells the cloud, the synths make it whirl, and each hit
// of the hi-hat knocks a few shards out.
function followBands(delta) {
  Object.assign(heard, sound.getBands())
  if (hatDetector.update(heard.hats, delta)) hits.add('hats')
  state.knock *= Math.exp(-delta * HAT_FADE)
  if (!state.exploded) return
  state.bass = panel.isOn('bass') ? heard.bass : 0
  if (panel.isOn('synths')) state.whirl += heard.synths ** 2 * WHIRL_SPEED * delta
  if (hits.has('hats') && panel.isOn('hats')) {
    state.hats++
    state.knock = 1
  }
}

const subtract = (a, b) => a.map((v, i) => v - b[i])
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0)
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const normalize = (v) => v.map((x) => x / Math.hypot(...v))

function viewProjection(position, target) {
  const back = normalize(subtract(position, target))
  const right = normalize(cross([0, 1, 0], back))
  const up = cross(back, right)
  // Keep the statue in the frame on portrait screens
  const aspect = canvas.width / canvas.height
  const f = Math.min(1, aspect * 1.25) / Math.tan(FOV / 2)
  const depth = FAR / (NEAR - FAR)
  const row = (axis) => [(f / aspect) * right[axis], f * up[axis], depth * back[axis], -back[axis]]
  const distance = dot(back, position)
  return [
    ...row(0),
    ...row(1),
    ...row(2),
    (-f / aspect) * dot(right, position),
    -f * dot(up, position),
    depth * (NEAR - distance),
    distance,
  ]
}

const loadText = async (name) => {
  const response = await fetch(new URL(name, import.meta.url))
  if (!response.ok) throw new Error(`Could not load ${name}`)
  return response.text()
}

// With its smaller versions, so that it doesn't sparkle from far away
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
        colorSpaceConversion: 'none',
      })
      device.queue.copyExternalImageToTexture({ source }, { texture, mipLevel }, size)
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

  const [statueCode, shardsCode, postCode, statue] = await Promise.all([
    loadText('./statue.wgsl'),
    loadText('./shards.wgsl'),
    loadText('./post.wgsl'),
    loadStatue(new URL(STATUE.url, import.meta.url), STATUE),
  ])
  const createModule = (label, code) => device.createShaderModule({ label, code })
  const statueModule = createModule('statue', statueCode)
  const shardsModule = createModule('shards', shardsCode)
  const postModule = createModule('post', postCode)

  const { VERTEX, FRAGMENT } = GPUShaderStage
  const samplerLayout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: FRAGMENT, sampler: {} }],
  })
  const texturesLayout = (count) =>
    device.createBindGroupLayout({
      entries: Array.from({ length: count }, (_, binding) => ({
        binding,
        visibility: FRAGMENT,
        texture: {},
      })),
    })
  const sourceLayout = texturesLayout(1)
  const bloomLayout = texturesLayout(BLOOM_RADII.length)
  const sceneLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} },
      { binding: 1, visibility: VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: FRAGMENT, texture: {} },
      { binding: 4, visibility: FRAGMENT, sampler: {} },
    ],
  })
  const layout = (...bindGroupLayouts) => device.createPipelineLayout({ bindGroupLayouts })

  const createBlur = (radius, horizontal) =>
    device.createRenderPipelineAsync({
      layout: layout(samplerLayout, sourceLayout),
      vertex: { module: postModule },
      fragment: {
        module: postModule,
        entryPoint: 'blur',
        constants: { RADIUS: radius, HORIZONTAL: Number(horizontal) },
        targets: [{ format: HDR }],
      },
    })
  const [statuePipeline, shardsPipeline, compositePipeline, ...blurPipelines] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: layout(sceneLayout),
      vertex: {
        module: statueModule,
        buffers: [
          {
            arrayStride: FLOATS_PER_VERTEX * 4,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x3' },
              { shaderLocation: 2, offset: 24, format: 'float32' },
              { shaderLocation: 3, offset: 28, format: 'float32' },
              { shaderLocation: 4, offset: 32, format: 'float32x2' },
            ],
          },
        ],
      },
      fragment: { module: statueModule, targets: [{ format: HDR }] },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: SAMPLES },
    }),
    device.createComputePipelineAsync({ layout: 'auto', compute: { module: shardsModule } }),
    device.createRenderPipelineAsync({
      layout: layout(samplerLayout, sourceLayout, bloomLayout),
      vertex: { module: postModule },
      fragment: { module: postModule, entryPoint: 'composite', targets: [{ format }] },
    }),
    ...BLOOM_RADII.flatMap((radius) => [createBlur(radius, true), createBlur(radius, false)]),
  ])

  const { UNIFORM, STORAGE, COPY_DST } = GPUBufferUsage
  const { RENDER_ATTACHMENT, TEXTURE_BINDING } = GPUTextureUsage
  const upload = (data, usage) => {
    const buffer = device.createBuffer({ size: data.byteLength, usage: usage | COPY_DST })
    device.queue.writeBuffer(buffer, 0, data)
    return buffer
  }
  const vertexBuffer = upload(statue.vertices, GPUBufferUsage.VERTEX)
  const pivotsBuffer = upload(statue.pivots, STORAGE)
  const shardsBuffer = device.createBuffer({ size: SHARDS * 16, usage: STORAGE })
  const sceneBuffer = device.createBuffer({ size: 112, usage: UNIFORM | COPY_DST })
  const paramsBuffer = device.createBuffer({ size: 48, usage: UNIFORM | COPY_DST })
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })

  const reliefSampler = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  })
  const relief = await createTexture(device, statue.relief)

  const bind = (layout, ...resources) =>
    device.createBindGroup({
      layout,
      entries: resources.map((resource, binding) => ({
        binding,
        resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
      })),
    })
  const samplerGroup = bind(samplerLayout, sampler)

  function drawFullscreen(encoder, pipeline, view, ...groups) {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, samplerGroup)
    groups.forEach((group, i) => pass.setBindGroup(i + 1, group))
    pass.draw(3)
    pass.end()
  }

  const sceneGroup = bind(
    sceneLayout,
    sceneBuffer,
    pivotsBuffer,
    shardsBuffer,
    relief.createView(),
    reliefSampler,
  )
  const shardsGroup = bind(
    shardsPipeline.getBindGroupLayout(0),
    paramsBuffer,
    pivotsBuffer,
    shardsBuffer,
  )

  let targets
  function resize() {
    const ratio = Math.min(window.devicePixelRatio, 2)
    const limit = device.limits.maxTextureDimension2D
    const width = Math.max(1, Math.min(Math.round(canvas.clientWidth * ratio), limit))
    const height = Math.max(1, Math.min(Math.round(canvas.clientHeight * ratio), limit))
    if (targets && canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height

    targets?.textures.forEach((texture) => texture.destroy())
    const textures = []
    const create = (size, options) => {
      const usage = RENDER_ATTACHMENT | TEXTURE_BINDING
      const texture = device.createTexture({ size, format: HDR, usage, ...options })
      textures.push(texture)
      return texture.createView()
    }
    const size = [width, height]
    const usage = RENDER_ATTACHMENT
    const color = create(size, { sampleCount: SAMPLES, usage })
    const depth = create(size, { sampleCount: SAMPLES, usage, format: 'depth24plus' })
    const scene = create(size)

    // The glow is as wide on a dense screen as on any other
    let source = scene
    const blurs = BLOOM_RADII.map((_, i) => {
      const half = [canvas.clientWidth, canvas.clientHeight].map((v) =>
        Math.max(1, Math.min(Math.round(v / 2 ** (i + 1)), limit)),
      )
      const [horizontal, vertical] = [create(half), create(half)]
      const steps = [
        { view: horizontal, group: bind(sourceLayout, source) },
        { view: vertical, group: bind(sourceLayout, horizontal) },
      ]
      source = vertical
      return steps
    })
    targets = {
      textures,
      color,
      depth,
      scene,
      blurs: blurs.flat(),
      sceneGroup: bind(sourceLayout, scene),
      bloomGroup: bind(bloomLayout, ...blurs.map(([, { view }]) => view)),
    }
  }

  let last
  let pending = 0

  function frame(now) {
    const delta = Math.min((now - (last ?? now)) / 1000, 0.1)
    last = now
    resize()

    for (const tween of [...camera.position, ...camera.target]) tween.update(delta)
    const running = !state.started || sound.playing
    if (running) state.time += delta
    if (!state.started) moveIdleLight(delta)
    if (state.started && running) {
      state.angle += delta * TURN_SPEED
      const steps = Math.floor((pending += delta / FRAME))
      pending -= steps
      if (state.exploded) state.age += delta
      listen(steps)
      state.pulse *= Math.exp(-delta * BEAT_FADE)
      followBands(delta)
      heard.zoom = Number(state.kick && !state.exploded)
      panel.update(sound, heard, hits)
      heard.beat *= Math.exp(-delta * BEAT_FADE)
      hits.clear()
      const angle = LIGHT_START + state.time * LIGHT_SPEED
      state.light[0] = Math.cos(angle) * LIGHT_RADIUS
      state.light[2] = Math.sin(angle) * LIGHT_RADIUS
    }

    // Floats a little until the music starts
    const float = [1.3, 1.7, 1.1].map(
      (speed, i) => Math.sin(state.time * speed * 0.35 + i * 2) * 0.15,
    )
    const flash = state.kick && !state.exploded && panel.isOn('zoom')
    const pose = flash ? KICK : { ...REST, position: state.started ? REST.position : float }
    const strength = state.age && SHAKE * Math.exp(-state.age * SHAKE_FADE)
    const shake = [71, 83, 67].map((speed, i) => Math.sin(state.age * speed + i * 2) * strength)
    const eye = camera.position.map((tween, i) => tween.value + shake[i])
    const target = camera.target.map((tween, i) => tween.value - shake[i])
    // prettier-ignore
    device.queue.writeBuffer(sceneBuffer, 0, new Float32Array([
      ...viewProjection(eye, target),
      ...eye, pose.scale,
      ...pose.position, state.angle,
      ...state.light, state.age,
    ]))
    // prettier-ignore
    device.queue.writeBuffer(paramsBuffer, 0, new Float32Array([
      state.time * TURN_SPEED,
      running ? delta / FRAME : 0,
      state.age,
      state.pulse,
      state.beats,
      state.bass,
      state.whirl,
      state.hats,
      state.knock, 0, 0, 0,
    ]))

    const encoder = device.createCommandEncoder()
    const compute = encoder.beginComputePass()
    compute.setPipeline(shardsPipeline)
    compute.setBindGroup(0, shardsGroup)
    compute.dispatchWorkgroups(Math.ceil(SHARDS / 64))
    compute.end()

    const render = encoder.beginRenderPass({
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
    render.setPipeline(statuePipeline)
    render.setBindGroup(0, sceneGroup)
    render.setVertexBuffer(0, vertexBuffer)
    render.draw(statue.vertices.length / FLOATS_PER_VERTEX)
    render.end()

    targets.blurs.forEach(({ view, group }, i) =>
      drawFullscreen(encoder, blurPipelines[i], view, group),
    )
    drawFullscreen(
      encoder,
      compositePipeline,
      context.getCurrentTexture().createView(),
      targets.sceneGroup,
      targets.bloomGroup,
    )
    device.queue.submit([encoder.finish()])
    requestAnimationFrame(frame)
  }

  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('dragover', (event) => event.preventDefault())
  window.addEventListener('drop', (event) => onDrop(event).catch(console.error))
  canvas.addEventListener('click', toggle)
  button.addEventListener('click', toggle)
  volume.addEventListener('input', () => {
    volume.style.setProperty('--level', `${(volume.valueAsNumber / volume.max) * 100}%`)
    if (sound) sound.volume = volume.valueAsNumber
  })

  firstTrack = loadTrack()
  document.body.classList.add('ready')
  requestAnimationFrame(frame)
}

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
