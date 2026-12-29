// Draws solids, lines and lights above the plaque, listed again on each frame. Also what the metal
// needs to know about them: their reflection and their shadow.

import { createSolids, VERTEX_FLOATS } from './meshes.js'
import { frameAlong, scale, subtract } from './vector.js'

const INSTANCE_FLOATS = 22
const LINE_FLOATS = 12
const COLOR = 'rgba8unorm-srgb'
const DEPTH = 'depth24plus'
const SHADOW = 'rg8unorm'
const SHADOW_SIZE = [1024, 683]
const REFLECTION_SCALE = 0.5
const SAMPLES = 4
const VIEW_FLOATS = 24

export const PLAIN = 0
export const SUN = 1
export const GLASS = 2
export const RING = 3
export const STARS = 4
export const PLANET = 10

const isBlended = (kind) => kind === GLASS || kind === RING

class List {
  constructor(floats) {
    this.floats = floats
    this.data = new Float32Array(floats * 256)
    this.count = 0
  }

  push(values) {
    if ((this.count + 1) * this.floats > this.data.length) {
      const data = new Float32Array(this.data.length * 2)
      data.set(this.data)
      this.data = data
    }
    this.data.set(values, this.count++ * this.floats)
  }

  upload(device) {
    if (!this.buffer || this.buffer.size < this.data.byteLength) {
      this.buffer?.destroy()
      this.buffer = device.createBuffer({
        size: this.data.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      })
    }
    if (this.count) device.queue.writeBuffer(this.buffer, 0, this.data, 0, this.count * this.floats)
  }
}

const attributes = (first, ...sizes) => {
  let offset = 0
  return sizes.map((size, i) => {
    const attribute = {
      shaderLocation: first + i,
      offset,
      format: size > 1 ? `float32x${size}` : 'float32',
    }
    offset += size * 4
    return attribute
  })
}

export class Stage {
  // Heights are from top, the front of the plaque
  constructor(device, code, figures, top) {
    this.device = device
    this.top = top
    const meshes = { ...createSolids(), ...figures }
    this.meshes = Object.fromEntries(
      Object.entries(meshes).map(([name, { vertices, indices }]) => [
        name,
        {
          vertices: this.createBuffer(new Float32Array(vertices), GPUBufferUsage.VERTEX),
          indices: this.createBuffer(new Uint32Array(indices), GPUBufferUsage.INDEX),
          count: indices.length,
          solid: new List(INSTANCE_FLOATS),
          blended: new List(INSTANCE_FLOATS),
        },
      ]),
    )
    this.lines = new List(LINE_FLOATS)
    this.lights = new List(LINE_FLOATS)
    this.labels = []
    this.presence = 0
    this.createPipelines(device.createShaderModule({ code }))
    this.shadow = this.createTarget(SHADOW_SIZE, SHADOW)
    this.resize(1, 1)
  }

  createBuffer(data, usage) {
    const { buffer } = data
    const result = this.device.createBuffer({
      size: buffer.byteLength,
      usage: usage | GPUBufferUsage.COPY_DST,
    })
    this.device.queue.writeBuffer(result, 0, data)
    return result
  }

