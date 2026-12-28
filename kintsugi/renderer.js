import { EDGE, INSIDE, OUTSIDE } from './bowl.js'
import { growTree } from './tree.js'
import { add, cross, dot, getInverse, getMatrix, normalize, rotate, subtract } from './vector.js'

const SAMPLES = 4
const LIGHT = 512 // points on a side of the light maps
const LAYERS = 4 // inside, outside, edges, table
const MAX_HISTORY = 900 // frames that the light is averaged on when nothing moves
const MOVING_HISTORY = 14
const PICTURE = 'rgba16float'
const CRACK = 1024 // points on a side of the map around the seams
const CRACK_REACH = 0.45 // centimetres
export const GOLD = 1024 // points along all the seams
const PART = 40 // numbers for each part, in the uniforms
const FOV = (24 * Math.PI) / 180
const NEAR = 5
const FAR = 600
const APERTURE = 0.026 // of the height of the picture
const BUDGET = 9 // milliseconds of graphics card for each frame

const loadText = async (path) => (await fetch(new URL(path, import.meta.url))).text()

async function loadTexture(device, path) {
  const response = await fetch(new URL(path, import.meta.url))
  if (!response.ok) throw new Error(`${path} is missing`)
  const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' })
  const size = [bitmap.width, bitmap.height]
  const texture = device.createTexture({
    label: path,
    size,
    mipLevelCount: Math.log2(size[0]) + 1,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  })
  // Smaller and smaller copies, so the drawings stay clean from far
  let source = bitmap
  for (let level = 0; level < texture.mipLevelCount; level++) {
    device.queue.copyExternalImageToTexture({ source }, { texture, mipLevel: level }, [source.width, source.height])
    if (source.width === 1) break
    const half = new OffscreenCanvas(source.width / 2, source.height / 2)
    const context = half.getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, 0, 0, half.width, half.height)
    source = half
  }
  return texture
}

// Numbers on 16 bits, for small positive ones
function toHalf(value) {
  if (value < 2 ** -14) return 0
  const exponent = Math.floor(Math.log2(value))
  return ((exponent + 15) << 10) + Math.min(Math.round((value / 2 ** exponent - 1) * 1024), 1023)
}

// For each place near a seam, the distance to it in centimetres, and where its gold is
function drawSeams(seams, arc) {
  const map = new Float32Array(CRACK * CRACK * 2)
  for (let i = 0; i < map.length; i += 2) map[i] = CRACK_REACH
  const reach = Math.ceil(((CRACK_REACH / arc) * CRACK) / 2)
  for (const { points, gold } of seams) {
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]].map((p) => p.map((v) => (v * 0.5 + 0.5) * CRACK - 0.5))
      const [ex, ey] = subtract(b, a)
      const length = ex * ex + ey * ey
      for (let y = Math.floor(Math.min(a[1], b[1])) - reach; y <= Math.max(a[1], b[1]) + reach; y++) {
        for (let x = Math.floor(Math.min(a[0], b[0])) - reach; x <= Math.max(a[0], b[0]) + reach; x++) {
          if (x < 0 || y < 0 || x >= CRACK || y >= CRACK) continue
          const t = Math.min(Math.max(((x - a[0]) * ex + (y - a[1]) * ey) / length, 0), 1)
          const distance = (Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t) * 2 * arc) / CRACK
          const index = (y * CRACK + x) * 2
          if (distance >= map[index]) continue
          map[index] = distance
          map[index + 1] = (gold[i] + (gold[i + 1] - gold[i]) * t + 0.5) / GOLD
        }
      }
    }
  }
  return map
}

