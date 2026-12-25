// Draws the valley: maps of the land around the camera, then everything that stands on it.

import { createFluid } from './fluid.js'

// Keep in sync with scene.wgsl
const MAP_TEXELS = 800
const WIND_TEXELS = 400
const BEHIND = 4 // where the maps start, behind the camera
const GROUND_VERTICES = 200 * 200 * 6
const FAR_VERTICES = 280 * 230 * 6 // of the land further than that
const BLADES = 3000000
const BLADE_BYTES = 32
// Three pairs of triangles up the blade, then its tip
const BLADE = [0, 2, 4].flatMap((i) => [0, 1, 2, 2, 1, 3].map((corner) => i + corner)).concat(6, 7, 8)
const FLOWERS = 100 * 73 * 64 // columns, rows, then flowers in each cell
const INSECTS = 350
const PETALS = 31 // in a flower, with its stem and leaves. Each is a grid of 3 by 5 points

const GUSTS = 64
const GUST_BYTES = 32
const STONES = 8

const SAMPLES = 4
const FOV = (42 * Math.PI) / 180
const NEAR = 0.5
const FAR = 1100
const MAP_FORMAT = 'rgba16float'
const DEPTH_FORMAT = 'depth24plus'
const SHADOW_TEXELS = 1024 // keep in sync with scene.wgsl
const SHADOW_FORMAT = 'r8unorm'

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0)
const normalize = (v) => v.map((x) => x / Math.hypot(...v))

