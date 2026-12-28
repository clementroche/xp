import { isCameraAllowed, openCamera } from './camera.js'
import { CHARSETS, drawGlyphs } from './glyphs.js'

const CELLS = 48 // on a side. These two are in portrait.wgsl too.
const SAMPLES = 8

// Everyone gets the same framing: the height of the face over the picture, and how much lower than the
// middle it is
const FACE = 0.5
const DROP = 0.1
const EASING = 7.7 // per second. The face that MediaPipe finds shakes a little.

// The debug panel changes these
const settings = {
  charset: 'blocks',
  brightness: 1,
  contrast: 1,
  saturation: 1,
  gamma: 1,
  sigma: 1,
  spread: 1.6,
  amount: 1,
  threshold: 0.05,
  coverage: 0.15,
  smoothing: 0.15, // seconds
  hold: 0.4,
  view: 'camera',
  opacity: 0,
}
const VIEWS = ['camera', 'cells', 'detail', 'edges', 'angles', 'votes']

const NO_WEBGPU = 'WebGPU is not available'

const canvas = document.querySelector('canvas')
const button = document.querySelector('button')
const message = document.querySelector('.message')
const isLocal = /(^|\.)local(host)?$|^127\.0\.0\.1$/.test(location.hostname)

// The part of the camera that shows, from 0 to 1
const crop = { x: 0.5, y: 0.5, height: 1 }
let face // the last one seen, as the model misses some frames

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

function getTargetCrop(aspect) {
  // A square on the screen is not one from 0 to 1. A tall camera is cropped by its width.
  const height = Math.min(face ? face.height / FACE : 1, 1, aspect)
  const width = height / aspect
  // Never out of the camera: a face at its edge leaves the middle instead
  return {
    x: clamp(face?.x ?? 0.5, width / 2, 1 - width / 2),
    y: clamp((face?.y ?? 0.5) - (face ? DROP * height : 0), height / 2, 1 - height / 2),
    height,
  }
}

// The face that MediaPipe finds shakes, and the characters with it: it has to move by more than this part
// of its height
const SLACK = 0.03

function followFace(found) {
  if (!face) return (face = { ...found })
  const slack = SLACK * face.height
  for (const key in face) {
    const move = found[key] - face[key]
    face[key] += Math.sign(move) * Math.max(Math.abs(move) - slack, 0)
  }
}

function moveCrop(aspect, easing) {
  const target = getTargetCrop(aspect)
  for (const key in crop) crop[key] += (target[key] - crop[key]) * easing
}

let isStopped = false
function stop(reason) {
  if (isStopped) return
  isStopped = true
  message.textContent = reason
  canvas.hidden = true
  document.body.classList.remove('waiting')
}

