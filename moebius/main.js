import { createFluid } from './fluid.js'
import { createTear } from './tear.js'

// Both pictures stay where the sandbox keeps them, out of this repository
const PAPER =
  'https://uploads.codesandbox.io/uploads/user/ae62faf5-49b6-41c3-8a09-ec6b5baebfb9/DOUN-ProxyBizarro+(1).jpg'

// What the pointer tears the picture with: a stamp, or a fluid with ?map=fluid
const MAP = new URLSearchParams(window.location.search).get('map') === 'fluid' ? 'fluid' : 'stamp'
const FRAME = 1000 / 60 // milliseconds

const canvas = document.querySelector('canvas')
const image = document.querySelector('img')

const pointer = {
  position: undefined, // from 0 to 1, undefined when it is not over the picture
  previous: undefined, // at the last frame
  velocity: [0, 0], // CSS pixels per millisecond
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

  const [noiseCode, mapCode, pictureCode, picture, paper] = await Promise.all([
    loadText('./noise.wgsl'),
    loadText(MAP === 'fluid' ? './fluid.wgsl' : './tear.wgsl'),
    loadText('./picture.wgsl'),
    image.decode().then(() => createTexture(device, image)),
    loadPaper().then((paper) => createTexture(device, paper)),
  ])
  const module = device.createShaderModule({ label: 'picture', code: noiseCode + pictureCode })
  const [map, pipeline] = await Promise.all([
    MAP === 'fluid' ? createFluid(device, mapCode) : createTear(device, noiseCode + mapCode),
    device.createRenderPipelineAsync({
      label: 'picture',
      layout: 'auto',
      vertex: { module },
      fragment: { module, entryPoint: MAP, targets: [{ format }] },
    }),
  ])

  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  const groups = map.views.map((view) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [sampler, picture.createView(), paper.createView(), view].map(
        (resource, binding) => ({ binding, resource }),
      ),
    }),
  )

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

  function frame(now) {
    const frames = Math.min((now - (last ?? now)) / FRAME, 6)
    last = now
    resize()

    const encoder = device.createCommandEncoder()
    const size = [canvas.clientWidth, canvas.clientHeight]
    const current = map.update(encoder, pointer, size, frames)
    pointer.previous = pointer.position
    pointer.moved = false

    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' },
      ],
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, groups[current])
    pass.draw(3)
    pass.end()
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
