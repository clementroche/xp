// Both pictures stay where the sandbox keeps them, out of this repository
const PAPER =
  'https://uploads.codesandbox.io/uploads/user/ae62faf5-49b6-41c3-8a09-ec6b5baebfb9/DOUN-ProxyBizarro+(1).jpg'

// What drives the tear: where the pointer is, or how it moves with ?map=flow
const MAP = new URLSearchParams(window.location.search).get('map') === 'flow' ? 'flowmap' : 'cursormap'
const MAP_SIZE = 512
const MAP_FORMAT = 'rgba16float'
const FRAME = 1000 / 60 // milliseconds, what the two rates below are for
const DISSIPATION = 0.95 // of the map, kept at each frame. Closer to 1 heals slower
const VELOCITY_EASING = 0.5

const canvas = document.querySelector('canvas')
const image = document.querySelector('img')

const pointer = {
  position: undefined, // from 0 to 1, undefined when it is not over the picture
  previous: undefined, // at the last frame
  velocity: [0, 0], // CSS pixels per millisecond
  easedVelocity: [0, 0],
  time: 0,
  moved: false,
}

function onPointerMove(event) {
  const { width, height } = canvas.getBoundingClientRect()
  const position = [event.offsetX / width, event.offsetY / height]
  if (pointer.position) {
    const elapsed = Math.max(14, event.timeStamp - pointer.time)
    pointer.velocity = [
      ((position[0] - pointer.position[0]) * width) / elapsed,
      ((position[1] - pointer.position[1]) * height) / elapsed,
    ]
  }
  pointer.position = position
  pointer.previous ??= position
  pointer.time = event.timeStamp
  pointer.moved = true
}

function onPointerLeave() {
  pointer.position = pointer.previous = undefined
  pointer.velocity = [0, 0]
  pointer.moved = false
}

const loadText = async (path) => (await fetch(new URL(path, import.meta.url))).text()

const loadPaper = async () => (await fetch(PAPER)).blob()

async function createTexture(device, source) {
  const bitmap = await createImageBitmap(source, { colorSpaceConversion: 'none' })
  const size = [bitmap.width, bitmap.height]
  const { TEXTURE_BINDING, COPY_DST, RENDER_ATTACHMENT } = GPUTextureUsage
  const texture = device.createTexture({
    size,
    format: 'rgba8unorm',
    usage: TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT,
  })
  device.queue.copyExternalImageToTexture({ source: bitmap }, { texture }, size)
  return texture
}

async function init() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()

  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  const [noiseCode, tearCode, pictureCode, picture, paper] = await Promise.all([
    loadText('./noise.wgsl'),
    loadText('./tear.wgsl'),
    loadText('./picture.wgsl'),
    image.decode().then(() => createTexture(device, image)),
    loadPaper().then((paper) => createTexture(device, paper)),
  ])
  const createPipeline = (label, code, format) => {
    const module = device.createShaderModule({ label, code: noiseCode + code })
    return device.createRenderPipelineAsync({
      label,
      layout: 'auto',
      vertex: { module },
      fragment: { module, entryPoint: MAP, targets: [{ format }] },
    })
  }
  const [tearPipeline, picturePipeline] = await Promise.all([
    createPipeline('tear', tearCode, MAP_FORMAT),
    createPipeline('picture', pictureCode, format),
  ])

  const paramsBuffer = device.createBuffer({
    size: 40,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  // Each frame reads the map of the last one from one texture and writes it to the other
  const maps = [0, 1].map(() =>
    device
      .createTexture({
        size: [MAP_SIZE, MAP_SIZE],
        format: MAP_FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      })
      .createView(),
  )

  const bind = (pipeline, ...resources) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: resources.map((resource, binding) => ({ binding, resource })),
    })
  const tearGroups = maps.map((map) => bind(tearPipeline, { buffer: paramsBuffer }, map))
  const pictureGroups = maps.map((map) =>
    bind(picturePipeline, sampler, picture.createView(), paper.createView(), map),
  )

  function drawFullscreen(encoder, pipeline, view, group) {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, group)
    pass.draw(3)
    pass.end()
  }

  function resize() {
    const ratio = window.devicePixelRatio
    const limit = device.limits.maxTextureDimension2D
    const width = Math.max(1, Math.min(Math.round(canvas.clientWidth * ratio), limit))
    const height = Math.max(1, Math.min(Math.round(canvas.clientHeight * ratio), limit))
    if (canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height
  }

  let last
  let current = 0

  function frame(now) {
    const frames = Math.min((now - (last ?? now)) / FRAME, 6)
    last = now
    resize()

    if (!pointer.moved) pointer.velocity = [0, 0]
    const easing = 1 - (1 - VELOCITY_EASING) ** frames
    pointer.easedVelocity = pointer.easedVelocity.map(
      (v, i) => v + (pointer.velocity[i] - v) * easing,
    )
    // prettier-ignore
    device.queue.writeBuffer(paramsBuffer, 0, new Float32Array([
      ...(pointer.position ?? [0, 0]),
      ...(pointer.previous ?? [0, 0]),
      ...pointer.easedVelocity,
      canvas.clientWidth / canvas.clientHeight,
      DISSIPATION ** frames,
      Number(pointer.moved), 0,
    ]))
    pointer.previous = pointer.position
    pointer.moved = false

    const encoder = device.createCommandEncoder()
    const next = 1 - current
    drawFullscreen(encoder, tearPipeline, maps[next], tearGroups[current])
    const view = context.getCurrentTexture().createView()
    drawFullscreen(encoder, picturePipeline, view, pictureGroups[next])
    current = next
    device.queue.submit([encoder.finish()])
    requestAnimationFrame(frame)
  }

  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerleave', onPointerLeave)
  requestAnimationFrame(frame)
}

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
