import { FLOATS_PER_VERTEX, MATERIAL } from './level.js'
import { lookAt, perspective } from './math.js'

const FORMAT = 'rgba8unorm'
const DEPTH_FORMAT = 'depth24plus'
const SAMPLES = 4
const FOV = (40 * Math.PI) / 180
const NEAR = 0.1
const FAR = 1000
const STAGES = {
  intro: { background: [1, 1, 1, 1], glow: 0, sea: { height: -2, scale: 2, spark: [0.05, 0.6, 0] } },
  level: { background: [0, 0, 0, 1], glow: 0.6, sea: { height: 0, scale: 1, spark: [0.85, 1, 0.8] } },
}
const MAX_PIXEL_RATIO = 2
const LINE_WIDTH = 1.2 // CSS pixels
const GLOW_HEIGHT = 270
const NOISE_EVERY = 5 / 60 // seconds
const MAX_INSTANCES = 2048
const SEA_VERTICES = 180 * 180 * 6 // keep in sync with SEA_CELLS in scene.wgsl
const POST_SIZE = 512

export const TRAILS = 8
// Its size, roughly
const AGENT = { depth: 0.5, height: 1.1 }

const ALPHA = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
}

function createVideo(name) {
  const video = document.createElement('video')
  Object.assign(video, { muted: true, loop: true, playsInline: true })
  video.src = new URL(`./assets/screens/${name}.mp4`, import.meta.url)
  // Its screen stays black if it can't play
  video.play().catch(() => {})
  return video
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
    intro: add(level.intro.still),
    phone: add(level.intro.phone),
    level: add(level.level),
    treadmill: add(level.treadmill),
    belt: add(level.belt),
    posts: level.posts.map(add),
  }
  const [bodyCount] = character.counts
  const characterVertices = new Float32Array((character.positions.length / 3) * FLOATS_PER_VERTEX)
  for (let i = 0; i < characterVertices.length / FLOATS_PER_VERTEX; i++) {
    characterVertices[i * FLOATS_PER_VERTEX + 8] = i < bodyCount ? MATERIAL.body : MATERIAL.white
  }
  const agent = addMesh({ vertices: characterVertices, indices: character.indices })
  // The edges of the agent, then the path of its dash
  const trail = new Float32Array((character.edges.length + 1) * 8)
  const trails = Array.from({ length: TRAILS }, () => addLines(trail))

  function createBuffer(data, usage) {
    const buffer = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST })
    device.queue.writeBuffer(buffer, 0, data)
    return buffer
  }
  const vertexBuffer = createBuffer(new Float32Array(vertices), GPUBufferUsage.VERTEX)
  const indexBuffer = createBuffer(new Uint32Array(indices), GPUBufferUsage.INDEX)
  const pointBuffer = createBuffer(new Float32Array(points), GPUBufferUsage.STORAGE)
  const instances = new Float32Array(MAX_INSTANCES * 4)
  const instanceBuffer = createBuffer(instances, GPUBufferUsage.VERTEX)
  const uniforms = new Float32Array(48)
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
  const postTexture = createTexture([POST_SIZE, POST_SIZE, level.posts.length])
  level.posts.forEach(({ image }, layer) => {
    device.queue.copyExternalImageToTexture({ source: image }, { texture: postTexture, origin: [0, 0, layer] }, [
      POST_SIZE,
      POST_SIZE,
    ])
  })

  const screens = {
    sign: { video: createVideo('sign'), texture: createTexture([1124, 624]) },
    terminal: { video: createVideo('terminal'), texture: createTexture([450, 450]) },
  }
  const terminalVideos = { green: screens.terminal.video, red: createVideo('terminal-red') }

  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  const { VERTEX, FRAGMENT } = GPUShaderStage
  const sceneLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} },
      { binding: 1, visibility: FRAGMENT, sampler: {} },
      { binding: 2, visibility: FRAGMENT, texture: { viewDimension: '2d-array' } },
      { binding: 3, visibility: FRAGMENT, texture: {} },
      { binding: 4, visibility: FRAGMENT, texture: {} },
      { binding: 5, visibility: VERTEX, buffer: { type: 'read-only-storage' } },
    ],
  })
  const sceneGroup = device.createBindGroup({
    layout: sceneLayout,
    entries: [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 1, resource: sampler },
      { binding: 2, resource: postTexture.createView({ dimension: '2d-array' }) },
      { binding: 3, resource: screens.sign.texture.createView() },
      { binding: 4, resource: screens.terminal.texture.createView() },
      { binding: 5, resource: { buffer: pointBuffer } },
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
      fragment: { module: sceneModule, entryPoint: fragment, targets: [{ format: FORMAT, blend }] },
      depthStencil: { format: DEPTH_FORMAT, depthCompare: 'less', depthWriteEnabled: !blend },
      multisample: { count: SAMPLES },
    })
  const createPostPipeline = (fragment, format, constants) =>
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: postModule, entryPoint: 'screenVertex' },
      fragment: { module: postModule, entryPoint: fragment, targets: [{ format }], constants },
    })

  const [solid, line, trailLine, trailPath, sea, checkpoint, bright, blurX, blurY, final] = await Promise.all([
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
    createPipeline('pathVertex', 'pathFragment', { blend: ALPHA }),
    createPipeline('seaVertex', 'seaFragment', { buffers: [], blend: ALPHA }),
    createPipeline('checkpointVertex', 'checkpointFragment', { blend: ALPHA }),
    createPostPipeline('brightFragment', FORMAT),
    createPostPipeline('blurFragment', FORMAT, { HORIZONTAL: 1 }),
    createPostPipeline('blurFragment', FORMAT, { HORIZONTAL: 0 }),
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
    const glowSize = [Math.min(Math.max(Math.round((GLOW_HEIGHT * width) / height), 1), limit), GLOW_HEIGHT]
    const textures = [
      createTexture([width, height], attachment),
      createTexture([width, height], { ...attachment, format: DEPTH_FORMAT }),
      createTexture([width, height]),
      createTexture(glowSize),
      createTexture(glowSize),
    ]
    const [color, depth, scene, glow, glowSwap] = textures.map((texture) => texture.createView())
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
        { pipeline: bright, view: glow, group: createGroup(bright, { 0: sampler, 1: scene }) },
        { pipeline: blurX, view: glowSwap, group: createGroup(blurX, { 0: sampler, 1: glow }) },
        { pipeline: blurY, view: glow, group: createGroup(blurY, { 0: sampler, 1: glowSwap }) },
        {
          pipeline: final,
          group: createGroup(final, { 0: sampler, 1: scene, 2: { buffer: postUniformBuffer }, 3: glow }),
        },
      ],
    }
  }

  function updateScreens() {
    for (const { video, texture } of Object.values(screens)) {
      if (video.readyState < 2 || !video.videoWidth) continue
      const size = [Math.min(video.videoWidth, texture.width), Math.min(video.videoHeight, texture.height)]
      try {
        device.queue.copyExternalImageToTexture({ source: video }, { texture }, size)
      } catch {
        // The screen keeps its last picture, the game goes on
      }
    }
  }

  // The agent, turned and moved to its place. `stretch` is how far its back and its feet are left behind.
  function placeAgent({ x, y, z, angle, stretch: [sx, sy, sz] = [0, 0, 0] }, write) {
    const { positions } = character
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const length = Math.hypot(sx, sz) || 1
    for (let i = 0; i < positions.length / 3; i++) {
      const [px, py, pz] = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
      const [ox, oz] = [px * cos + pz * sin, pz * cos - px * sin]
      const back = Math.min(Math.max(0.5 - (ox * sx + oz * sz) / length / AGENT.depth, 0), 1)
      const behind = back * 0.6 + Math.max(1 - py / AGENT.height, 0) * 0.4
      write(i, x + ox - sx * behind, y + py - sy * behind, z + oz - sz * behind)
    }
  }

  let seed = 0
  let seedTime = 0

  return {
    // Leaves the shape of the agent behind, and a line of light up to where it goes
    setTrail(index, place, end) {
      const placed = []
      placeAgent(place, (i, ...point) => (placed[i] = point))
      character.edges.forEach(([a, b], i) => {
        trail.set(placed[a], i * 8)
        trail.set(placed[b], i * 8 + 4)
      })
      trail.set([place.x, place.y, place.z, 0, ...end], character.edges.length * 8)
      device.queue.writeBuffer(pointBuffer, trails[index].first * 32, trail)
    },

    // Some browsers only play videos after a click, a tap or a key
    playVideos() {
      for (const video of [screens.sign.video, ...Object.values(terminalVideos)]) {
        if (video.paused) video.play().catch(() => {})
      }
    },

    setTerminal(color) {
      screens.terminal.video = terminalVideos[color]
    },

    // `phone` is its height, and `fade` goes from 0 to 1, all black
    draw({
      stage,
      phone,
      fade,
      time,
      eye,
      target,
      appeared,
      treadmills,
      agent: place,
      checkpoints,
      trails: visibleTrails,
    }) {
      const {
        background,
        glow,
        sea: { height: seaHeight, scale, spark },
      } = STAGES[stage]
      resize()
      updateScreens()
      const { width, height } = targets
      const pixelRatio = width / Math.max(canvas.clientWidth, 1)

      uniforms.set(lookAt(eye, target), 0)
      uniforms.set(perspective(FOV, width / height, NEAR, FAR), 16)
      uniforms.set([...eye, time, width, height, LINE_WIDTH * pixelRatio], 32)
      uniforms.set([appeared.green, appeared.black, appeared.solid, seaHeight, scale, ...spark], 39)
      device.queue.writeBuffer(uniformBuffer, 0, uniforms)

      if (time - seedTime > NOISE_EVERY) {
        seed = Math.random()
        seedTime = time
      }
      postUniforms.set([seed, pixelRatio, glow, fade])
      device.queue.writeBuffer(postUniformBuffer, 0, postUniforms)

      if (place) {
        placeAgent(place, (i, ...point) => characterVertices.set(point, i * FLOATS_PER_VERTEX))
        device.queue.writeBuffer(vertexBuffer, agent.base * FLOATS_PER_VERTEX * 4, characterVertices)
      }

      let used = 0
      const addInstances = (list) => {
        const kept = list.slice(0, MAX_INSTANCES - used)
        kept.forEach((instance, i) => instances.set(instance, (used + i) * 4))
        used += kept.length
        return { first: used - kept.length, count: kept.length }
      }
      const origin = addInstances([[0, 0, 0, 0]])
      const posts = treadmills.flatMap((treadmill) => treadmill.posts)
      const levelThings = () => [
        { ...models.level, at: origin },
        { ...models.treadmill, at: addInstances(treadmills.map(({ x, z }) => [x, 0, z, 0])) },
        { ...models.belt, at: addInstances(treadmills.map(({ x, z, offset }) => [x + offset, 0, z, 0])) },
        ...models.posts.map((model, type) => ({
          ...model,
          at: addInstances(posts.filter((post) => post.type === type).map(({ x, z }) => [x, 1, z, type])),
        })),
      ]
      const introThings = () => [
        { ...models.intro, at: origin },
        { ...models.phone, at: addInstances([[0, phone, 0, 0]]) },
      ]
      const things = stage === 'intro' ? introThings() : levelThings()
      if (place) things.push({ mesh: agent, at: origin })
      const checkpointsAt = addInstances(
        (stage === 'intro' ? [] : checkpoints).map(({ place: at, green }) => [...at, green]),
      )
      const trailsAt = addInstances(visibleTrails.map(({ alpha }) => [0, 0, 0, alpha]))
      device.queue.writeBuffer(instanceBuffer, 0, instances, 0, used * 4)

      const encoder = device.createCommandEncoder()
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: targets.color,
            resolveTarget: targets.scene,
            loadOp: 'clear',
            storeOp: 'discard',
            clearValue: background,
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
      for (const { lines, at } of things) if (lines) drawLines(lines, at.first, at.count)

      pass.setPipeline(sea)
      pass.draw(SEA_VERTICES)
      if (checkpointsAt.count) {
        pass.setPipeline(checkpoint)
        pass.draw(24, checkpointsAt.count, 0, checkpointsAt.first)
      }
      pass.setPipeline(trailLine)
      const edges = character.edges.length
      const drawnTrails = visibleTrails.slice(0, trailsAt.count)
      drawnTrails.forEach(({ index }, i) => {
        drawLines({ first: trails[index].first, count: edges }, trailsAt.first + i, 1)
      })
      pass.setPipeline(trailPath)
      drawnTrails.forEach(({ index }, i) => {
        drawLines({ first: trails[index].first + edges, count: 1 }, trailsAt.first + i, 1)
      })
      pass.end()

      for (const { pipeline, view, group } of targets.passes) {
        const post = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: view ?? context.getCurrentTexture().createView(),
              loadOp: 'clear',
              storeOp: 'store',
            },
          ],
        })
        post.setPipeline(pipeline)
        post.setBindGroup(0, group)
        post.draw(3)
        post.end()
      }
      device.queue.submit([encoder.finish()])
    },
  }
}
