// Draws the field: a land that never repeats, its grass, the poppies and the butterflies.

const FIELD = 64 // keep in sync with scene.wgsl
const LAND_SIZE = FIELD * 2 // texels
const GROUND_VERTICES = FIELD * FIELD * 6
const BLADES = FIELD * 5000
const BLADE_VERTICES = 5
const BLADE = [0, 1, 2, 2, 4, 3, 3, 0, 2]
export const POPPIES = FIELD * 30
const BUTTERFLIES = FIELD
const FLUTTER = 0.002 // how far a butterfly wanders in one frame at 60 per second

const SAMPLES = 4
const SKY = [235 / 255, 230 / 255, 224 / 255, 1]
const FOV = (37 * Math.PI) / 180
const NEAR = 1
const FAR = FIELD
const LAND_FORMAT = 'rg16float'
const DEPTH_FORMAT = 'depth24plus'
const PICK_FORMAT = 'r32uint'

async function load(name) {
  const response = await fetch(new URL(name, import.meta.url))
  if (!response.ok) throw new Error(`Could not load ${name}`)
  return response
}

const loadImage = async (name) =>
  createImageBitmap(await (await load(name)).blob(), { colorSpaceConversion: 'none' })

const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0)
const normalize = (v) => v.map((x) => x / Math.hypot(...v))

// Both matrices of a camera that looks at the centre of the field
function getMatrices(position, aspect) {
  const back = normalize(position)
  const right = normalize(cross([0, 1, 0], back))
  const up = cross(back, right)
  const axes = [right, up, back]
  const view = [0, 1, 2].flatMap((i) => [...axes.map((axis) => axis[i]), 0])
  view.push(...axes.map((axis) => -dot(axis, position)), 1)

  const scale = 1 / Math.tan(FOV / 2)
  const range = FAR / (NEAR - FAR)
  const viewProjection = [0, 4, 8, 12].flatMap((i) => [
    (view[i] * scale) / aspect,
    view[i + 1] * scale,
    view[i + 2] * range + view[i + 3] * range * NEAR,
    -view[i + 2],
  ])
  return [...viewProjection, ...view]
}

function createTexture(device, layers) {
  const { width, height } = layers[0][0]
  const texture = device.createTexture({
    size: [width, height, layers.length],
    mipLevelCount: layers[0].length,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  })
  layers.forEach((levels, layer) =>
    levels.forEach((source, mipLevel) =>
      device.queue.copyExternalImageToTexture(
        { source },
        { texture, mipLevel, origin: [0, 0, layer] },
        [source.width, source.height],
      ),
    ),
  )
  return texture
}

