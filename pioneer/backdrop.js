// The painted skies behind the scenes. Holds two of them, to fade from one to the next.

import { Tween } from './tween.js'
import { smooth } from './vector.js'

const SIZE = [3584, 2048]
const FORMAT = 'rgba8unorm-srgb'
const FADE = 1 // seconds

export class Backdrop {
  constructor(device, code) {
    this.device = device
    const module = device.createShaderModule({ code })
    this.pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vertex' },
      fragment: { module, entryPoint: 'fragment', targets: [{ format: FORMAT }] },
    })
    this.uniforms = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    this.bindGroup = device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uniforms } }],
    })
    this.layers = [0, 0] // the scene that each one shows
    this.isPainted = false
    this.blend = new Tween(0) // from the first to the second
    this.resize([1, 1])
  }

  resize(size) {
    this.texture?.destroy()
    this.texture = this.device.createTexture({
      size: [...size, 2],
      format: FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
  }

  // Shows the sky of a scene, at once when there was none
  show(index, isHidden) {
    this.wanted = index
    if (!isHidden) return
    if (!this.isPainted) this.resize(SIZE)
    this.isPainted = true
    this.paint(index, 0)
    this.blend.to(0, 0)
  }

  // A fade always ends before the next one starts: its two layers are in use
  update(delta) {
    const { blend, layers, wanted } = this
    blend.update(delta)
    if (!this.isPainted || blend.elapsed < blend.duration || layers[blend.target] === wanted) return
    const next = 1 - blend.target
    this.paint(wanted, next)
    blend.to(next, FADE, smooth)
  }

  paint(index, layer) {
    const { device } = this
    this.layers[layer] = index
    device.queue.writeBuffer(this.uniforms, 0, new Float32Array([index, ...SIZE, 0]))
    const encoder = device.createCommandEncoder()
    const view = this.texture.createView({
      dimension: '2d',
      baseArrayLayer: layer,
      arrayLayerCount: 1,
    })
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
    })
    pass.setPipeline(this.pipeline)
    pass.setBindGroup(0, this.bindGroup)
    pass.draw(3)
    pass.end()
    device.queue.submit([encoder.finish()])
  }
}
