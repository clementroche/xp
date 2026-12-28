// The painted skies behind the scenes. Holds two of them, to fade from one to the next.

import { Tween } from './tween.js'

const SIZE = [3584, 2048]
const FORMAT = 'rgba8unorm-srgb'
const FADE = 1.2 // seconds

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
    this.layers = [-1, -1] // the scene that each one shows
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
    if (this.texture.width === 1) this.resize(SIZE)
    const next = isHidden || this.blend.target ? 0 : 1
    if (this.layers[next] !== index) this.paint(index, next)
    this.blend.to(next, isHidden ? 0 : FADE)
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
