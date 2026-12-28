// The painted skies behind the plaque and its scenes. Holds two of them, to fade from one to the
// next.

import { Tween } from './tween.js'
import { smooth } from './vector.js'

const SIZE = [3584, 2048]
const FORMAT = 'rgba8unorm-srgb'
const FADE = 1 // seconds

export class Backdrop {
  // index is the first sky to show, as numbered in backdrop.wgsl
  constructor(device, code, index) {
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
    this.texture = device.createTexture({
      size: [...SIZE, 2],
      format: FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
    this.layers = [index, index] // the sky that each one shows
    this.blend = new Tween(0) // from the first to the second
    this.show(index)
    this.paint(index, 0)
  }

  show(index) {
    this.wanted = index
  }

  // A fade always ends before the next one starts: its two layers are in use
  update(delta) {
    const { blend, layers, wanted } = this
    blend.update(delta)
    if (blend.elapsed < blend.duration || layers[blend.target] === wanted) return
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