// `roll` is in radians, and leans to the right
function getCamera(eye, target, aspect, roll = 0) {
  const back = normalize(eye.map((v, i) => v - target[i]))
  const right = normalize(cross([Math.sin(roll), Math.cos(roll), 0], back))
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

// Where a place on screen meets the level of the river: x, and how far ahead of the camera
function findWater(camera, eye, [x, y]) {
  const [right, up, forward] = [16, 20, 24].map((i) => camera.slice(i, i + 3))
  const ray = forward.map((v, i) => v + right[i] * x + up[i] * y)
  if (ray[1] >= 0) return
  const far = -eye[1] / ray[1]
  return [eye[0] + ray[0] * far, -eye[2] - ray[2] * far]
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

  const response = await fetch(new URL('./scene.wgsl', import.meta.url))
  if (!response.ok) throw new Error('Could not load scene.wgsl')
  const module = device.createShaderModule({ label: 'scene', code: await response.text() })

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
  const listLayout = device.createBindGroupLayout({
    entries: [0, 1].map((binding) => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: { type: 'storage' },
    })),
  })
  const gustsLayout = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT,
        buffer: { type: 'storage' },
      },
    ],
  })
  const createLayout = (...bindGroupLayouts) => device.createPipelineLayout({ bindGroupLayouts })

  const createMapPipeline = (fragment, ...layouts) =>
    device.createRenderPipelineAsync({
      layout: createLayout(...layouts),
      vertex: { module, entryPoint: 'screenVertex' },
      fragment: { module, entryPoint: fragment, targets: [{ format: MAP_FORMAT }] },
    })
  // The last one is the map of the shadows
  const fieldLayout = createLayout(sceneLayout, mapsLayout, landLayout)
  const createComputePipeline = (compute, ...layouts) =>
    device.createComputePipelineAsync({
      layout: createLayout(...layouts),
      compute: { module, entryPoint: compute },
    })
  const createPipeline = (vertex, fragment, { buffers, blend } = {}) =>
    device.createRenderPipelineAsync({
      layout: fieldLayout,
      vertex: { module, entryPoint: vertex, buffers },
      fragment: { module, entryPoint: fragment, targets: [{ format, blend }] },
      depthStencil: { format: DEPTH_FORMAT, depthCompare: 'less-equal', depthWriteEnabled: !blend },
      multisample: { count: SAMPLES },
    })

  const flowerBuffers = [
    {
      arrayStride: 4,
      stepMode: 'instance',
      attributes: [{ shaderLocation: 0, offset: 0, format: 'uint32' }],
    },
  ]

  // Over what is already there, with the transparency already in the colour
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }

  const bladeBuffers = [
    {
      arrayStride: BLADE_BYTES,
      stepMode: 'instance',
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x4' },
        { shaderLocation: 1, offset: 16, format: 'float32x2' },
        { shaderLocation: 2, offset: 24, format: 'snorm16x2' },
        { shaderLocation: 3, offset: 28, format: 'unorm8x4' },
      ],
    },
  ]

  const [
    land,
    light,
    sky,
    ground,
    farLand,
    grass,
    flowers,
    water,
    insects,
    shadow,
    listFlowers,
    listBlades,
    wind,
    blow,
  ] = await Promise.all([
    createMapPipeline('landFragment', sceneLayout),
    createMapPipeline('lightFragment', sceneLayout, landLayout),
    createPipeline('screenVertex', 'skyFragment'),
    createPipeline('groundVertex', 'groundFragment'),
    createPipeline('farVertex', 'farFragment'),
    createPipeline('grassVertex', 'grassFragment', { buffers: bladeBuffers }),
    createPipeline('flowerVertex', 'flowerFragment', { buffers: flowerBuffers }),
    createPipeline('waterVertex', 'waterFragment'),
    createPipeline('insectVertex', 'insectFragment', { blend: { color: over, alpha: over } }),
    device.createRenderPipelineAsync({
      layout: createLayout(sceneLayout, mapsLayout),
      vertex: { module, entryPoint: 'shadowVertex', buffers: flowerBuffers },
      fragment: {
        module,
        entryPoint: 'shadowFragment',
        targets: [{ format: SHADOW_FORMAT, blend: { color: over, alpha: over } }],
      },
    }),
    createComputePipeline('listFlowers', sceneLayout, mapsLayout, listLayout),
    createComputePipeline('listBlades', sceneLayout, mapsLayout, listLayout),
    createMapPipeline('windFragment', sceneLayout, landLayout, gustsLayout),
    createComputePipeline('blow', sceneLayout, landLayout, gustsLayout),
  ])

  const { VERTEX, INDEX, UNIFORM, STORAGE, INDIRECT, COPY_DST, COPY_SRC } = GPUBufferUsage
  // Two triangles between each point of a petal and the next ones
  const petals = Array.from({ length: PETALS }, (_, petal) => petal * 15)
  const petalIndices = petals.flatMap((petal) =>
    [0, 1, 3, 4, 6, 7, 9, 10].flatMap((i) => [0, 1, 3, 3, 1, 4].map((corner) => petal + i + corner)),
  )
  // From afar, only its edges at the base, the middle and the tip
  const simpleIndices = petals.flatMap((petal) =>
    [0, 6].flatMap((i) => [0, 2, 6, 6, 2, 8].map((corner) => petal + i + corner)),
  )
  // Further away they are a few pixels: the stem and some petals, flat
  const tinyIndices = [0, 3, 4, 5, 6, 7, 8, 9, 10, 13, 18, 23, 28].flatMap((petal) =>
    [0, 2, 9, 9, 2, 11].map((corner) => petal * 15 + corner),
  )
  const indices = new Uint16Array([...petalIndices, ...simpleIndices, ...tinyIndices])
  const flowerIndices = createBuffer(device, indices, INDEX)
  const bladeIndices = createBuffer(device, new Uint16Array([...BLADE, 0]), INDEX) // by four bytes
  const sceneBuffer = device.createBuffer({ size: 160 + STONES * 16 + 80, usage: UNIFORM | COPY_DST })

  // The arguments of the draws. The shaders count the instances.
  const noFlowers = new Uint32Array([
    ...[petalIndices.length, 0, 0, 0, 0],
    ...[simpleIndices.length, 0, petalIndices.length, 0, 0],
    ...[tinyIndices.length, 0, petalIndices.length + simpleIndices.length, 0, 0],
  ])
  const flowersDraw = createBuffer(device, noFlowers, STORAGE | INDIRECT | COPY_SRC)
  const shadowsDraw = createBuffer(device, new Uint32Array([6, 0, 0, 0, 6, 0, 0, 0]), INDIRECT)
  const noBlades = new Uint32Array([BLADE.length, 0, 0, 0, 0])
  const bladesDraw = createBuffer(device, noBlades, STORAGE | INDIRECT | COPY_SRC)
  const visibleBlades = device.createBuffer({ size: BLADES * BLADE_BYTES, usage: STORAGE | VERTEX })
  const visibleFlowers = device.createBuffer({ size: FLOWERS * 12, usage: STORAGE | VERTEX })

  const createMap = (size = MAP_TEXELS, format = MAP_FORMAT) =>
    device
      .createTexture({
        size: [size, size],
        format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      })
      .createView()
  const landMap = createMap()
  const lightMap = createMap()
  const windMap = createMap(WIND_TEXELS)
  const shadowMap = createMap(SHADOW_TEXELS, SHADOW_FORMAT)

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
  const shadowsGroup = bind(landLayout, shadowMap)
  const mapsGroup = bind(mapsLayout, landMap, lightMap, windMap)
  const bladesGroup = bind(listLayout, { buffer: bladesDraw }, { buffer: visibleBlades })
  const flowersGroup = bind(listLayout, { buffer: flowersDraw }, { buffer: visibleFlowers })

  const gustsBuffer = device.createBuffer({ size: GUSTS * GUST_BYTES, usage: STORAGE | COPY_SRC })
  const gustsGroup = bind(gustsLayout, { buffer: gustsBuffer })
  const fluid = await createFluid(device, gustsBuffer)
  const flowGroup = bind(landLayout, fluid.view)

  // The shader finds what the pointer touches, so it is read back, a few frames late
  const lastGust = device.createBuffer({ size: GUST_BYTES, usage: COPY_DST | GPUBufferUsage.MAP_READ })
  let isBlowing = false // on the land or the river, not in the sky

  async function readGust() {
    await lastGust.mapAsync(GPUMapMode.READ)
    isBlowing = new Float32Array(lastGust.getMappedRange())[4] > 0
    lastGust.unmap()
  }

  // The last stones thrown: x, s, and when
  const stones = Array.from({ length: STONES }, () => [0, 0, -100, 0])
  let gusts = 0
  let mapped // where the maps were last drawn
  let drawCalls = 0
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

  // `eye` and `target` are relative to where the camera is along the valley. `gust` is there when the
  // pointer blows, from a place on screen to another one, from -1 to 1.
  // `stone` is there when one is thrown, at a place on screen. `view` is there when the debugger looks
  // from somewhere else, at what this camera draws.
  function draw({ time, travelled, eye, target, roll, gust, stone, view }) {
    resize()
    const aspect = canvas.width / canvas.height
    const camera = getCamera(eye, target, aspect, roll)
    const seen = view ? [...getCamera(view.eye, view.target, aspect).slice(0, 28), ...eye] : camera
    // By whole steps, or the land would shiver as the maps move
    const start = Math.floor(travelled - BEHIND)
    const index = gust && gusts++ % GUSTS
    const pointer = gust ? [index, gust.strength, ...gust.to, ...gust.from] : [0, 0, 0, 0, 0, 0]
    const splash = stone && findWater(camera, eye, stone)
    if (splash) {
      stones.shift()
      stones.push([splash[0], travelled + splash[1], time, 0])
    }
    device.queue.writeBuffer(
      sceneBuffer,
      0,
      new Float32Array([
        ...[...seen, time, travelled, start, ...pointer, ...stones.flat()],
        ...[...camera.slice(0, 16), view && !view.hasFog ? 0 : 1, view ? 1 : 0, 0, 0],
      ]),
    )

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
    // They only change when they move
    // The wind, the shadows, then nine for the picture
    drawCalls = 12
    if (start !== mapped) {
      drawCalls += 2
      drawMap(landMap, land, sceneGroup)
      drawMap(lightMap, light, sceneGroup, landGroup)
      mapped = start
    }

    const compute = (pipeline, count, ...groups) => {
      const pass = encoder.beginComputePass()
      pass.setPipeline(pipeline)
      groups.forEach((group, i) => pass.setBindGroup(i, group))
      pass.dispatchWorkgroups(count)
      pass.end()
    }
    if (gust) compute(blow, 1, sceneGroup, landGroup, gustsGroup)
    const isReading = gust && lastGust.mapState === 'unmapped'
    if (isReading) encoder.copyBufferToBuffer(gustsBuffer, index * GUST_BYTES, lastGust, 0, GUST_BYTES)
    drawMap(windMap, wind, sceneGroup, landGroup, gustsGroup)
    drawCalls += fluid.update(encoder, { time, start, gust: index })
    device.queue.writeBuffer(flowersDraw, 0, noFlowers)
    compute(listFlowers, Math.ceil(FLOWERS / 64), sceneGroup, mapsGroup, flowersGroup)
    // One shadow for each flower that is close enough
    encoder.copyBufferToBuffer(flowersDraw, 4, shadowsDraw, 4, 4)
    encoder.copyBufferToBuffer(flowersDraw, 24, shadowsDraw, 20, 4)
    const shadowPass = encoder.beginRenderPass({
      colorAttachments: [{ view: shadowMap, loadOp: 'clear', storeOp: 'store' }],
    })
    shadowPass.setPipeline(shadow)
    shadowPass.setBindGroup(0, sceneGroup)
    shadowPass.setBindGroup(1, mapsGroup)
    shadowPass.setVertexBuffer(0, visibleFlowers)
    shadowPass.drawIndirect(shadowsDraw, 0)
    shadowPass.setVertexBuffer(0, visibleFlowers, FLOWERS * 4)
    shadowPass.drawIndirect(shadowsDraw, 16)
    shadowPass.end()
    device.queue.writeBuffer(bladesDraw, 0, noBlades)
    compute(listBlades, Math.ceil(BLADES / 64), sceneGroup, mapsGroup, bladesGroup)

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
    pass.setBindGroup(2, shadowsGroup)
    pass.setPipeline(flowers)
    pass.setVertexBuffer(0, visibleFlowers)
    pass.setIndexBuffer(flowerIndices, 'uint16')
    pass.drawIndexedIndirect(flowersDraw, 0)
    pass.setVertexBuffer(0, visibleFlowers, FLOWERS * 4)
    pass.drawIndexedIndirect(flowersDraw, 20)
    pass.setVertexBuffer(0, visibleFlowers, FLOWERS * 8)
    pass.drawIndexedIndirect(flowersDraw, 40)
    pass.setPipeline(grass)
    pass.setVertexBuffer(0, visibleBlades)
    pass.setIndexBuffer(bladeIndices, 'uint16')
    pass.drawIndexedIndirect(bladesDraw, 0)
    pass.setPipeline(ground)
    pass.draw(GROUND_VERTICES)
    pass.setPipeline(farLand)
    pass.draw(FAR_VERTICES)
    pass.setPipeline(water)
    pass.setBindGroup(2, flowGroup)
    pass.draw(6)
    pass.setPipeline(sky)
    pass.draw(3)
    pass.setPipeline(insects)
    pass.draw(INSECTS * 6)
    pass.end()
    device.queue.submit([encoder.finish()])
    if (isReading) readGust()
  }

  // What the last frame drew. Only for the debugger.
  async function count() {
    const buffer = device.createBuffer({ size: 80, usage: COPY_DST | GPUBufferUsage.MAP_READ })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(flowersDraw, 0, buffer, 0, 60)
    encoder.copyBufferToBuffer(bladesDraw, 0, buffer, 60, 20)
    device.queue.submit([encoder.finish()])
    await buffer.mapAsync(GPUMapMode.READ)
    const data = new Uint32Array(buffer.getMappedRange())
    const counts = { flowers: data[1] + data[6] + data[11], blades: data[16], drawCalls }
    buffer.destroy()
    return counts
  }

  return { draw, count, isBlowing: () => isBlowing }
}
