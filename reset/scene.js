import { FLOATS_PER_VERTEX, LINE, MATERIAL } from './level.js'
import { CENTER } from './lanes.js'
import { lookAt, perspective } from './math.js'
import { drawScreens, POST_SIZE, VARIANTS } from './posts.js'
import { MAX_PLACES } from './wall.js'

const FORMAT = 'rgba8unorm'
const LIGHT_FORMAT = 'rgba16float' // lights go over 1, which makes them glow
const DEPTH_FORMAT = 'depth24plus'
const SAMPLES = 4
export const FOV = (40 * Math.PI) / 180
const NEAR = 0.1
const FAR = 1000
const MAX_PIXEL_RATIO = 2
const LINE_WIDTH = 1.2 // CSS pixels
const GLOW = 0.85 // how strong the bloom is
const GLOWS = 6 // each one half as large as the last
const GLOW_SPREAD = 0.62 // how much of the larger blurs is in the glow
const NOISE_EVERY = 5 / 60 // seconds
const MAX_INSTANCES = 2048
const SEA_VERTICES = 180 * 180 * 6 // keep in sync with SEA_CELLS in scene.wgsl

export const TRAILS = 8

const ALPHA = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
}

export async function createScene(canvas, level, character) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()
  const context = canvas.getContext('webgpu')
  const canvasFormat = navigator.gpu.getPreferredCanvasFormat()
  context.configure({ device, format: canvasFormat })

  const [sceneModule, postModule] = await Promise.all(
    ['scene', 'post'].map(async (name) => {
      const response = await fetch(new URL(`./${name}.wgsl`, import.meta.url))
      return device.createShaderModule({ code: await response.text() })
    }),
  )

  // All the meshes share a buffer, and all the lines another one
  const vertices = []
  const indices = []
  const points = []
  function addMesh(mesh) {
    const added = { first: indices.length, count: mesh.indices.length, base: vertices.length / FLOATS_PER_VERTEX }
    for (const value of mesh.vertices) vertices.push(value)
    for (const index of mesh.indices) indices.push(index)
    return added
  }
  function addLines(lines) {
    const added = { first: points.length / 8, count: lines.length / 8 }
    for (const value of lines) points.push(value)
    return added
  }
  const add = ({ mesh, lines }) => ({ mesh: addMesh(mesh), lines: addLines(lines) })
  const models = {
    treadmill: add(level.treadmill),
    belt: add(level.belt),
    platform: add(level.platform),
    popup: add(level.popup),
    like: add(level.like),
    posts: level.posts.map(add),
  }
  const [bodyCount] = character.counts
  const characterVertices = new Float32Array((character.positions.length / 3) * FLOATS_PER_VERTEX)
  for (let i = 0; i < characterVertices.length / FLOATS_PER_VERTEX; i++) {
    characterVertices[i * FLOATS_PER_VERTEX + 8] = i < bodyCount ? MATERIAL.body : MATERIAL.white
  }
  const agent = addMesh({ vertices: characterVertices, indices: character.indices })
  const edges = new Float32Array(character.edges.length * 8).fill(LINE.agent)
  const agentLines = addLines(edges)
  const trail = new Float32Array(character.edges.length * 8)
  const trails = Array.from({ length: TRAILS }, () => addLines(trail))

  function createBuffer(data, usage) {
    const buffer = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST })
    device.queue.writeBuffer(buffer, 0, data)
    return buffer
  }
  const vertexBuffer = createBuffer(new Float32Array(vertices), GPUBufferUsage.VERTEX)
  const indexBuffer = createBuffer(new Uint32Array(indices), GPUBufferUsage.INDEX)
  const pointBuffer = createBuffer(new Float32Array(points), GPUBufferUsage.STORAGE)
  const wallBuffer = createBuffer(new Float32Array(MAX_PLACES * 8), GPUBufferUsage.STORAGE)
  const instances = new Float32Array(MAX_INSTANCES * 4)
  const instanceBuffer = createBuffer(instances, GPUBufferUsage.VERTEX)
  const uniforms = new Float32Array(44)
  const uniformBuffer = createBuffer(uniforms, GPUBufferUsage.UNIFORM)
  const postUniforms = new Float32Array(4)
  const postUniformBuffer = createBuffer(postUniforms, GPUBufferUsage.UNIFORM)

  const createTexture = (size, options) =>
    device.createTexture({
      size,
      format: FORMAT,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST,
      ...options,
    })
  const screens = drawScreens()
  const postTexture = createTexture([POST_SIZE, POST_SIZE, screens.length], { mipLevelCount: screens[0].length })
  screens.forEach((levels, layer) => {
    levels.forEach((data, mipLevel) => {
      const size = POST_SIZE >> mipLevel
      const to = { texture: postTexture, mipLevel, origin: [0, 0, layer] }
      device.queue.writeTexture(to, data, { bytesPerRow: size * 4 }, [size, size])
    })
  })

  const sampler = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 4,
  })
  const { VERTEX, FRAGMENT } = GPUShaderStage
  const sceneLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} },
      { binding: 1, visibility: FRAGMENT, sampler: {} },
      { binding: 2, visibility: FRAGMENT, texture: { viewDimension: '2d-array' } },
      { binding: 3, visibility: VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: VERTEX, buffer: { type: 'read-only-storage' } },
    ],
  })
  const sceneGroup = device.createBindGroup({
    layout: sceneLayout,
    entries: [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 1, resource: sampler },
      { binding: 2, resource: postTexture.createView({ dimension: '2d-array' }) },
      { binding: 3, resource: { buffer: pointBuffer } },
      { binding: 4, resource: { buffer: wallBuffer } },
    ],
  })

  const getInstanceLayout = (shaderLocation) => ({
    arrayStride: 16,
    stepMode: 'instance',
    attributes: [{ shaderLocation, offset: 0, format: 'float32x4' }],
  })
  const createPipeline = (vertex, fragment, { buffers = [getInstanceLayout(0)], blend } = {}) =>
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [sceneLayout] }),
      vertex: { module: sceneModule, entryPoint: vertex, buffers },
      fragment: { module: sceneModule, entryPoint: fragment, targets: [{ format: LIGHT_FORMAT, blend }] },
      depthStencil: { format: DEPTH_FORMAT, depthCompare: 'less', depthWriteEnabled: !blend },
      multisample: { count: SAMPLES },
    })
  const createPostPipeline = (fragment, format, blend) =>
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: postModule, entryPoint: 'screenVertex' },
      fragment: { module: postModule, entryPoint: fragment, targets: [{ format, blend }] },
    })

  const [solid, line, trailLine, wallFaces, algorithmFace, sea, down, up, final] = await Promise.all([
    createPipeline('solidVertex', 'solidFragment', {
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
        getInstanceLayout(4),
      ],
    }),
    createPipeline('lineVertex', 'lineFragment'),
    createPipeline('lineVertex', 'trailFragment', { blend: ALPHA }),
    createPipeline('wallVertex', 'wallFragment', { buffers: [], blend: ALPHA }),
    createPipeline('algorithmVertex', 'algorithmFragment', { buffers: [], blend: ALPHA }),
    createPipeline('seaVertex', 'seaFragment', { buffers: [], blend: ALPHA }),
    createPostPipeline('downFragment', LIGHT_FORMAT),
    createPostPipeline('upFragment', LIGHT_FORMAT, {
      color: { srcFactor: 'constant', dstFactor: 'one-minus-constant' },
      alpha: { srcFactor: 'one', dstFactor: 'zero' },
    }),
    createPostPipeline('finalFragment', canvasFormat),
  ])

  let targets
  function resize() {
    const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO)
    const limit = device.limits.maxTextureDimension2D
    const width = Math.min(Math.max(Math.round(canvas.clientWidth * ratio), 1), limit)
    const height = Math.min(Math.max(Math.round(canvas.clientHeight * ratio), 1), limit)
    if (targets?.width === width && targets.height === height) return
    for (const texture of targets?.textures ?? []) texture.destroy()
    canvas.width = width
    canvas.height = height

    const attachment = { sampleCount: SAMPLES, usage: GPUTextureUsage.RENDER_ATTACHMENT }
    const light = { format: LIGHT_FORMAT }
    const textures = [
      createTexture([width, height], { ...attachment, ...light }),
      createTexture([width, height], { ...attachment, format: DEPTH_FORMAT }),
      createTexture([width, height], light),
      ...Array.from({ length: GLOWS }, (_, i) =>
        createTexture([Math.max(width >> (i + 1), 1), Math.max(height >> (i + 1), 1)], light),
      ),
    ]
    const [color, depth, scene, ...glows] = textures.map((texture) => texture.createView())
    const createGroup = (pipeline, resources) =>
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: Object.entries(resources).map(([binding, resource]) => ({ binding: Number(binding), resource })),
      })
    targets = {
      width,
      height,
      textures,
      color,
      depth,
      scene,
      passes: [
        ...glows.map((view, i) => ({
          pipeline: down,
          view,
          group: createGroup(down, { 0: sampler, 1: glows[i - 1] ?? scene }),
        })),
        ...glows
          .slice(0, -1)
          .map((view, i) => ({
            pipeline: up,
            view,
            loadOp: 'load',
            group: createGroup(up, { 0: sampler, 1: glows[i + 1] }),
          }))
          .reverse(),
        {
          pipeline: final,
          group: createGroup(final, { 0: sampler, 1: scene, 2: { buffer: postUniformBuffer }, 3: glows[0] }),
        },
      ],
    }
  }

  // The agent, turned and moved to its place.
  function placeAgent({ x, y, z, angle }, write) {
    const { positions } = character
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    for (let i = 0; i < positions.length / 3; i++) {
      const [px, py, pz] = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
      write(i, x + px * cos + pz * sin, y + py, z + pz * cos - px * sin)
    }
  }

  function setEdges(lines, place) {
    const placed = []
    placeAgent(place, (i, ...point) => (placed[i] = point))
    character.edges.forEach(([a, b], i) => {
      lines.set(placed[a], i * 8)
      lines.set(placed[b], i * 8 + 4)
    })
  }

  let seed = 0
  let seedTime = 0

  return {
    // Leaves the shape of the agent behind
    setTrail(index, place) {
      setEdges(trail, place)
      device.queue.writeBuffer(pointBuffer, trails[index].first * 32, trail)
    },

    // `algorithm` is where it is, along z
    draw({ shock, time, eye, target, appeared, lanes, agent: place, algorithm, wall, trails: visibleTrails }) {
      resize()
      const { width, height } = targets
      const pixelRatio = width / Math.max(canvas.clientWidth, 1)

      uniforms.set(lookAt(eye, target), 0)
      uniforms.set(perspective(FOV, width / height, NEAR, FAR), 16)
      uniforms.set([...eye, time, width, height, LINE_WIDTH * pixelRatio], 32)
      uniforms.set([appeared.green, appeared.black, appeared.solid, algorithm], 39)
      device.queue.writeBuffer(uniformBuffer, 0, uniforms)

      if (time - seedTime > NOISE_EVERY) {
        seed = Math.random()
        seedTime = time
      }
      postUniforms.set([seed, pixelRatio, GLOW, shock])
      device.queue.writeBuffer(postUniformBuffer, 0, postUniforms)

      setEdges(edges, place)
      device.queue.writeBuffer(pointBuffer, agentLines.first * 32, edges)
      placeAgent(place, (i, ...point) => characterVertices.set(point, i * FLOATS_PER_VERTEX))
      device.queue.writeBuffer(vertexBuffer, agent.base * FLOATS_PER_VERTEX * 4, characterVertices)

      let used = 0
      const addInstances = (list) => {
        const kept = list.slice(0, MAX_INSTANCES - used)
        kept.forEach((instance, i) => instances.set(instance, (used + i) * 4))
        used += kept.length
        return { first: used - kept.length, count: kept.length }
      }
      const origin = addInstances([[0, 0, 0, 0]])
      const feeds = lanes.filter(({ velocity }) => velocity)
      const platforms = lanes.filter(({ velocity }) => !velocity)
      const posts = lanes.flatMap((lane) => lane.posts)
      const popups = lanes.flatMap(({ z, popups: all }) => all.map((x) => [x, 1, z, 0]))
      const likes = lanes.flatMap((lane) => lane.likes)
      const float = (x) => 1.3 + 0.08 * Math.sin(time * 3 + x)
      const things = [
        { ...models.platform, at: addInstances(platforms.map(({ z }) => [CENTER, 1, z, 0])) },
        { ...models.treadmill, at: addInstances(feeds.map(({ z }) => [CENTER, 0, z, 0])) },
        { ...models.belt, at: addInstances(feeds.map(({ z, offset }) => [CENTER + offset, 0, z, 0])) },
        { ...models.popup, at: addInstances(popups) },
        { ...models.like, at: addInstances(likes.map(({ x, z }) => [x, float(z), z, 0])) },
        ...models.posts.map((model, type) => ({
          ...model,
          at: addInstances(
            posts.filter((post) => post.type === type).map(({ x, z, variant }) => [x, 1, z, type * VARIANTS + variant]),
          ),
        })),
        { mesh: agent, lines: agentLines, at: origin },
      ]
      const trailsAt = addInstances(visibleTrails.map(({ alpha }) => [0, 0, 0, alpha]))
      device.queue.writeBuffer(instanceBuffer, 0, instances, 0, used * 4)

      device.queue.writeBuffer(wallBuffer, 0, wall)

      const encoder = device.createCommandEncoder()
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: targets.color,
            resolveTarget: targets.scene,
            loadOp: 'clear',
            storeOp: 'discard',
            clearValue: [0, 0, 0, 1],
          },
        ],
        depthStencilAttachment: {
          view: targets.depth,
          depthLoadOp: 'clear',
          depthStoreOp: 'discard',
          depthClearValue: 1,
        },
      })
      pass.setBindGroup(0, sceneGroup)

      pass.setPipeline(solid)
      pass.setVertexBuffer(0, vertexBuffer)
      pass.setVertexBuffer(1, instanceBuffer)
      pass.setIndexBuffer(indexBuffer, 'uint32')
      for (const { mesh, at } of things) pass.drawIndexed(mesh.count, at.count, mesh.first, mesh.base, at.first)

      const drawLines = (lines, first, count) => pass.draw(lines.count * 6, count, lines.first * 6, first)
      pass.setPipeline(line)
      pass.setVertexBuffer(0, instanceBuffer)
      for (const { lines, at } of things) drawLines(lines, at.first, at.count)

      pass.setPipeline(sea)
      pass.draw(SEA_VERTICES)
      if (wall.length > 8) {
        pass.setPipeline(wallFaces)
        pass.draw((wall.length / 8 - 1) * 18)
      }
      pass.setPipeline(trailLine)
      visibleTrails.slice(0, trailsAt.count).forEach(({ index }, i) => {
        drawLines(trails[index], trailsAt.first + i, 1)
      })
      pass.setPipeline(algorithmFace)
      pass.draw(6)
      pass.end()

      for (const { pipeline, view, loadOp = 'clear', group } of targets.passes) {
        const post = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: view ?? context.getCurrentTexture().createView(),
              loadOp,
              storeOp: 'store',
            },
          ],
        })
        post.setPipeline(pipeline)
        post.setBindGroup(0, group)
        post.setBlendConstant([GLOW_SPREAD, GLOW_SPREAD, GLOW_SPREAD, 1])
        post.draw(3)
        post.end()
      }
      device.queue.submit([encoder.finish()])
    },
  }
}
