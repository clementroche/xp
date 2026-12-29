import { CELL_SIZE, createAlphabet } from './alphabet.js'
import { settings } from './settings.js'
import { createShapes } from './shapes.js'
import { Tween } from './tween.js'
import { conjugate, mix, multiply, normalize, rotate, turn } from './vector.js'
import { createWriter, FLOATS } from './writer.js'

const DEPTH = 2 // that the shapes stay in, around their center
const DRAG = 0.006 // radians per CSS pixel
const MOST_LETTERS = 4096
const CLICK = 6 // CSS pixels, further is a drag

const canvas = document.querySelector('canvas')
const input = document.querySelector('input')
const button = document.querySelector('button')
const still = matchMedia('(prefers-reduced-motion: reduce)')

const linear = (t) => t
const toColor = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

const orient = ([x, y, z]) =>
  multiply(turn([1, 0, 0], x), multiply(turn([0, 0, 1], z), turn([0, 1, 0], y)))

async function init() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()
  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  const [code] = await Promise.all([
    fetch(new URL('./text.wgsl', import.meta.url)).then((response) => response.text()),
    document.fonts.load('700 16px Archivo'),
  ])
  const module = device.createShaderModule({ code })
  const [shapePipeline, letterPipeline] = await Promise.all([
    device.createRenderPipelineAsync({
      label: 'shape',
      layout: 'auto',
      vertex: {
        module,
        entryPoint: 'vertexShape',
        buffers: [
          { arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] },
        ],
      },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    }),
    device.createRenderPipelineAsync({
      label: 'letter',
      layout: 'auto',
      vertex: { module, entryPoint: 'vertexLetter' },
      fragment: {
        module,
        entryPoint: 'fragmentLetter',
        targets: [
          {
            format,
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
            },
          },
        ],
      },
      primitive: { topology: 'triangle-strip' },
    }),
  ])

  const createBuffer = (size, usage) =>
    device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST })
  function upload(array, usage) {
    const buffer = createBuffer(array.byteLength, usage)
    device.queue.writeBuffer(buffer, 0, array)
    return buffer
  }

  const shapes = createShapes().map((shape) => {
    const positions = []
    const indices = []
    for (const mesh of [...shape.round, ...shape.flat]) {
      const first = positions.length / 3
      positions.push(...mesh.positions.flat())
      for (const triangle of mesh.triangles) indices.push(...triangle.map((i) => i + first))
    }
    return {
      name: shape.name,
      color: shape.color,
      rotation: orient(shape.view),
      write: createWriter(shape),
      vertices: upload(Float32Array.from(positions), GPUBufferUsage.VERTEX),
      indices: upload(Uint32Array.from(indices), GPUBufferUsage.INDEX),
      count: indices.length,
    }
  })

  const alphabet = createAlphabet(device)
  const sampler = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
  })
  const uniforms = createBuffer(64, GPUBufferUsage.UNIFORM)

  // One for the shape that leaves, one for the shape that is there
  const layers = [0, 1].map(() => {
    const camera = createBuffer(80, GPUBufferUsage.UNIFORM)
    return {
      camera,
      cameraGroup: device.createBindGroup({
        layout: shapePipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: camera } }],
      }),
      letters: createBuffer(MOST_LETTERS * FLOATS * 4, GPUBufferUsage.STORAGE),
      data: new Float32Array(MOST_LETTERS * FLOATS),
      count: 0,
      depth: undefined,
    }
  })

  let text = alphabet.write(input.value)
  let current = shapes.findIndex(({ name }) => name === settings.object)
  let last = current
  const change = new Tween(1)
  const velocity = [0, 0] // radians per second
  let dragged // where the pointer was
  let travelled = 0
  let letterGroup

  function resize() {
    const limit = device.limits.maxTextureDimension2D
    const ratio = window.devicePixelRatio
    const width = Math.max(1, Math.min(Math.round(canvas.clientWidth * ratio), limit))
    const height = Math.max(1, Math.min(Math.round(canvas.clientHeight * ratio), limit))
    if (letterGroup && canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height
    for (const layer of layers) {
      layer.depth?.destroy()
      layer.depth = device.createTexture({
        size: [width, height],
        format: 'depth32float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      })
    }
    letterGroup = device.createBindGroup({
      layout: letterPipeline.getBindGroupLayout(0),
      entries: [
        { buffer: uniforms },
        { buffer: layers[0].letters },
        { buffer: layers[1].letters },
        layers[0].depth.createView(),
        layers[1].depth.createView(),
        alphabet.texture.createView(),
        sampler,
      ].map((resource, binding) => ({ binding, resource })),
    })
  }

  // The shape stays straight, and the camera goes around it
  function createCamera(rotation) {
    const [width, height] = [canvas.clientWidth, canvas.clientHeight]
    const back = conjugate(rotation)
    return {
      eye: rotate(back, [0, 0, settings.distance]),
      right: rotate(back, [1, 0, 0]),
      up: rotate(back, [0, 1, 0]),
      forward: rotate(back, [0, 0, -1]),
      focal: Math.min(width, height * 0.9) * settings.zoom * settings.distance,
      center: [width / 2, height * 0.47],
      size: [width, height],
      near: settings.distance - DEPTH,
      far: settings.distance + DEPTH,
    }
  }

  function drawShape(encoder, shape, layer, delta) {
    const camera = createCamera(shape.rotation)
    layer.count = shape.write(camera, text, delta, layer.data)
    device.queue.writeBuffer(layer.letters, 0, layer.data, 0, layer.count * FLOATS)
    device.queue.writeBuffer(
      layer.camera,
      0,
      Float32Array.from([
        ...camera.eye,
        camera.focal,
        ...camera.right,
        camera.near,
        ...camera.up,
        camera.far,
        ...camera.forward,
        0,
        ...camera.size,
        ...camera.center,
      ]),
    )
    const pass = encoder.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: {
        view: layer.depth.createView(),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    })
    pass.setPipeline(shapePipeline)
    pass.setBindGroup(0, layer.cameraGroup)
    pass.setVertexBuffer(0, shape.vertices)
    pass.setIndexBuffer(shape.indices, 'uint32')
    pass.drawIndexed(shape.count)
    pass.end()
  }

  function move(delta) {
    if (!dragged) {
      const slow = Math.exp(-delta * 2.5)
      velocity[0] *= slow
      velocity[1] *= slow
    }
    if (dragged) return
    turnShapes((rotation) => {
      const spun = still.matches
        ? rotation
        : multiply(rotation, turn([0, 1, 0], settings.spin * delta))
      return multiply(dragBy(velocity[0] * delta, velocity[1] * delta), spun)
    })
  }

  const dragBy = (x, y) => multiply(turn([1, 0, 0], x), turn([0, 1, 0], y))

  function turnShapes(update) {
    for (const index of new Set([current, last]))
      shapes[index].rotation = normalize(update(shapes[index].rotation))
  }

  function next(step = 1) {
    if (change.value < 1) return
    settings.object = shapes[(current + step + shapes.length) % shapes.length].name
  }

  // Once the last change is over
  function follow() {
    if (change.value < 1 || settings.object === shapes[current].name) return
    last = current
    current = shapes.findIndex(({ name }) => name === settings.object)
    change.value = 0
    change.to(1, still.matches ? 0.001 : settings.duration, linear)
    button.textContent = settings.object
  }

  let time

  function frame(now) {
    const delta = Math.min((now - (time ?? now)) / 1000, 0.1)
    time = now
    resize()
    follow()
    change.update(delta)
    move(delta)

    const encoder = device.createCommandEncoder()
    const flow = still.matches ? 0 : delta
    if (change.value < 1) drawShape(encoder, shapes[last], layers[0], flow)
    else layers[0].count = 0
    drawShape(encoder, shapes[current], layers[1], flow)

    device.queue.writeBuffer(
      uniforms,
      0,
      Float32Array.from([
        canvas.clientWidth,
        canvas.clientHeight,
        layers[0].count,
        layers[1].count,
        change.value,
        alphabet.cell,
        CELL_SIZE,
        settings.hidden,
        ...toColor(settings.ink),
        settings.bend,
        settings.delay,
      ]),
    )
    const amount = Math.min(Math.max((change.value - 0.25) * 2, 0), 1)
    const [r, g, b] = mix(
      ...[last, current].map((index) => toColor(settings[shapes[index].color])),
      amount,
    )
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: context.getCurrentTexture().createView(),
          clearValue: [r, g, b, 1],
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    })
    pass.setPipeline(letterPipeline)
    pass.setBindGroup(0, letterGroup)
    pass.draw(4, Math.max(layers[0].count, layers[1].count))
    pass.end()
    device.queue.submit([encoder.finish()])
    requestAnimationFrame(frame)
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return
    canvas.setPointerCapture(event.pointerId)
    dragged = [event.clientX, event.clientY, event.timeStamp]
    travelled = 0
    velocity.fill(0)
  })
  canvas.addEventListener('pointermove', (event) => {
    if (!dragged || !event.isPrimary) return
    const [x, y] = [event.clientX - dragged[0], event.clientY - dragged[1]]
    const elapsed = Math.max(event.timeStamp - dragged[2], 4) / 1000
    dragged = [event.clientX, event.clientY, event.timeStamp]
    travelled += Math.hypot(x, y)
    if (travelled < CLICK) return
    turnShapes((rotation) => multiply(dragBy(y * DRAG, x * DRAG), rotation))
    velocity[0] += ((y * DRAG) / elapsed - velocity[0]) * 0.4
    velocity[1] += ((x * DRAG) / elapsed - velocity[1]) * 0.4
  })
  canvas.addEventListener('pointerup', (event) => {
    if (!dragged || !event.isPrimary) return
    if (event.timeStamp - dragged[2] > 80) velocity.fill(0) // it stopped before it left
    dragged = undefined
    if (travelled < CLICK) next()
  })
  canvas.addEventListener('pointercancel', () => {
    dragged = undefined
  })
  button.addEventListener('click', () => next())
  input.form.addEventListener('submit', (event) => event.preventDefault())
  input.addEventListener('input', () => {
    if (input.value.trim()) text = alphabet.write(input.value)
  })
  window.addEventListener('keydown', (event) => {
    if (event.target !== document.body && event.target !== button) return
    if (event.key === 'ArrowRight') next()
    if (event.key === 'ArrowLeft') next(-1)
  })

  button.textContent = settings.object
  requestAnimationFrame(frame)

  if (/^(localhost|127\.0\.0\.1|\[::1\]|.+\.(local|localhost))$/.test(location.hostname)) {
    const { createDebugger } = await import('./debug.js')
    await createDebugger(settings, {
      objects: shapes.map(({ name }) => name),
      countLetters: () => layers[1].count,
      onText: () => {
        text = alphabet.write(input.value.trim() || input.defaultValue)
      },
    }).catch(console.error)
  }
}

init().catch((error) => {
  console.error(error)
  document.body.classList.add('unsupported')
})
