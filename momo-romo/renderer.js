// Draws flat pictures in depth, like a paper theater.

const DISTANCE = 12 // from the camera to the pictures at depth 0
const FIELD = (40 * Math.PI) / 180
const FLOATS = 9 // per vertex: position, uv, tint
const MAX_VERTICES = 20000
const SAMPLES = 4

// The part of the picture that a quad shows, from its top left to its bottom right
const WHOLE = [0, 0, 1, 1]

const loadText = async (path) => (await fetch(new URL(path, import.meta.url))).text()

async function loadTexture(device, path) {
  const response = await fetch(new URL(path, import.meta.url))
  if (!response.ok) throw new Error(`${path} is missing`)
  const bitmap = await createImageBitmap(await response.blob())
  const size = [bitmap.width, bitmap.height]
  const { TEXTURE_BINDING, COPY_DST, RENDER_ATTACHMENT } = GPUTextureUsage
  const texture = device.createTexture({
    label: path,
    size,
    format: 'rgba8unorm',
    usage: TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT,
  })
  device.queue.copyExternalImageToTexture({ source: bitmap }, { texture, premultipliedAlpha: true }, size)
  return texture
}

// `images` are the names of the pictures, in ./images
export async function createRenderer(images) {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available')
  const device = await adapter.requestDevice()
  const format = navigator.gpu.getPreferredCanvasFormat()

  const [code, ...textures] = await Promise.all([
    loadText('./scene.wgsl'),
    ...images.map((name) => loadTexture(device, `./images/${name}.webp`)),
  ])
  const module = device.createShaderModule({ label: 'scene', code })
  const { VERTEX, FRAGMENT } = GPUShaderStage
  const sceneLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} },
      { binding: 1, visibility: FRAGMENT, sampler: {} },
    ],
  })
  const pictureLayout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: FRAGMENT, texture: {} }],
  })
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
  const mask = { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }
  const [picturePipeline, paperPipeline] = await Promise.all([
    device.createRenderPipelineAsync({
      label: 'pictures',
      layout: device.createPipelineLayout({ bindGroupLayouts: [sceneLayout, pictureLayout] }),
      vertex: {
        module,
        entryPoint: 'picture_vertex',
        buffers: [
          {
            arrayStride: FLOATS * 4,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x2' },
              { shaderLocation: 2, offset: 20, format: 'float32x4' },
            ],
          },
        ],
      },
      fragment: {
        module,
        entryPoint: 'picture_fragment',
        targets: [{ format, blend: { color: over, alpha: over } }],
      },
      multisample: { count: SAMPLES },
    }),
    device.createRenderPipelineAsync({
      label: 'paper',
      layout: device.createPipelineLayout({ bindGroupLayouts: [sceneLayout] }),
      vertex: { module, entryPoint: 'paper_vertex' },
      fragment: {
        module,
        entryPoint: 'paper_fragment',
        targets: [{ format, blend: { color: mask, alpha: over } }],
      },
      multisample: { count: SAMPLES },
    }),
  ])

  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  const pictures = Object.fromEntries(
    images.map((name, i) => [
      name,
      device.createBindGroup({
        layout: pictureLayout,
        entries: [{ binding: 0, resource: textures[i].createView() }],
      }),
    ]),
  )
  const sizes = Object.fromEntries(images.map((name, i) => [name, [textures[i].width, textures[i].height]]))

  // One for each canvas. `background` is an [r, g, b] from 0 to 1.
  function createView(canvas, background) {
    const context = canvas.getContext('webgpu')
    context.configure({ device, format, alphaMode: 'opaque' })
    const uniforms = new Float32Array(12)
    const uniformBuffer = device.createBuffer({
      size: uniforms.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    const vertices = new Float32Array(MAX_VERTICES * FLOATS)
    const vertexBuffer = device.createBuffer({
      size: vertices.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    })
    const sceneGroup = device.createBindGroup({
      layout: sceneLayout,
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: sampler },
      ],
    })
    const camera = { x: 0, y: 0, z: DISTANCE }
    const [r, g, b] = background
    let target
    let count = 0
    let steps = []

    function resize() {
      const limit = device.limits.maxTextureDimension2D
      const ratio = Math.min(window.devicePixelRatio, 2)
      const width = Math.max(1, Math.min(Math.round(canvas.clientWidth * ratio), limit))
      const height = Math.max(1, Math.min(Math.round(canvas.clientHeight * ratio), limit))
      if (target?.width === width && target.height === height) return
      canvas.width = width
      canvas.height = height
      target?.destroy()
      target = device.createTexture({
        size: [width, height],
        format,
        sampleCount: SAMPLES,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      })
    }

    function push(texture, points) {
      if (count + points.length > MAX_VERTICES) return
      vertices.set(points.flat(), count * FLOATS)
      const last = steps.at(-1)
      if (last?.texture === texture) last.count += points.length
      else steps.push({ texture, first: count, count: points.length })
      count += points.length
    }

    return {
      camera,

      // In CSS pixels
      getSize: () => [canvas.clientWidth, canvas.clientHeight],

      // Half of what the camera sees at this depth
      getExtent(z = 0) {
        const height = Math.tan(FIELD / 2) * (camera.z - z)
        return [(height * canvas.clientWidth) / canvas.clientHeight, height]
      },

      // Where a point of the canvas is at this depth, from its position in the page
      getPlace(clientX, clientY, z = 0) {
        const { left, top, width, height } = canvas.getBoundingClientRect()
        const [halfWidth, halfHeight] = this.getExtent(z)
        return [
          camera.x + (((clientX - left) / width) * 2 - 1) * halfWidth,
          camera.y + (1 - ((clientY - top) / height) * 2) * halfHeight,
        ]
      },

      // The other way around
      getPoint(x, y, z = 0) {
        const { left, top, width, height } = canvas.getBoundingClientRect()
        const [halfWidth, halfHeight] = this.getExtent(z)
        return [
          left + (((x - camera.x) / halfWidth + 1) / 2) * width,
          top + ((1 - (y - camera.y) / halfHeight) / 2) * height,
        ]
      },

      // x and y are the middle. A negative width mirrors it.
      addPicture(texture, { x, y, z = 0, width, height, uv = WHOLE, opacity = 1 }) {
        const [u0, v0, u1, v1] = uv
        const corner = (cx, cy) => [
          x + cx * width,
          y + cy * height,
          z,
          cx < 0 ? u0 : u1,
          cy > 0 ? v0 : v1,
          0,
          0,
          0,
          opacity,
        ]
        const [a, b, c, d] = [corner(-0.5, 0.5), corner(0.5, 0.5), corner(-0.5, -0.5), corner(0.5, -0.5)]
        push(texture, [a, b, c, c, b, d])
      },

      // Triangles of [x, y, u, v] points. `color` paints them flat.
      addShape(texture, points, { z = 0, color, opacity = 1 } = {}) {
        const tint = color ? [...color, 2 + opacity] : [0, 0, 0, opacity]
        push(
          texture,
          points.map(([x, y, u, v]) => [x, y, z, u, v, ...tint]),
        )
      },

      // The paper, over everything added so far
      addPaper(opening, slide) {
        steps.push({ paper: true })
        uniforms.set(opening, 6)
        uniforms[10] = slide
      },

      draw(time) {
        resize()
        const lens = 1 / Math.tan(FIELD / 2)
        uniforms.set([camera.x, camera.y, camera.z, time, (lens * target.height) / target.width, lens])
        uniforms.set([target.width, target.height], 8)
        device.queue.writeBuffer(uniformBuffer, 0, uniforms)
        device.queue.writeBuffer(vertexBuffer, 0, vertices, 0, count * FLOATS)

        const encoder = device.createCommandEncoder()
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: target.createView(),
              resolveTarget: context.getCurrentTexture().createView(),
              clearValue: { r, g, b, a: 1 },
              loadOp: 'clear',
              storeOp: 'discard',
            },
          ],
        })
        pass.setBindGroup(0, sceneGroup)
        pass.setVertexBuffer(0, vertexBuffer)
        for (const step of steps) {
          if (step.paper) {
            pass.setPipeline(paperPipeline)
            pass.draw(3)
          } else {
            pass.setPipeline(picturePipeline)
            pass.setBindGroup(1, pictures[step.texture])
            pass.draw(step.count, 1, step.first)
          }
        }
        pass.end()
        device.queue.submit([encoder.finish()])
        count = 0
        steps = []
      },
    }
  }

  return { createView, sizes, lost: device.lost }
}
