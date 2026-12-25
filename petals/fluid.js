// The fluid that the pointer stirs on the river. See fluid.wgsl.

const TEXELS_PER_UNIT = 4 // of the velocity. The flow has twice as many
const SIZE = [40, 64] // across and along the river. Keep in sync with fluid.wgsl and scene.wgsl
const PRESSURE_PASSES = 3 // odd, see the passes below
const REST = 5 // seconds after the last gust, when nothing moves any more
// Kept at each 60th of a second
const VELOCITY_DISSIPATION = 0.98
const FLOW_DISSIPATION = 0.975
const PRESSURE_DISSIPATION = 0.8

export async function createFluid(device, gusts) {
  const response = await fetch(new URL('./fluid.wgsl', import.meta.url))
  if (!response.ok) throw new Error('Could not load fluid.wgsl')
  const module = device.createShaderModule({ label: 'fluid', code: await response.text() })
  const visibility = GPUShaderStage.FRAGMENT
  const bindGroupLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility, buffer: {} },
      { binding: 1, visibility, sampler: {} },
      { binding: 2, visibility, texture: {} },
      { binding: 3, visibility, texture: {} },
      { binding: 4, visibility, buffer: { type: 'read-only-storage' } },
    ],
  })
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] })
  const params = device.createBuffer({
    size: 48,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })

  const createTarget = (format, scale = 1) => {
    const texture = device.createTexture({
      size: SIZE.map((size) => size * TEXELS_PER_UNIT * scale),
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
    return { format, view: texture.createView() }
  }
  // A pass can't write to the texture it reads: it writes to the second one, then they swap
  const createPair = (...options) => [createTarget(...options), createTarget(...options)]
  const velocity = createPair('rg16float')
  const flow = createPair('rg16float', 2)
  const pressure = createPair('r16float')
  const curl = createTarget('r16float')
  const divergence = createTarget('r16float')

  const createPass = async (entryPoint, target, source, other = source) => ({
    view: target.view,
    pipeline: await device.createRenderPipelineAsync({
      label: entryPoint,
      layout,
      vertex: { module, entryPoint: 'fullscreen' },
      fragment: { module, entryPoint, targets: [{ format: target.format }] },
    }),
    group: device.createBindGroup({
      layout: bindGroupLayout,
      entries: [{ buffer: params }, sampler, source.view, other.view, { buffer: gusts }].map(
        (resource, binding) => ({ binding, resource }),
      ),
    }),
  })
  // Each pair is written an even number of times, so every frame starts and ends on its first texture
  const passes = await Promise.all([
    createPass('stirVelocity', velocity[1], velocity[0]),
    createPass('stirFlow', flow[1], flow[0]),
    createPass('curl', curl, velocity[1]),
    createPass('swirl', velocity[0], velocity[1], curl),
    createPass('divergence', divergence, velocity[0]),
    createPass('fadePressure', pressure[1], pressure[0]),
    ...Array.from({ length: PRESSURE_PASSES }, (_, i) =>
      createPass('pressure', pressure[i % 2], pressure[(i + 1) % 2], divergence),
    ),
    createPass('subtractGradient', velocity[1], velocity[0], pressure[0]),
    createPass('advectVelocity', velocity[0], velocity[1]),
    createPass('advectFlow', flow[0], flow[1], velocity[0]),
  ])

  let last = { time: 0, start: 0 }
  let stirred = -Infinity

  return {
    view: flow[0].view,
    // `start` is where the window begins along the river, a whole number. `gust` is the index of a new
    // one. Returns how many draws it made.
    update(encoder, { time, start, gust = -1 }) {
      if (gust >= 0) stirred = time
      if (time - stirred > REST) return 0
      const delta = Math.min(time - last.time, 0.05)
      const frames = delta * 60
      device.queue.writeBuffer(
        params,
        0,
        new Float32Array([
          ...[-SIZE[0] / 2, start, 0, (start - last.start) * TEXELS_PER_UNIT, delta, gust],
          ...[VELOCITY_DISSIPATION ** frames, FLOW_DISSIPATION ** frames, PRESSURE_DISSIPATION ** frames],
        ]),
      )
      last = { time, start }
      for (const { view, pipeline, group } of passes) {
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
        })
        pass.setPipeline(pipeline)
        pass.setBindGroup(0, group)
        pass.draw(3)
        pass.end()
      }
      return passes.length
    },
  }
}
