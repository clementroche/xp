// Draws the valley: maps of the land around the camera, then everything that stands on it.

const SIZE = 200 // of the maps. Keep in sync with scene.wgsl
const MAP_TEXELS = 400
const BEHIND = 4 // where the maps start, behind the camera
const GROUND_VERTICES = 200 * 200 * 6
const BLADES = 1400000
const BLADE_VERTICES = 5
const BLADE = [0, 1, 2, 2, 4, 3, 3, 0, 2]
const FLOWERS = 50 * 36 * 48 // columns, rows, then flowers in each cell

const SAMPLES = 4
const FOV = (42 * Math.PI) / 180
const NEAR = 0.5
const FAR = 220
const MAP_FORMAT = 'rgba16float'
const DEPTH_FORMAT = 'depth24plus'

async function load(name) {
  const response = await fetch(new URL(name, import.meta.url))
  if (!response.ok) throw new Error(`Could not load ${name}`)
  return response
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0)
const normalize = (v) => v.map((x) => x / Math.hypot(...v))

function getCamera(eye, target, aspect) {
  const back = normalize(eye.map((v, i) => v - target[i]))
  const right = normalize(cross([0, 1, 0], back))
  const up = cross(back, right)
  // As wide as it is on a square screen when the screen is tall, or the river would be all there is
  const tan = Math.tan(FOV / 2) * Math.max(1, 0.8 / aspect)
  const range = FAR / (NEAR - FAR)
  const rows = [
    [...right, -dot(right, eye)].map((v) => v / (tan * aspect)),
    [...up, -dot(up, eye)].map((v) => v / tan),
    [...back, -dot(back, eye)].map((v, i) => v * range + (i === 3 ? range * NEAR : 0)),
    [...back, -dot(back, eye)].map((v) => -v),
  ]
  return [
    ...[0, 1, 2, 3].flatMap((column) => rows.map((row) => row[column])),
    ...right.map((v) => v * tan * aspect),
    0,
    ...up.map((v) => v * tan),
    0,
    ...back.map((v) => -v),
    0,
    ...eye,
  ]
}

// The image, then half of it, down to a pixel
async function createTexture(device, image) {
  const levels = [image]
  for (let size = image.width / 2; size >= 1; size /= 2) {
    levels.push(
      await createImageBitmap(levels.at(-1), {
        resizeWidth: size,
        resizeHeight: size,
        resizeQuality: 'medium',
      }),
    )
  }
  const texture = device.createTexture({
    size: [image.width, image.height],
    mipLevelCount: levels.length,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  })
  levels.forEach((source, mipLevel) =>
    device.queue.copyExternalImageToTexture({ source }, { texture, mipLevel }, [source.width, source.height]),
  )
  return texture
}

function createBuffer(device, data, usage) {
  const buffer = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST })
  device.queue.writeBuffer(buffer, 0, data)
  return buffer
}