async function createRenderer() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error(NO_WEBGPU)
  const device = await adapter.requestDevice()
  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  device.lost.then(() => stop('The graphics card stopped. Reload the page to start again.'))

  const response = await fetch(new URL('./portrait.wgsl', import.meta.url))
  if (!response.ok) throw new Error('Could not load portrait.wgsl')
  const module = device.createShaderModule({ code: await response.text() })
  const createPipeline = (entryPoint, ...formats) =>
    device.createRenderPipelineAsync({
      label: entryPoint,
      layout: 'auto',
      vertex: { module },
      fragment: { module, entryPoint, targets: formats.map((format) => ({ format })) },
    })
  const [lightPipeline, detailPipeline, edgesPipeline, choosePipeline, drawPipeline] =
    await Promise.all([
      createPipeline('find_light', 'r16float'),
      createPipeline('find_detail', 'r16float'),
      createPipeline('find_edges', 'rg16float'),
      createPipeline('choose', 'rgba16float', 'rgba16float'),
      createPipeline('draw', format),
    ])

  const { COPY_DST, RENDER_ATTACHMENT, TEXTURE_BINDING } = GPUTextureUsage
  const createTexture = (size, format, usage) =>
    device.createTexture({ size, format, usage: usage | TEXTURE_BINDING })
  const createTarget = (size, format) => createTexture([size, size], format, RENDER_ATTACHMENT)
  const light = createTarget(CELLS * SAMPLES, 'r16float')
  const detail = createTarget(CELLS * SAMPLES, 'r16float')
  const edges = createTarget(CELLS * SAMPLES, 'rg16float')
  // Two of each: one keeps the frame before
  const createPair = () => [0, 1].map(() => createTarget(CELLS, 'rgba16float'))
  const votes = createPair()
  const characters = createPair()
  let camera
  let glyphs
  // Everything is a person until the model says otherwise
  let mask = createTexture([1, 1], 'r8unorm', COPY_DST)
  device.queue.writeTexture({ texture: mask }, new Uint8Array([255]), {}, [1, 1])

  const linear = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  const uniforms = device.createBuffer({
    size: 80,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })

  let passes // for each of the two
  let turn = 0
  let isFirst = true
  function createPasses(turn) {
    // Under their numbers in portrait.wgsl
    const resources = [{ buffer: uniforms }, linear]
    const textures = [camera, mask, light, detail, edges, characters[turn], glyphs]
    textures.push(votes[1 - turn], characters[1 - turn])
    resources.push(...textures.map((texture) => texture.createView()))
    const createPass = (pipeline, targets, bindings) => ({
      pipeline,
      views: targets.map((texture) => texture.createView()), // or the canvas
      group: device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: bindings.map((binding) => ({ binding, resource: resources[binding] })),
      }),
    })
    return [
      createPass(lightPipeline, [light], [0, 1, 2]),
      createPass(detailPipeline, [detail], [0, 4]),
      createPass(edgesPipeline, [edges], [5]),
      createPass(choosePipeline, [votes[turn], characters[turn]], [0, 1, 3, 4, 6, 9, 10]),
      createPass(drawPipeline, [], [0, 1, 2, 5, 6, 7, 8]),
    ]
  }

  // Through a canvas, which applies the rotation that tablets and phones ask for. A video copied straight
  // to a texture can lie on its side.
  const upright = document.createElement('canvas').getContext('2d')
  function setCamera(video) {
    const size = [video.videoWidth, video.videoHeight]
    if (camera?.width !== size[0] || camera.height !== size[1]) {
      camera?.destroy()
      camera = createTexture(size, 'rgba8unorm-srgb', COPY_DST | RENDER_ATTACHMENT)
      ;[upright.canvas.width, upright.canvas.height] = size
      passes = null
    }
    upright.drawImage(video, 0, 0)
    device.queue.copyExternalImageToTexture({ source: upright.canvas }, { texture: camera }, size)
  }

  function setMask({ data, width, height }) {
    if (mask.width !== width || mask.height !== height) {
      mask.destroy()
      mask = createTexture([width, height], 'r8unorm', COPY_DST)
      passes = null
    }
    device.queue.writeTexture({ texture: mask }, data, { bytesPerRow: width }, [width, height])
  }

  // Cells of whole pixels, for sharp characters
  let cell
  let charset
  function updateGlyphs() {
    const ratio = window.devicePixelRatio
    const side = Math.min(window.innerWidth, window.innerHeight) * ratio
    const limit = Math.floor(device.limits.maxTextureDimension2D / CELLS)
    const size = clamp(Math.floor(side / CELLS), 1, limit)
    canvas.style.width = canvas.style.height = `${(size * CELLS) / ratio}px`
    // On whole pixels too, or the browser blurs the characters
    const center = (length) => `${Math.floor((length * ratio - size * CELLS) / 2) / ratio}px`
    canvas.style.left = center(window.innerWidth)
    canvas.style.top = center(window.innerHeight)
    if (size === cell && settings.charset === charset) return
    cell = size
    charset = settings.charset
    canvas.width = canvas.height = size * CELLS
    const source = drawGlyphs(CHARSETS[charset], size)
    const extent = [source.width, source.height]
    glyphs?.destroy()
    glyphs = createTexture(extent, 'rgba8unorm', COPY_DST | RENDER_ATTACHMENT)
    device.queue.copyExternalImageToTexture({ source }, { texture: glyphs }, extent)
    passes = null
  }

  function draw(delta) {
    updateGlyphs()
    passes ??= [createPasses(0), createPasses(1)]
    turn = 1 - turn
    const { brightness, contrast, saturation, gamma, view, opacity } = settings
    const { sigma, spread, amount, threshold, coverage, smoothing, hold } = settings
    const blend = isFirst || !smoothing ? 1 : 1 - Math.exp(-delta / smoothing)
    isFirst = false
    // prettier-ignore
    device.queue.writeBuffer(uniforms, 0, new Float32Array([
      crop.x, crop.y, (crop.height * camera.height) / camera.width, crop.height,
      brightness, contrast, saturation, gamma,
      sigma, spread, amount, threshold,
      coverage, CHARSETS[charset].length, cell, VIEWS.indexOf(view),
      opacity, blend, hold,
    ]))
    const encoder = device.createCommandEncoder()
    for (const { pipeline, views, group } of passes[turn]) {
      const targets = views.length ? views : [context.getCurrentTexture().createView()]
      const pass = encoder.beginRenderPass({
        colorAttachments: targets.map((view) => ({ view, loadOp: 'clear', storeOp: 'store' })),
      })
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, group)
      pass.draw(3)
      pass.end()
    }
    device.queue.submit([encoder.finish()])
  }

  return { setCamera, setMask, draw }
}

