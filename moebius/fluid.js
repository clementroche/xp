const SIMULATION_SIZE = 128
const DENSITY_SIZE = 512
const PRESSURE_PASSES = 3 // odd, see the passes below
const FORCE = 5 // per CSS pixel
const SPLAT_SPACING = 16 // CSS pixels, less than the size of a splat
const MAX_SPLATS = 64
const DT = 0.016 // seconds
// Kept at each frame
const VELOCITY_DISSIPATION = 0.98
const DENSITY_DISSIPATION = 0.97
const PRESSURE_DISSIPATION = 0.8

export async function createFluid(device, code) {
  const module = device.createShaderModule({ label: 'fluid', code })
  const { FRAGMENT } = GPUShaderStage
  const bindGroupLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: FRAGMENT, buffer: {} },
      { binding: 1, visibility: FRAGMENT, sampler: {} },
      { binding: 2, visibility: FRAGMENT, texture: {} },
      { binding: 3, visibility: FRAGMENT, texture: {} },
    ],
  })
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] })
  const paramsBuffer = device.createBuffer({
    size: 48,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })

  const createTarget = (size, format) => {
    const texture = device.createTexture({
      size: [size, size],
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
    return { format, view: texture.createView() }
  }
  // A pass can't write to the texture it reads: it writes to the second one, then they swap
  const createPair = (...options) => [createTarget(...options), createTarget(...options)]
  const velocity = createPair(SIMULATION_SIZE, 'rg16float')
  const density = createPair(DENSITY_SIZE, 'rgba16float')
  const pressure = createPair(SIMULATION_SIZE, 'r16float')
  const curl = createTarget(SIMULATION_SIZE, 'r16float')
  const divergence = createTarget(SIMULATION_SIZE, 'r16float')

  const createPass = async (entryPoint, target, source, other = source) => ({
    view: target.view,
    pipeline: await device.createRenderPipelineAsync({
      label: entryPoint,
      layout,
      vertex: { module },
      fragment: { module, entryPoint, targets: [{ format: target.format }] },
    }),
    group: device.createBindGroup({
      layout: bindGroupLayout,
      entries: [{ buffer: paramsBuffer }, sampler, source.view, other.view].map(
        (resource, binding) => ({ binding, resource }),
      ),
    }),
  })
  // Each pair is written an even number of times, so every frame starts and ends on its first texture
  const passes = await Promise.all([
    createPass('splat', velocity[1], velocity[0]),
    createPass('splat', density[1], density[0]),
    createPass('curl', curl, velocity[1]),
    createPass('vorticity', velocity[0], velocity[1], curl),
    createPass('divergence', divergence, velocity[0]),
    createPass('fadePressure', pressure[1], pressure[0]),
    ...Array.from({ length: PRESSURE_PASSES }, (_, i) =>
      createPass('pressure', pressure[i % 2], pressure[(i + 1) % 2], divergence),
    ),
    createPass('subtractGradient', velocity[1], velocity[0], pressure[0]),
    createPass('advectVelocity', velocity[0], velocity[1], velocity[1]),
    createPass('advectDensity', density[0], density[1], velocity[0]),
  ])

  return {
    views: [density[0].view],
    // Returns the index of the view that is up to date
    update(encoder, { position = [0, 0], previous = position }, [width, height], frames) {
      const move = [(position[0] - previous[0]) * width, (position[1] - previous[1]) * height]
      const splats = Math.min(Math.ceil(Math.hypot(...move) / SPLAT_SPACING), MAX_SPLATS)
      // prettier-ignore
      device.queue.writeBuffer(paramsBuffer, 0, new Float32Array([
        ...position,
        ...previous,
        ...move.map((v) => v * FORCE),
        width / height,
        splats,
        DT * frames,
        VELOCITY_DISSIPATION ** frames,
        DENSITY_DISSIPATION ** frames,
        PRESSURE_DISSIPATION ** frames,
      ]))
      for (const { view, pipeline, group } of passes) {
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
        })
        pass.setPipeline(pipeline)
        pass.setBindGroup(0, group)
        pass.draw(3)
        pass.end()
      }
      return 0
    },
  }
}