export async function createField(canvas) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()
  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  const [code, gltf, model, image] = await Promise.all([
    load('./scene.wgsl').then((response) => response.text()),
    load('./poppy/poppy.gltf').then((response) => response.json()),
    load('./poppy/poppy.bin').then((response) => response.arrayBuffer()),
    load('./poppy/petals.png')
      .then((response) => response.blob())
      .then((blob) => createImageBitmap(blob, { colorSpaceConversion: 'none' })),
  ])
  const module = device.createShaderModule({ label: 'scene', code })

  const visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE
  const sceneLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility, buffer: {} },
      { binding: 1, visibility, sampler: {} },
    ],
  })
  // The light is made from the land, before there is any light to read
  const landLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility, texture: {} }] })
  const mapsLayout = device.createBindGroupLayout({
    entries: [0, 1, 2].map((binding) => ({ binding, visibility, texture: {} })),
  })
  const flowersLayout = device.createBindGroupLayout({
    entries: [0, 1].map((binding) => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type: 'storage' },
    })),
  })
  const createLayout = (...bindGroupLayouts) => device.createPipelineLayout({ bindGroupLayouts })

  const createMapPipeline = (fragment, ...layouts) =>
    device.createRenderPipelineAsync({
      layout: createLayout(...layouts),
      vertex: { module, entryPoint: 'screenVertex' },
      fragment: { module, entryPoint: fragment, targets: [{ format: MAP_FORMAT }] },
    })
  const fieldLayout = createLayout(sceneLayout, mapsLayout)
  const createPipeline = (vertex, fragment, { buffers, cullMode } = {}) =>
    device.createRenderPipelineAsync({
      layout: fieldLayout,
      vertex: { module, entryPoint: vertex, buffers },
      fragment: { module, entryPoint: fragment, targets: [{ format }] },
      primitive: { cullMode },
      depthStencil: { format: DEPTH_FORMAT, depthCompare: 'less-equal', depthWriteEnabled: true },
      multisample: { count: SAMPLES },
    })

  // From the glTF file, one buffer for the vertices and the indices
  const [vertexView, indexView] = gltf.bufferViews
  const poppyBuffers = [
    {
      arrayStride: vertexView.byteStride,
      attributes: [
        { shaderLocation: 0, offset: gltf.accessors[0].byteOffset ?? 0, format: 'float32x3' },
        { shaderLocation: 1, offset: gltf.accessors[1].byteOffset, format: 'float32x2' },
      ],
    },
    {
      arrayStride: 4,
      stepMode: 'instance',
      attributes: [{ shaderLocation: 2, offset: 0, format: 'uint32' }],
    },
  ]

  const [land, light, sky, ground, grass, poppies, water, list] = await Promise.all([
    createMapPipeline('landFragment', sceneLayout),
    createMapPipeline('lightFragment', sceneLayout, landLayout),
    createPipeline('screenVertex', 'skyFragment'),
    createPipeline('groundVertex', 'groundFragment'),
    createPipeline('grassVertex', 'grassFragment'),
    createPipeline('poppyVertex', 'poppyFragment', { buffers: poppyBuffers, cullMode: 'back' }),
    createPipeline('waterVertex', 'waterFragment'),
    device.createComputePipelineAsync({
      layout: createLayout(sceneLayout, mapsLayout, flowersLayout),
      compute: { module, entryPoint: 'listFlowers' },
    }),
  ])

  const { VERTEX, INDEX, UNIFORM, STORAGE, INDIRECT, COPY_DST } = GPUBufferUsage
  const poppyModel = createBuffer(device, model, VERTEX | INDEX)
  const bladeIndices = createBuffer(
    device,
    new Uint32Array(BLADES * BLADE.length).map(
      (_, i) => Math.floor(i / BLADE.length) * BLADE_VERTICES + BLADE[i % BLADE.length],
    ),
    INDEX,
  )
  const sceneBuffer = device.createBuffer({ size: 144, usage: UNIFORM | COPY_DST })

  // The arguments of the draw. The shader counts the instances.
  const noFlowers = new Uint32Array([gltf.accessors[2].count, 0, 0, 0, 0])
  const flowersDraw = createBuffer(device, noFlowers, STORAGE | INDIRECT)
  const visibleFlowers = device.createBuffer({ size: FLOWERS * 4, usage: STORAGE | VERTEX })

  const createMap = () =>
    device
      .createTexture({
        size: [MAP_TEXELS, MAP_TEXELS],
        format: MAP_FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      })
      .createView()
  const landMap = createMap()
  const lightMap = createMap()

  const bind = (layout, ...resources) =>
    device.createBindGroup({
      layout,
      entries: resources.map((resource, binding) => ({ binding, resource })),
    })
  const sceneGroup = bind(
    sceneLayout,
    { buffer: sceneBuffer },
    device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }),
  )
  const landGroup = bind(landLayout, landMap)
  const mapsGroup = bind(mapsLayout, landMap, lightMap, (await createTexture(device, image)).createView())
  const flowersGroup = bind(flowersLayout, { buffer: flowersDraw }, { buffer: visibleFlowers })

  let color
  let depth

  function resize() {
    const ratio = Math.min(window.devicePixelRatio, 2)
    const limit = device.limits.maxTextureDimension2D
    const [width, height] = [canvas.clientWidth, canvas.clientHeight].map((size) =>
      Math.max(1, Math.min(Math.round(size * ratio), limit)),
    )
    if (color && canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height
    color?.destroy()
    depth?.destroy()
    const target = { size: [width, height], sampleCount: SAMPLES, usage: GPUTextureUsage.RENDER_ATTACHMENT }
    color = device.createTexture({ ...target, format })
    depth = device.createTexture({ ...target, format: DEPTH_FORMAT })
  }

  // `eye` and `target` are relative to where the camera is along the valley
  return function draw({ time, travelled, eye, target }) {
    resize()
    const camera = getCamera(eye, target, canvas.width / canvas.height)
    // By whole steps, or the land would shiver as the maps move
    const start = Math.floor(travelled - BEHIND)
    device.queue.writeBuffer(sceneBuffer, 0, new Float32Array([...camera, time, travelled, start, 0, 0]))

    const encoder = device.createCommandEncoder()
    const drawMap = (view, pipeline, ...groups) => {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
      })
      pass.setPipeline(pipeline)
      groups.forEach((group, i) => pass.setBindGroup(i, group))
      pass.draw(3)
      pass.end()
    }
    drawMap(landMap, land, sceneGroup)
    drawMap(lightMap, light, sceneGroup, landGroup)

    device.queue.writeBuffer(flowersDraw, 0, noFlowers)
    const listing = encoder.beginComputePass()
    listing.setPipeline(list)
    ;[sceneGroup, mapsGroup, flowersGroup].forEach((group, i) => listing.setBindGroup(i, group))
    listing.dispatchWorkgroups(Math.ceil(FLOWERS / 64))
    listing.end()

    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: color.createView(),
          resolveTarget: context.getCurrentTexture().createView(),
          loadOp: 'clear',
          storeOp: 'discard',
        },
      ],
      depthStencilAttachment: {
        view: depth.createView(),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
      },
    })
    pass.setBindGroup(0, sceneGroup)
    pass.setBindGroup(1, mapsGroup)
    pass.setPipeline(poppies)
    pass.setVertexBuffer(0, poppyModel, vertexView.byteOffset ?? 0, vertexView.byteLength)
    pass.setIndexBuffer(poppyModel, 'uint16', indexView.byteOffset, indexView.byteLength)
    pass.setVertexBuffer(1, visibleFlowers)
    pass.drawIndexedIndirect(flowersDraw, 0)
    pass.setPipeline(grass)
    pass.setIndexBuffer(bladeIndices, 'uint32')
    pass.drawIndexed(BLADES * BLADE.length)
    pass.setPipeline(ground)
    pass.draw(GROUND_VERTICES)
    pass.setPipeline(water)
    pass.draw(6)
    pass.setPipeline(sky)
    pass.draw(3)
    pass.end()
    device.queue.submit([encoder.finish()])
  }
}