// The image, then half of it, down to a pixel
async function createMipmaps(image) {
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
  return levels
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

  const [code, gltf, model, petals, hoveredPetals, butterflyImage] = await Promise.all([
    load('./scene.wgsl').then((response) => response.text()),
    load('./poppy/poppy.gltf').then((response) => response.json()),
    load('./poppy/poppy.bin').then((response) => response.arrayBuffer()),
    loadImage('./poppy/petals.png').then(createMipmaps),
    loadImage('./poppy/petals-hover.png').then(createMipmaps),
    loadImage('./butterfly.png'),
  ])
  const module = device.createShaderModule({ label: 'scene', code })

  const { VERTEX, FRAGMENT } = GPUShaderStage
  const sceneLayout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} }],
  })
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} },
      { binding: 1, visibility: VERTEX | FRAGMENT, sampler: {} },
      { binding: 2, visibility: FRAGMENT, sampler: {} },
      { binding: 3, visibility: VERTEX, texture: {} },
      { binding: 4, visibility: FRAGMENT, texture: { viewDimension: '2d-array' } },
      { binding: 5, visibility: FRAGMENT, texture: {} },
    ],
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
      arrayStride: 20,
      stepMode: 'instance',
      attributes: [
        { shaderLocation: 2, offset: 0, format: 'float32x4' },
        { shaderLocation: 3, offset: 16, format: 'float32' },
      ],
    },
  ]
  const butterflyBuffers = [
    {
      arrayStride: 16,
      stepMode: 'instance',
      attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }],
    },
  ]
  const blend = {
    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  }

  const createPipeline = (vertex, fragment, { buffers, cullMode, blend, picks } = {}) =>
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      vertex: { module, entryPoint: vertex, buffers },
      fragment: {
        module,
        entryPoint: fragment,
        targets: [picks ? { format: PICK_FORMAT } : { format, blend }],
      },
      primitive: { cullMode },
      depthStencil: { format: DEPTH_FORMAT, depthCompare: 'less-equal', depthWriteEnabled: true },
      multisample: { count: picks ? 1 : SAMPLES },
    })

  const poppyOptions = { buffers: poppyBuffers, cullMode: 'back' }
  const [land, ground, grass, poppies, butterflies, pickGround, pickGrass, pickPoppies] =
    await Promise.all([
      device.createRenderPipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: [sceneLayout] }),
        vertex: { module, entryPoint: 'landVertex' },
        fragment: { module, entryPoint: 'landFragment', targets: [{ format: LAND_FORMAT }] },
      }),
      createPipeline('groundVertex', 'groundFragment'),
      createPipeline('grassVertex', 'grassFragment'),
      createPipeline('poppyVertex', 'poppyFragment', poppyOptions),
      createPipeline('butterflyVertex', 'butterflyFragment', { buffers: butterflyBuffers, blend }),
      createPipeline('groundVertex', 'pickNothing', { picks: true }),
      createPipeline('grassVertex', 'pickNothing', { picks: true }),
      createPipeline('poppyVertex', 'pickPoppy', { ...poppyOptions, picks: true }),
    ])

  const { VERTEX: VERTICES, INDEX, UNIFORM, COPY_DST, MAP_READ } = GPUBufferUsage
  const poppyModel = createBuffer(device, model, VERTICES | INDEX)
  const poppyPlaces = createBuffer(
    device,
    new Float32Array(
      Array.from({ length: POPPIES }, () => [
        Math.random(),
        Math.random(),
        Math.random() * Math.PI * 0.7,
        1.5 + Math.random() * 0.5,
        0.75 + Math.random() * 0.2,
      ]).flat(),
    ),
    VERTICES,
  )
  const butterflyData = new Float32Array(BUTTERFLIES * 4).map((_, i) =>
    i % 4 === 3 ? Math.random() * Math.PI : Math.random(),
  )
  const butterflyPlaces = createBuffer(device, butterflyData, VERTICES)
  const bladeIndices = createBuffer(
    device,
    new Uint32Array(BLADES * BLADE.length).map(
      (_, i) => Math.floor(i / BLADE.length) * BLADE_VERTICES + BLADE[i % BLADE.length],
    ),
    INDEX,
  )

  const landTexture = device.createTexture({
    size: [LAND_SIZE, LAND_SIZE],
    format: LAND_FORMAT,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  })
  const filters = { magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' }
  const resources = [
    device.createSampler(filters),
    device.createSampler({ ...filters, mipmapFilter: 'linear' }),
    landTexture.createView(),
    createTexture(device, [petals, hoveredPetals]).createView(),
    createTexture(device, [[butterflyImage]]).createView(),
  ]

  // One for the screen, one for the pixel under the pointer
  const createScene = () => {
    const buffer = device.createBuffer({ size: 160, usage: UNIFORM | COPY_DST })
    return {
      buffer,
      landGroup: device.createBindGroup({
        layout: sceneLayout,
        entries: [{ binding: 0, resource: { buffer } }],
      }),
      group: device.createBindGroup({
        layout,
        entries: [{ buffer }, ...resources].map((resource, binding) => ({ binding, resource })),
      }),
    }
  }
  const screen = createScene()
  const picker = createScene()

  function writeScene({ buffer }, matrices, { centre, zoom, time, offset, hovered }) {
    const data = new ArrayBuffer(160)
    new Float32Array(data).set([...matrices, ...centre, ...zoom, time, offset])
    new Uint32Array(data)[38] = hovered
    device.queue.writeBuffer(buffer, 0, data)
  }

  const createTarget = (size, format, sampleCount, usage = 0) =>
    device.createTexture({
      size,
      format,
      sampleCount,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | usage,
    })
  const pickColor = createTarget([1, 1], PICK_FORMAT, 1, GPUTextureUsage.COPY_SRC)
  const pickDepth = createTarget([1, 1], DEPTH_FORMAT, 1)
  const pickResult = device.createBuffer({ size: 4, usage: COPY_DST | MAP_READ })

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
    color = createTarget([width, height], format, SAMPLES)
    depth = createTarget([width, height], DEPTH_FORMAT, SAMPLES)
  }

  function drawField(pass, { group }, pipelines) {
    pass.setBindGroup(0, group)
    pass.setPipeline(pipelines.poppies)
    pass.setVertexBuffer(0, poppyModel, vertexView.byteOffset ?? 0, vertexView.byteLength)
    pass.setVertexBuffer(1, poppyPlaces)
    pass.setIndexBuffer(poppyModel, 'uint16', indexView.byteOffset, indexView.byteLength)
    pass.drawIndexed(gltf.accessors[2].count, POPPIES)
    pass.setPipeline(pipelines.grass)
    pass.setIndexBuffer(bladeIndices, 'uint32')
    pass.drawIndexed(BLADES * BLADE.length)
    pass.setPipeline(pipelines.ground)
    pass.draw(GROUND_VERTICES)
  }

  const depthAttachment = (texture) => ({
    view: texture.createView(),
    depthClearValue: 1,
    depthLoadOp: 'clear',
    depthStoreOp: 'discard',
  })

  let hovered = 0
  let picking = false

  async function readPick() {
    await pickResult.mapAsync(GPUMapMode.READ)
    const [id] = new Uint32Array(pickResult.getMappedRange())
    pickResult.unmap()
    picking = false
    // the pointer may have left in the meantime
    if (hovered !== undefined) hovered = id
  }

  // `pointer` goes from -1 to 1, or is missing when it points at nothing
  function draw({ time, delta, offset, camera, pointer }) {
    resize()
    if (!pointer) hovered = undefined
    else hovered ??= 0

    const step = FLUTTER * Math.sqrt(delta * 60)
    for (let i = 0; i < butterflyData.length; i++) {
      if (i % 4 !== 3) butterflyData[i] += (Math.random() - 0.5) * step
    }
    device.queue.writeBuffer(butterflyPlaces, 0, butterflyData)

    const matrices = getMatrices(camera, canvas.width / canvas.height)
    const shared = { time, offset, hovered: hovered ?? 0 }
    writeScene(screen, matrices, { ...shared, centre: [0, 0], zoom: [1, 1] })

    const encoder = device.createCommandEncoder()
    const landPass = encoder.beginRenderPass({
      colorAttachments: [{ view: landTexture.createView(), loadOp: 'clear', storeOp: 'store' }],
    })
    landPass.setPipeline(land)
    landPass.setBindGroup(0, screen.landGroup)
    landPass.draw(3)
    landPass.end()

    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: color.createView(),
          resolveTarget: context.getCurrentTexture().createView(),
          clearValue: SKY,
          loadOp: 'clear',
          storeOp: 'discard',
        },
      ],
      depthStencilAttachment: depthAttachment(depth),
    })
    drawField(pass, screen, { poppies, grass, ground })
    pass.setPipeline(butterflies)
    pass.setVertexBuffer(0, butterflyPlaces)
    pass.draw(12, BUTTERFLIES)
    pass.end()

    const picks = pointer && !picking
    if (picks) {
      const zoom = [canvas.width, canvas.height]
      writeScene(picker, matrices, { ...shared, centre: pointer, zoom })
      const pickPass = encoder.beginRenderPass({
        colorAttachments: [{ view: pickColor.createView(), loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: depthAttachment(pickDepth),
      })
      drawField(pickPass, picker, { poppies: pickPoppies, grass: pickGrass, ground: pickGround })
      pickPass.end()
      encoder.copyTextureToBuffer({ texture: pickColor }, { buffer: pickResult }, [1, 1])
    }

    device.queue.submit([encoder.finish()])
    if (picks) {
      picking = true
      readPick()
    }
    return (hovered ?? 0) - 1
  }

  return { draw }
}