export async function createRenderer(canvas, bowl, arc) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter) throw new Error('WebGPU is not available')
  const hasTimer = adapter.features.has('timestamp-query')
  const device = await adapter.requestDevice({ requiredFeatures: hasTimer ? ['timestamp-query'] : [] })
  const format = navigator.gpu.getPreferredCanvasFormat()
  const context = canvas.getContext('webgpu')
  context.configure({ device, format, alphaMode: 'opaque' })

  const [trace, light, smooth, unfold, scene, lens, insideInk, outsideInk] = await Promise.all([
    ...['trace', 'light', 'smooth', 'unfold', 'scene', 'lens'].map((name) => loadText(`./${name}.wgsl`)),
    ...['inside', 'outside'].map((name) => loadTexture(device, `./images/${name}.webp`)),
  ])
  const createModule = (label, code) => device.createShaderModule({ label, code })
  const { VERTEX, INDEX, STORAGE, UNIFORM, COPY_DST, COPY_SRC, MAP_READ, QUERY_RESOLVE } = GPUBufferUsage
  const { TEXTURE_BINDING, STORAGE_BINDING, RENDER_ATTACHMENT } = GPUTextureUsage

  function createBuffer(label, data, usage) {
    const buffer = device.createBuffer({ label, size: data.byteLength, usage: usage | COPY_DST })
    device.queue.writeBuffer(buffer, 0, data)
    return buffer
  }

  // The porcelain, to draw it and to trace rays in it
  const nodes = []
  const triangles = []
  const tree = { vertices: bowl.vertices, nodes, triangles }
  const parts = Array.from({ length: bowl.count }, (_, part) => bowl.groups.filter((group) => group.part === part))
  const roots = parts.map((groups) => growTree(bowl.vertices, groups, nodes, triangles))
  // A ball around each part
  const balls = roots.map((root) => {
    const [low, high] = [nodes[root].slice(0, 3), nodes[root].slice(4, 7)]
    return { middle: low.map((v, k) => (v + high[k]) / 2), radius: Math.hypot(...subtract(high, low)) / 2 + 0.01 }
  })

  // The seams share one line of gold, with a gap between them
  {
    const total = bowl.seams.reduce((sum, { length }) => sum + length, 0)
    const scale = (GOLD - bowl.seams.length * 4) / total
    let start = 0
    for (const seam of bowl.seams) {
      seam.gold = seam.lengths.map((length) => start + length * scale)
      start += seam.length * scale + 4
    }
  }
  const nodeData = new Float32Array(nodes.flat())
  const nodeIntegers = new Uint32Array(nodeData.buffer)
  nodes.forEach((node, i) => {
    nodeIntegers[i * 8 + 3] = node[3]
    nodeIntegers[i * 8 + 7] = node[7]
  })
  const triangleData = new Float32Array(triangles.length * 12)
  const triangleIntegers = new Uint32Array(triangleData.buffer)
  triangles.forEach(([a, b, c, layer], i) => {
    const get = (index) => bowl.vertices.subarray(index * 8, index * 8 + 3)
    const corner = get(a)
    triangleData.set(corner, i * 12)
    for (const [k, index] of [b, c].entries()) {
      get(index).forEach((v, j) => (triangleData[i * 12 + 4 + k * 4 + j] = v - corner[j]))
      triangleIntegers[i * 12 + 7 + k * 4] = index
    }
    triangleIntegers[i * 12 + 3] = a + layer * 2 ** 24
  })
  const vertexBuffer = createBuffer('vertices', bowl.vertices, VERTEX | STORAGE)
  const nodeBuffer = createBuffer('nodes', nodeData, STORAGE)
  const triangleBuffer = createBuffer('triangles', triangleData, STORAGE)
  const indexBuffer = createBuffer('indices', new Uint32Array(bowl.groups.flatMap(({ indices }) => indices)), INDEX)
  let first = 0
  const draws = bowl.groups.map(({ part, layer, indices }) => {
    const draw = { layer, count: indices.length, first, instance: part * 4 + layer }
    first += indices.length
    return draw
  })

  const createTexture = (label, size, textureFormat, usage, more) =>
    device.createTexture({ label, size, format: textureFormat, usage: TEXTURE_BINDING | usage, ...more })

  const crackMap = createTexture('seams', [CRACK, CRACK], 'rg16float', GPUTextureUsage.COPY_DST)
  device.queue.writeTexture(
    { texture: crackMap },
    Uint16Array.from(drawSeams(bowl.seams, arc), toHalf),
    { bytesPerRow: CRACK * 4 },
    [CRACK, CRACK],
  )
  const goldMap = createTexture('gold', [GOLD, 1], 'rg8unorm', GPUTextureUsage.COPY_DST)
  const places = createTexture('places', [LIGHT, LIGHT, LAYERS - 1], 'rgba32float', RENDER_ATTACHMENT)
  const normals = createTexture('normals', [LIGHT, LIGHT, LAYERS - 1], 'rgba16float', RENDER_ATTACHMENT)
  const lightMaps = [0, 1].map((i) => createTexture(`light ${i}`, [LIGHT, LIGHT, LAYERS], 'rgba16float', STORAGE_BINDING))
  const sums = device.createBuffer({ label: 'sums', size: LIGHT * LIGHT * LAYERS * 16, usage: STORAGE })

  // Layouts
  const all = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE
  const seen = GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE
  const readonly = { buffer: { type: 'read-only-storage' } }
  const picture = { texture: {} }
  const createLayout = (visibility, entries) =>
    device.createBindGroupLayout({ entries: entries.map((entry, binding) => ({ binding, visibility, ...entry })) })
  const array = { texture: { viewDimension: '2d-array' } }
  const rawArray = { texture: { viewDimension: '2d-array', sampleType: 'unfilterable-float' } }
  const sceneLayout = createLayout(seen, [
    { buffer: {}, visibility: all },
    readonly,
    readonly,
    readonly,
    { sampler: {} },
    picture,
    picture,
    picture,
    picture,
    array,
  ])
  const { COMPUTE, FRAGMENT } = GPUShaderStage
  const lightLayout = createLayout(COMPUTE, [rawArray, rawArray, { buffer: { type: 'storage' } }])
  const smoothLayout = createLayout(COMPUTE, [
    rawArray,
    rawArray,
    readonly,
    array,
    { storageTexture: { format: 'rgba16float', viewDimension: '2d-array' } },
  ])
  const lensLayout = createLayout(FRAGMENT, [picture, { sampler: {} }, { buffer: {} }, picture])
  const getLayout = (...bindGroupLayouts) => device.createPipelineLayout({ bindGroupLayouts })

  // Pipelines
  const vertexLayout = {
    arrayStride: 32,
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'float32' },
      { shaderLocation: 2, offset: 16, format: 'float32x3' },
      { shaderLocation: 3, offset: 28, format: 'float32' },
    ],
  }
  const sceneModule = createModule('scene', trace + scene)
  const lightModule = createModule('light', trace + light)
  const smoothModule = createModule('smooth', smooth)
  const unfoldModule = createModule('unfold', unfold)
  const lensModule = createModule('lens', lens)
  const depthStencil = { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' }
  const drawScene = (name, buffers) =>
    device.createRenderPipelineAsync({
      label: name,
      layout: getLayout(sceneLayout),
      vertex: { module: sceneModule, entryPoint: `${name}_vertex`, buffers },
      fragment: { module: sceneModule, entryPoint: `${name}_fragment`, targets: [{ format: PICTURE }] },
      primitive: { topology: buffers.length ? 'triangle-list' : 'triangle-strip' },
      multisample: { count: SAMPLES },
      depthStencil,
    })
  const drawLens = (entryPoint, target, constants) =>
    device.createRenderPipelineAsync({
      label: entryPoint,
      layout: getLayout(lensLayout),
      vertex: { module: lensModule, entryPoint: 'screen_vertex' },
      fragment: { module: lensModule, entryPoint, targets: [{ format: target }], constants },
    })
  const smoothen = (constants) =>
    device.createComputePipelineAsync({
      label: 'smooth',
      layout: getLayout(smoothLayout),
      compute: { module: smoothModule, entryPoint: 'smooth_light', constants },
    })
  const [bowlPipeline, tablePipeline, lightPipeline, smoothA, smoothB, unfoldPipeline, blur, glowA, glowB, develop] =
    await Promise.all([
      drawScene('bowl', [vertexLayout]),
      drawScene('table', []),
      device.createComputePipelineAsync({
        label: 'light',
        layout: getLayout(sceneLayout, lightLayout),
        compute: { module: lightModule, entryPoint: 'light' },
      }),
      smoothen({ STEP: 1, IS_FIRST: 1 }),
      smoothen({ STEP: 3, IS_FIRST: 0 }),
      device.createRenderPipelineAsync({
        label: 'unfold',
        layout: getLayout(),
        vertex: { module: unfoldModule, entryPoint: 'unfold_vertex', buffers: [vertexLayout], constants: { SIZE: LIGHT } },
        fragment: {
          module: unfoldModule,
          entryPoint: 'unfold_fragment',
          targets: [{ format: 'rgba32float' }, { format: 'rgba16float' }],
        },
      }),
      drawLens('blur_fragment', PICTURE),
      drawLens('glow_fragment', PICTURE, { DIRECTION: 0 }),
      drawLens('glow_fragment', PICTURE, { DIRECTION: 1 }),
      drawLens('develop_fragment', format),
    ])

  // Bindings
  const sceneData = new ArrayBuffer((20 + bowl.count * PART + 8) * 4)
  const floats = new Float32Array(sceneData)
  const integers = new Uint32Array(sceneData)
  const sceneBuffer = device.createBuffer({ size: sceneData.byteLength, usage: UNIFORM | COPY_DST })
  const lensData = new Float32Array(8)
  const lensBuffer = device.createBuffer({ size: lensData.byteLength, usage: UNIFORM | COPY_DST })
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' })
  const bind = (layout, resources) =>
    device.createBindGroup({ layout, entries: resources.map((resource, binding) => ({ binding, resource })) })
  const getArray = (texture) => texture.createView({ dimension: '2d-array' })
  const bindScene = (map) =>
    bind(sceneLayout, [
      { buffer: sceneBuffer },
      { buffer: nodeBuffer },
      { buffer: triangleBuffer },
      { buffer: vertexBuffer },
      sampler,
      insideInk.createView(),
      outsideInk.createView(),
      crackMap.createView(),
      goldMap.createView(),
      getArray(map),
    ])
  const sceneGroup = bindScene(lightMaps[1])
  const lightGroup = bind(lightLayout, [getArray(places), getArray(normals), { buffer: sums }])
  const smoothGroups = [0, 1].map((i) =>
    bind(smoothLayout, [
      getArray(places),
      getArray(normals),
      { buffer: sums },
      getArray(lightMaps[1 - i]),
      getArray(lightMaps[i]),
    ]),
  )

  // Once: where each point of the light maps is
  {
    const encoder = device.createCommandEncoder()
    for (const layer of [INSIDE, OUTSIDE, EDGE]) {
      const view = { baseArrayLayer: layer, arrayLayerCount: 1, dimension: '2d' }
      const pass = encoder.beginRenderPass({
        colorAttachments: [places, normals].map((texture) => ({
          view: texture.createView(view),
          loadOp: 'clear',
          storeOp: 'store',
        })),
      })
      pass.setPipeline(unfoldPipeline)
      pass.setVertexBuffer(0, vertexBuffer)
      pass.setIndexBuffer(indexBuffer, 'uint32')
      for (const draw of draws) if (draw.layer === layer) pass.drawIndexed(draw.count, 1, draw.first, 0, draw.instance)
      pass.end()
    }
    device.queue.submit([encoder.finish()])
  }

  // How long the graphics card takes, to do less when it is slow
  const timer = hasTimer && {
    set: device.createQuerySet({ type: 'timestamp', count: 2 }),
    result: device.createBuffer({ size: 16, usage: QUERY_RESOLVE | COPY_SRC }),
    copy: device.createBuffer({ size: 16, usage: COPY_DST | MAP_READ }),
    isBusy: false,
  }
  const quality = { stride: timer ? 1 : 2, scale: 1, time: 0, wait: 30 }

  async function readTimer() {
    timer.isBusy = true
    await timer.copy.mapAsync(GPUMapMode.READ)
    const [from, to] = new BigUint64Array(timer.copy.getMappedRange())
    timer.copy.unmap()
    timer.isBusy = false
    const time = Number(to - from) / 1e6
    if (time > 0 && time < 1000) quality.time += (time - quality.time) * 0.15
    if (--quality.wait > 0) return
    if (quality.time > BUDGET && (quality.stride < 8 || quality.scale > 0.5)) {
      // Light first, then the size of the picture
      if (quality.stride < 4 || (quality.scale <= 0.5 && quality.stride < 8)) quality.stride *= 2
      else quality.scale *= 0.85
      quality.wait = 40
    } else if (quality.time < BUDGET * 0.35 && (quality.scale < 1 || quality.stride > 1)) {
      if (quality.scale < 1) quality.scale = Math.min(1, quality.scale / 0.85)
      else quality.stride /= 2
      quality.wait = 90
    }
  }

  let targets
  function resize() {
    const limit = device.limits.maxTextureDimension2D
    const ratio = Math.min(window.devicePixelRatio, 2)
    const width = Math.max(8, Math.min(Math.round(canvas.clientWidth * ratio), limit))
    const height = Math.max(8, Math.min(Math.round(canvas.clientHeight * ratio), limit))
    const inner = [width, height].map((v) => Math.max(8, Math.round(v * quality.scale)))
    if (targets?.key === `${width} ${height} ${inner}`) return
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
    for (const texture of targets?.textures ?? []) texture.destroy()
    const quarter = inner.map((v) => Math.max(2, Math.floor(v / 4)))
    const color = createTexture('color', inner, PICTURE, RENDER_ATTACHMENT, { sampleCount: SAMPLES })
    const depth = createTexture('depth', inner, 'depth24plus', RENDER_ATTACHMENT, { sampleCount: SAMPLES })
    const [sharp, blurred] = ['sharp', 'blurred'].map((name) => createTexture(name, inner, PICTURE, RENDER_ATTACHMENT))
    const glows = [0, 1].map((i) => createTexture(`glow ${i}`, quarter, PICTURE, RENDER_ATTACHMENT))
    const view = (texture) => texture.createView()
    const bindLens = (a, b) => bind(lensLayout, [view(a), sampler, { buffer: lensBuffer }, view(b)])
    targets = {
      key: `${width} ${height} ${inner}`,
      inner,
      textures: [color, depth, sharp, blurred, ...glows],
      color: view(color),
      depth: view(depth),
      sharp: view(sharp),
      steps: [
        [blur, view(blurred), bindLens(sharp, glows[1])],
        [glowA, view(glows[0]), bindLens(blurred, glows[1])],
        [glowB, view(glows[1]), bindLens(glows[0], sharp)],
      ],
      last: bindLens(blurred, glows[1]),
    }
  }

  let frame = 0
  let history = 1
  let camera

  return {
    tree,
    roots,
    lost: device.lost,
    quality,

    // From the page to the scene: the ray under a point of the screen
    getRay(clientX, clientY) {
      const { eye, right, up, forward, tangent } = camera
      const x = ((clientX / canvas.clientWidth) * 2 - 1) * tangent * (canvas.clientWidth / canvas.clientHeight)
      const y = (1 - (clientY / canvas.clientHeight) * 2) * tangent
      return [eye, normalize(forward.map((v, i) => v + right[i] * x + up[i] * y))]
    },

    // And back
    getPoint(position) {
      const { eye, right, up, forward, tangent } = camera
      const to = subtract(position, eye)
      const depth = dot(to, forward) * tangent
      return [
        ((dot(to, right) / depth / (canvas.clientWidth / canvas.clientHeight)) * 0.5 + 0.5) * canvas.clientWidth,
        (0.5 - (dot(to, up) / depth) * 0.5) * canvas.clientHeight,
      ]
    },

    // Along all the seams, `amounts` of gold go from 0 to 1, and `joined` is 1 where the pieces are together
    setGold(amounts, joined) {
      const data = new Uint8Array(GOLD * 2)
      for (let i = 0; i < GOLD; i++) data.set([Math.round(amounts[i] * 255), joined[i] * 255], i * 2)
      device.queue.writeTexture({ texture: goldMap }, data, { bytesPerRow: GOLD * 2 }, [GOLD, 1])
    },

    setCamera({ eye, target, zoom = 1 }) {
      const forward = normalize(subtract(target, eye))
      const right = normalize(cross(forward, [0, 1, 0]))
      camera = { eye, right, forward, up: cross(right, forward), tangent: Math.tan(FOV / 2) * zoom }
    },

    // `poses` are where the parts are
    draw({ poses, focus, time, isMoving, fade }) {
      resize()
      const { eye, right, up, forward, tangent } = camera
      const [width, height] = targets.inner
      const lensX = height / width / tangent
      const lensY = 1 / tangent
      const range = FAR / (FAR - NEAR)
      const rows = [
        [...right.map((v) => v * lensX), -dot(right, eye) * lensX],
        [...up.map((v) => v * lensY), -dot(up, eye) * lensY],
        [...forward.map((v) => v * range), -dot(forward, eye) * range - NEAR * range],
        [...forward, -dot(forward, eye)],
      ]
      for (let i = 0; i < 16; i++) floats[i] = rows[i % 4][i >> 2]
      floats.set([...eye, time], 16)
      poses.forEach((pose, i) => {
        const start = 20 + i * PART
        const ball = add(pose.position, rotate(pose.rotation, balls[i].middle))
        floats.set([...getMatrix(pose), ...getInverse(pose), ...ball, balls[i].radius], start)
        integers[start + 36] = roots[i]
      })
      // The light forgets faster when something moves
      history = isMoving ? MOVING_HISTORY / Math.min(quality.stride, 3) : Math.min(history + 1 / quality.stride, MAX_HISTORY)
      const end = 20 + poses.length * PART
      integers.set([frame, quality.stride], end)
      floats.set([Math.max(history, 1), focus], end + 2)
      device.queue.writeBuffer(sceneBuffer, 0, sceneData)
      lensData.set([width, height, time, height * APERTURE, fade])
      device.queue.writeBuffer(lensBuffer, 0, lensData)

      const encoder = device.createCommandEncoder()
      const isTimed = timer && !timer.isBusy
      const lighting = encoder.beginComputePass(
        isTimed ? { timestampWrites: { querySet: timer.set, beginningOfPassWriteIndex: 0 } } : {},
      )
      lighting.setPipeline(lightPipeline)
      lighting.setBindGroup(0, sceneGroup)
      lighting.setBindGroup(1, lightGroup)
      lighting.dispatchWorkgroups(LIGHT / 8, Math.ceil(LIGHT / 8 / quality.stride), LAYERS)
      lighting.end()
      const smoothing = encoder.beginComputePass()
      ;[smoothA, smoothB].forEach((pipeline, i) => {
        smoothing.setPipeline(pipeline)
        smoothing.setBindGroup(0, smoothGroups[i])
        smoothing.dispatchWorkgroups(LIGHT / 8, LIGHT / 8, LAYERS)
      })
      smoothing.end()

      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: targets.color, resolveTarget: targets.sharp, clearValue: [0.001, 0.001, 0.001, 0.9], loadOp: 'clear', storeOp: 'discard' },
        ],
        depthStencilAttachment: { view: targets.depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      })
      pass.setBindGroup(0, sceneGroup)
      pass.setPipeline(bowlPipeline)
      pass.setVertexBuffer(0, vertexBuffer)
      pass.setIndexBuffer(indexBuffer, 'uint32')
      for (const draw of draws) pass.drawIndexed(draw.count, 1, draw.first, 0, draw.instance)
      pass.setPipeline(tablePipeline)
      pass.draw(4)
      pass.end()

      for (const [pipeline, view, group] of targets.steps) {
        const step = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] })
        step.setPipeline(pipeline)
        step.setBindGroup(0, group)
        step.draw(3)
        step.end()
      }
      device.queue.submit([encoder.finish()])

      // The last step has the size of the canvas
      lensData.set([canvas.width, canvas.height])
      device.queue.writeBuffer(lensBuffer, 0, lensData)
      const last = device.createCommandEncoder()
      const screen = last.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
        ...(isTimed && { timestampWrites: { querySet: timer.set, endOfPassWriteIndex: 1 } }),
      })
      screen.setPipeline(develop)
      screen.setBindGroup(0, targets.last)
      screen.draw(3)
      screen.end()
      if (isTimed) {
        last.resolveQuerySet(timer.set, 0, 2, timer.result, 0)
        last.copyBufferToBuffer(timer.result, 0, timer.copy, 0, 16)
      }
      device.queue.submit([last.finish()])
      if (isTimed) readTimer().catch(() => {})
      frame++
    },
  }
}