const ERRORS = {
  NotAllowedError: 'The camera is blocked. Allow it for this page in your browser, then try again.',
  NotFoundError: 'No camera found. Plug one in, then try again.',
  NotReadableError: 'The camera is busy. Close the other app that uses it, then try again.',
}

function wait() {
  document.body.classList.add('waiting')
  return new Promise((resolve) => button.addEventListener('click', resolve, { once: true }))
}

// Until there is one
async function getVideo() {
  if (!(await isCameraAllowed())) await wait()
  while (true) {
    document.body.classList.remove('waiting')
    try {
      return await openCamera()
    } catch (error) {
      console.error(error)
      document.querySelector('.start p').textContent =
        ERRORS[error.name] ?? 'The camera did not start. Try again.'
      await wait()
    }
  }
}

async function init() {
  const renderer = await createRenderer()
  const video = await getVideo()
  video.srcObject
    .getVideoTracks()[0]
    .addEventListener('ended', () => stop('The camera stopped. Reload the page to start again.'))

  let finder
  import('./person.js')
    .then(({ createPersonFinder }) =>
      createPersonFinder(video, {
        onFace: followFace,
        onMask: renderer.setMask,
      }),
    )
    .then((created) => (finder = created))
    // The portrait goes on, with its background
    .catch(console.error)

  if (isLocal) {
    const lists = { charset: Object.keys(CHARSETS), view: VIEWS }
    import('./debug.js')
      .then(({ createDebugger }) => createDebugger(settings, lists))
      .catch(console.error)
  }

  let isNew = true
  function onVideoFrame() {
    isNew = true
    video.requestVideoFrameCallback(onVideoFrame)
  }
  video.requestVideoFrameCallback(onVideoFrame)

  Object.assign(crop, getTargetCrop(video.videoWidth / video.videoHeight))
  let last = performance.now()
  function frame(now) {
    if (isStopped) return
    requestAnimationFrame(frame)
    if (!video.videoWidth) return
    const delta = Math.min(Math.max(now - last, 0) / 1000, 0.1)
    last = now
    if (isNew) renderer.setCamera(video)
    isNew = false
    moveCrop(video.videoWidth / video.videoHeight, 1 - Math.exp(-delta * EASING))
    renderer.draw(delta)
    // Last, so that the portrait goes on if it fails
    finder?.update(now)
  }
  requestAnimationFrame(frame)
}

init().catch((error) => {
  console.error(error)
  stop(
    error.message === NO_WEBGPU
      ? 'This experiment needs a browser with WebGPU.'
      : 'Something went wrong. Reload the page to try again.',
  )
})
