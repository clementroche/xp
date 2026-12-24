import { CUES, KickDetector, Sound } from './sound.js'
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
const FRONT = radians(45) // the statue looks at the camera
const CLOSE_UP = radians(-5) // where the close-up starts, to turn from one cheek to the other

const FACE = { position: [5, 4, 5], target: [0, 4, 0] }
const LARGE = { position: [14.5, 0, 14.5], target: [0, 2, 0] }

const LIGHT_RADIUS = 20
const LIGHT_SPEED = 1 // radians per second
const TURN_SPEED = 0.1

const FRAME = 1 / 60 // the kick detector was tuned for 60 steps per second
const KICK_HERTZ = 8180
const EASING = 0.1 // of the shards, per step

const easeOutQuart = (t) => 1 - (1 - t) ** 4
const canvas = document.querySelector('canvas')
const button = document.querySelector('button')
const volume = document.querySelector('input')

const camera = {
  position: FACE.position.map((v) => new Tween(v)),
  target: FACE.target.map((v) => new Tween(v)),
}

const state = {
  started: false,
  time: 0,
  angle: FRONT,
  light: [LIGHT_RADIUS, 10, LIGHT_RADIUS],
  kick: false,
  closeUp: false,
  exploded: false,
}

// The original track as it was in 2019: without its first 18 seconds, and the cuts counted from there
const ORIGINAL_CUES = { start: 18, closeUp: 18, explosion: 35.5 }

const detector = new KickDetector({ threshold: 100, decay: 1 })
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
  state.angle = FRONT
  state.closeUp = state.exploded = state.kick = false
  moveCamera(LARGE, 3)
}

function updateButton() {
  button.setAttribute('aria-pressed', sound.playing)
  button.setAttribute('aria-label', sound.playing ? 'Pause' : 'Play')
}

async function toggle() {
  if (!rehearsal) {
    sound = new Sound(volume.valueAsNumber)
    moveCamera(LARGE, 3)
    rehearsal = firstTrack.then(async (first) => {
      const track = await sound.context.decodeAudioData(await first.response.arrayBuffer())
      cues = first.cues
      sound.setTrack(track, cues.start)
    })
    await rehearsal
    state.started = true
    state.time = 0
    sound.play()
  } else if (state.started) {
    if (sound.playing) sound.pause()
    else sound.play()
  } else return
  updateButton()
}

// Where dropped files are kept. An embedded page may not be allowed to use it.
const openCache = async () => caches.open('pursuit')

// The last file dropped on the page, else the original track, else the track of the experiment. The
// original is not in the repository: it only plays where original.m4a was put next to this file.
async function loadTrack() {
  const dropped = await openCache()
    .then((cache) => cache.match('./dropped'))
    .catch(() => null)
  if (dropped) return { response: dropped, cues: ORIGINAL_CUES }
  const original = await fetch(new URL('./original.m4a', import.meta.url)).catch(() => null)
  if (original?.ok) return { response: original, cues: ORIGINAL_CUES }
  return { response: await fetch(new URL('./track.mp3', import.meta.url)), cues: CUES }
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
    .then((cache) => cache.put('./dropped', new Response(file)))
    .catch(console.warn)
  cues = ORIGINAL_CUES
  sound.setTrack(track, cues.start)
  state.started = true
  restart()
  sound.play()
  updateButton()
}

// Before the music starts, the light goes around the statue with the pointer.
function onPointerMove(event) {
  if (state.started) return
  const angle = radians(45) + (0.5 - event.clientX / window.innerWidth) * 2 * Math.PI
  state.light = [
    Math.cos(angle) * LIGHT_RADIUS,
    (window.innerHeight / 2 - event.clientY) / 20,
    Math.sin(angle) * LIGHT_RADIUS,
  ]
}

function listen(steps) {
  for (let i = 0; i < steps; i++) {
    state.kick = detector.update(sound.getLevel(KICK_HERTZ))
    if (state.kick) state.light[1] = Math.random() * 20 - 10
  }
  if (sound.ended) {
    sound.setTrack(sound.buffer, cues.start)
    restart()
    sound.play()
  }
  if (!state.closeUp && sound.time > cues.closeUp) {
    state.closeUp = true
    state.angle = CLOSE_UP
    moveCamera(FACE, 0.5)
  }
  if (!state.exploded && sound.time > cues.explosion) {
    state.exploded = true
    moveCamera(LARGE, 0.5)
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
  const row = (axis) => [
    (f / aspect) * right[axis],
    f * up[axis],
    depth * back[axis],
    -back[axis],
  ]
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
  const [statuePipeline, shardsPipeline, compositePipeline, reliefPipeline, ...blurPipelines] =
    await Promise.all([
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
                { shaderLocation: 2, offset: 24, format: 'float32x2' },
                { shaderLocation: 3, offset: 32, format: 'float32' },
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
      device.createRenderPipelineAsync({
        layout: layout(samplerLayout, sourceLayout),
        vertex: { module: postModule },
        fragment: {
          module: postModule,
          entryPoint: 'blur',
          constants: { RADIUS: 1 }, // a plain copy, each mip averages the one above
          targets: [{ format: 'rgba8unorm' }],
        },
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
  const paramsBuffer = device.createBuffer({ size: 16, usage: UNIFORM | COPY_DST })
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })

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

  function createRelief(image) {
    const { width, height } = image
    const mipLevelCount = Math.floor(Math.log2(Math.max(width, height))) + 1
    const texture = device.createTexture({
      size: [width, height],
      mipLevelCount,
      format: 'rgba8unorm',
      usage: TEXTURE_BINDING | RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST,
    })
    device.queue.copyExternalImageToTexture({ source: image }, { texture }, [width, height])
    const encoder = device.createCommandEncoder()
    for (let level = 1; level < mipLevelCount; level++) {
      const view = (baseMipLevel) => texture.createView({ baseMipLevel, mipLevelCount: 1 })
      drawFullscreen(encoder, reliefPipeline, view(level), bind(sourceLayout, view(level - 1)))
    }
    device.queue.submit([encoder.finish()])
    return texture.createView()
  }

  const reliefSampler = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  })
  const sceneGroup = bind(
    sceneLayout,
    sceneBuffer,
    pivotsBuffer,
    shardsBuffer,
    createRelief(statue.relief),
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
    if (state.started && running) {
      state.angle += delta * TURN_SPEED
      const steps = Math.floor((pending += delta / FRAME))
      pending -= steps
      listen(steps)
      const angle = state.time * LIGHT_SPEED
      state.light[0] = Math.cos(angle) * LIGHT_RADIUS
      state.light[2] = Math.sin(angle) * LIGHT_RADIUS
    }

    // Floats a little until the music starts
    const float = [1.3, 1.7, 1.1].map((speed, i) => Math.sin(state.time * speed * 0.35 + i * 2) * 0.15)
    const pose = state.kick ? KICK : { ...REST, position: state.started ? REST.position : float }
    const eye = camera.position.map((tween) => tween.value)
    const target = camera.target.map((tween) => tween.value)
    // prettier-ignore
    device.queue.writeBuffer(sceneBuffer, 0, new Float32Array([
      ...viewProjection(eye, target),
      ...eye, pose.scale,
      ...pose.position, state.angle,
      ...state.light, Number(state.exploded),
    ]))
    // prettier-ignore
    device.queue.writeBuffer(paramsBuffer, 0, new Float32Array([
      state.time * TURN_SPEED,
      running ? 1 - (1 - EASING) ** (delta / FRAME) : 0,
      Number(state.exploded),
      0,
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