  createPipelines(module) {
    const { device } = this
    const bindGroupLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
          buffer: { type: 'uniform' },
        },
      ],
    })
    const layout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] })
    const solidBuffers = [
      { arrayStride: VERTEX_FLOATS * 4, attributes: attributes(0, 3, 3, 1, 1) },
      {
        arrayStride: INSTANCE_FLOATS * 4,
        stepMode: 'instance',
        attributes: attributes(4, 3, 3, 3, 3, 3, 1, 4, 2),
      },
    ]
    const lineBuffers = [
      {
        arrayStride: LINE_FLOATS * 4,
        stepMode: 'instance',
        attributes: attributes(0, 3, 3, 1, 3, 1, 1),
      },
    ]
    const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
    const largest = { operation: 'max', srcFactor: 'one', dstFactor: 'one' }
    const create = (vertex, fragment, options) =>
      device.createRenderPipeline({
        layout,
        vertex: {
          module,
          entryPoint: vertex,
          buffers: vertex === 'solidVertex' ? solidBuffers : lineBuffers,
        },
        fragment: { module, entryPoint: fragment, targets: [options.target] },
        primitive: { topology: vertex === 'solidVertex' ? 'triangle-list' : 'triangle-strip' },
        ...(options.count && {
          depthStencil: {
            format: DEPTH,
            depthCompare: 'less-equal',
            depthWriteEnabled: options.writesDepth,
          },
          multisample: { count: options.count },
        }),
      })
    const blended = { format: COLOR, blend: { color: over, alpha: over } }
    const createSet = (count) => ({
      solid: create('solidVertex', 'solidFragment', {
        target: { format: COLOR },
        count,
        writesDepth: true,
      }),
      blended: create('solidVertex', 'solidFragment', {
        target: blended,
        count,
        writesDepth: false,
      }),
      line: create('lineVertex', 'lineFragment', { target: blended, count, writesDepth: false }),
    })
    this.cameraPipelines = createSet(SAMPLES)
    this.reflectionPipelines = createSet(1)
    this.shadowPipeline = create('solidVertex', 'shadowFragment', {
      target: { format: SHADOW, blend: { color: largest, alpha: largest } },
    })
    this.views = [0, 1, 2].map((mode) => {
      const buffer = this.createBuffer(new Float32Array(VIEW_FLOATS), GPUBufferUsage.UNIFORM)
      const entries = [{ binding: 0, resource: { buffer } }]
      return {
        mode,
        buffer,
        bindGroup: device.createBindGroup({ layout: bindGroupLayout, entries }),
      }
    })
  }

  createTarget(size, format, sampleCount = 1) {
    return this.device.createTexture({
      size,
      format,
      sampleCount,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
  }

  // Small until something has to be shown
  resize(width, height) {
    if (this.image?.width === width && this.image.height === height) return false
    for (const texture of [this.samples, this.depth, this.image, this.mirror, this.mirrorDepth])
      texture?.destroy()
    const size = [width, height]
    const half = size.map((v) => Math.max(1, Math.round(v * REFLECTION_SCALE)))
    this.samples = this.createTarget(size, COLOR, SAMPLES)
    this.depth = this.createTarget(size, DEPTH, SAMPLES)
    this.image = this.createTarget(size, COLOR)
    this.mirror = this.createTarget(half, COLOR)
    this.mirrorDepth = this.createTarget(half, DEPTH)
    return true
  }

  // presence, from 0 to 1, is how much of everything is there
  begin(presence) {
    this.presence = presence
    this.lines.count = this.lights.count = 0
    this.labels = []
    for (const { solid, blended } of Object.values(this.meshes)) solid.count = blended.count = 0
  }

  // axes are the three axes of the mesh, with their length
  mesh(
    name,
    axes,
    origin,
    color,
    { kind = PLAIN, gloss = 0.3, metal = 0, bend = 0, glow = 0, pivot = [0, 0] } = {},
  ) {
    if (axes.some((axis) => Math.hypot(...axis) < 1e-5)) return
    const { solid, blended } = this.meshes[name]
    const list = isBlended(kind) ? blended : solid
    const [x, y, z] = origin
    list.push([
      ...axes.flat(),
      x,
      y,
      z + this.top,
      ...color,
      kind,
      gloss,
      metal,
      bend,
      glow,
      ...pivot,
    ])
  }

  sphere(origin, radius, color, { axes = frameAlong([0, 0, 1]), ...options } = {}) {
    const sized = axes.map((axis) => scale(axis, radius))
    this.mesh('sphere', sized, origin, color, options)
  }

  // A cylinder between two points, or another mesh as long as 1 along z
  tube(a, b, radius, color, { name = 'cylinder', turn = 0, ...options } = {}) {
    const span = subtract(b, a)
    const [x, y] = frameAlong(span, turn)
    this.mesh(name, [scale(x, radius), scale(y, radius), span], a, color, options)
  }

  line(a, b, radius, color, alpha = 1) {
    if (radius * alpha * this.presence > 1e-3) this.push(this.lines, a, b, radius, color, alpha, 0)
  }

  push(list, a, b, radius, color, alpha, soft) {
    const { top } = this
    const strength = alpha * this.presence
    list.push([a[0], a[1], a[2] + top, b[0], b[1], b[2] + top, radius, ...color, strength, soft])
  }

  path(points, radius, color, alpha = 1) {
    for (let i = 1; i < points.length; i++)
      this.line(points[i - 1], points[i], radius, color, alpha)
  }

  // A soft light, around a point or a line
  light(a, radius, color, strength = 1, b = a) {
    if (radius * strength * this.presence > 1e-3)
      this.push(this.lights, a, b, radius, color, strength, 1)
  }

  label(text, position, { detail = '', alpha = 1, below = false, centered = false } = {}) {
    this.labels.push({ text, position, detail, alpha: alpha * this.presence, below, centered })
  }

  render(encoder, { eye, right, up, forward, light, half, time }) {
    const { device } = this
    for (const { mode, buffer } of this.views)
      device.queue.writeBuffer(
        buffer,
        0,
        new Float32Array([
          ...[...eye, mode],
          ...[...right, this.top],
          ...[...up, time],
          ...[...forward, 0],
          ...[...light, 0],
          ...[...half.slice(0, 2), 0, 0],
        ]),
      )
    const meshes = Object.values(this.meshes)
    for (const { solid, blended } of meshes) {
      solid.upload(device)
      blended.upload(device)
    }
    this.lines.upload(device)
    this.lights.upload(device)

    const drawMeshes = (pass, pipeline, name) => {
      pass.setPipeline(pipeline)
      for (const mesh of meshes) {
        if (!mesh[name].count) continue
        pass.setVertexBuffer(0, mesh.vertices)
        pass.setVertexBuffer(1, mesh[name].buffer)
        pass.setIndexBuffer(mesh.indices, 'uint32')
        pass.drawIndexed(mesh.count, mesh[name].count)
      }
    }
    const drawAll = (view, pipelines, colorAttachment, depth) => {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ loadOp: 'clear', ...colorAttachment }],
        depthStencilAttachment: {
          view: depth.createView(),
          depthClearValue: 1,
          depthLoadOp: 'clear',
          depthStoreOp: 'discard',
        },
      })
      pass.setBindGroup(0, view.bindGroup)
      drawMeshes(pass, pipelines.solid, 'solid')
      drawMeshes(pass, pipelines.blended, 'blended')
      pass.setPipeline(pipelines.line)
      for (const list of [this.lines, this.lights]) {
        if (!list.count) continue
        pass.setVertexBuffer(0, list.buffer)
        pass.draw(4, list.count)
      }
      pass.end()
    }
    const [camera, reflection, shadow] = this.views
    drawAll(
      camera,
      this.cameraPipelines,
      {
        view: this.samples.createView(),
        resolveTarget: this.image.createView(),
        storeOp: 'discard',
      },
      this.depth,
    )
    drawAll(
      reflection,
      this.reflectionPipelines,
      { view: this.mirror.createView(), storeOp: 'store' },
      this.mirrorDepth,
    )
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: this.shadow.createView(), loadOp: 'clear', storeOp: 'store' }],
    })
    pass.setBindGroup(0, shadow.bindGroup)
    drawMeshes(pass, this.shadowPipeline, 'solid')
    pass.end()
  }
}
