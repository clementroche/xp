const SIZE = 512
const FORMAT = 'r16float'
const CLOSING_SPEED = 0.1 // heights of the picture per second. A slow move tears 0.125 on each side
const VELOCITY_EASING = 0.5 // at each frame
const FPS = 60

export async function createTear(device, code) {
  const module = device.createShaderModule({ label: 'tear', code })
  const pipeline = await device.createRenderPipelineAsync({
    label: 'tear',
    layout: 'auto',
    vertex: { module },
    fragment: { module, targets: [{ format: FORMAT }] },
  })
  const paramsBuffer = device.createBuffer({
    size: 40,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  // Each frame reads the tear of the last one from one texture and writes it to the other
  const views = [0, 1].map(() =>
    device
      .createTexture({
        size: [SIZE, SIZE],
        format: FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      })
      .createView(),
  )
  const groups = views.map((view) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: paramsBuffer } },
        { binding: 1, resource: view },
      ],
    }),
  )

  let current = 0
  let easedVelocity = [0, 0]

  return {
    views,
    // Returns the index of the view that is up to date
    update(encoder, pointer, [width, height], frames) {
      const velocity = pointer.moved ? pointer.velocity : [0, 0]
      const easing = 1 - (1 - VELOCITY_EASING) ** frames
      easedVelocity = easedVelocity.map((v, i) => v + (velocity[i] - v) * easing)
      // prettier-ignore
      device.queue.writeBuffer(paramsBuffer, 0, new Float32Array([
        ...(pointer.position ?? [0, 0]),
        ...(pointer.previous ?? [0, 0]),
        ...easedVelocity,
        width / height,
        (CLOSING_SPEED * frames) / FPS,
        Number(pointer.moved), 0,
      ]))
      const next = 1 - current
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: views[next], loadOp: 'clear', storeOp: 'store' }],
      })
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, groups[current])
      pass.draw(3)
      pass.end()
      current = next
      return current
    },
  }
}
