// Loads the statue from a glTF file and breaks it into shards.

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
const ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }

export const FLOATS_PER_VERTEX = 10 // position, normal, occlusion, shard, uv
const SHARD = 7
const CRACK_BEND = 0.03

async function load(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not load ${url}`)
  return response
}

// Always the same shards, so the explosion doesn't depend on luck.
function createRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

// The part of a polygon that is closer to its shard than to another one
function clip(polygon, other) {
  return polygon.flatMap((a, i) => {
    const b = polygon[(i + 1) % polygon.length]
    const from = a.distances[other]
    const to = b.distances[other]
    const kept = from >= 0 ? [a] : []
    if (from >= 0 === to >= 0) return kept
    const t = from / (from - to)
    return [
      ...kept,
      { vertex: mix(a.vertex, b.vertex, t), distances: mix(a.distances, b.distances, t) },
    ]
  })
}

// `height` and `bottom` place the statue, whatever the units of the file.
export async function loadStatue(url, { height, bottom, shards }) {
  const gltf = await (await load(url)).json()
  const buffers = await Promise.all(
    gltf.buffers.map(async ({ uri }) => (await load(new URL(uri, url))).arrayBuffer()),
  )

  function read(index) {
    const { bufferView, byteOffset = 0, componentType, count, type } = gltf.accessors[index]
    const view = gltf.bufferViews[bufferView]
    const length = COMPONENTS[type]
    const Array = ARRAYS[componentType]
    const stride = view.byteStride ?? length * Array.BYTES_PER_ELEMENT
    const start = (view.byteOffset ?? 0) + byteOffset
    const values = new Array(count * length)
    for (let i = 0; i < count; i++) {
      values.set(new Array(buffers[view.buffer], start + i * stride, length), i * length)
    }
    return values
  }

  // How the surface tilts along u and v in red and green, and how deep it is in blue
  const relief = load(new URL(gltf.images[0].uri, url)).then((response) => response.blob())

  const primitive = gltf.meshes[0].primitives[0]
  const positions = read(primitive.attributes.POSITION)
  const normals = read(primitive.attributes.NORMAL)
  const occlusion = read(primitive.attributes._OCCLUSION)
  const uvs = read(primitive.attributes.TEXCOORD_0)
  const indices = read(primitive.indices)

  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  positions.forEach((v, i) => {
    min[i % 3] = Math.min(min[i % 3], v)
    max[i % 3] = Math.max(max[i % 3], v)
  })
  const scale = height / (max[1] - min[1])
  const offset = [-(min[0] + max[0]) / 2, bottom / scale - min[1], -(min[2] + max[2]) / 2]
  const place = (i) => offset.map((v, axis) => (positions[i * 3 + axis] + v) * scale)

  // Each point of the surface joins the closest of a few points picked at random. The noise bends the
  // cracks between them.
  const count = positions.length / 3
  const random = createRandom(109)
  const placed = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) placed.set(place(i), i * 3)
  const seeds = Array.from({ length: shards }, () => {
    const i = Math.floor(random() * count) * 3
    return placed.slice(i, i + 3)
  })
  const bent = placed.map((v, i) => {
    const next = placed[i - (i % 3) + ((i + 1) % 3)]
    const last = placed[i - (i % 3) + ((i + 2) % 3)]
    return v + CRACK_BEND * (Math.sin(next * 17 + (i % 3)) + Math.sin(last * 29 + v * 11))
  })
  const distance = (i, [x, y, z]) =>
    (bent[i * 3] - x) ** 2 + (bent[i * 3 + 1] - y) ** 2 + (bent[i * 3 + 2] - z) ** 2
  const closest = new Uint16Array(count)
  for (let i = 0; i < count; i++) {
    let least = Infinity
    for (let s = 0; s < shards; s++) {
      const d = distance(i, seeds[s])
      if (d < least) [closest[i], least] = [s, d]
    }
  }

  const vertices = []
  const pivots = new Float32Array(shards * 4) // w counts triangles, then holds a random number
  const addTriangle = (corners, shard) => {
    for (const corner of corners) {
      for (let axis = 0; axis < 3; axis++) pivots[shard * 4 + axis] += corner[axis] / 3
      corner[SHARD] = shard
      for (const value of corner) vertices.push(value)
    }
    pivots[shard * 4 + 3]++
  }
  const createVertex = (i) => [
    ...placed.subarray(i * 3, i * 3 + 3),
    ...normals.subarray(i * 3, i * 3 + 3),
    occlusion[i] / 255,
    0,
    uvs[i * 2] / 65535,
    uvs[i * 2 + 1] / 65535,
  ]
  for (let t = 0; t < indices.length; t += 3) {
    const triangle = indices.subarray(t, t + 3)
    const owners = [...new Set([...triangle].map((i) => closest[i]))]
    // A crack goes through the triangle, not around it, or the shards would have teeth
    for (const shard of owners) {
      let polygon = [...triangle].map((i) => ({
        vertex: createVertex(i),
        distances: owners.map((s) => distance(i, seeds[s]) - distance(i, seeds[shard])),
      }))
      owners.forEach((other, o) => {
        if (other !== shard) polygon = clip(polygon, o)
      })
      for (let i = 2; i < polygon.length; i++) {
        addTriangle([polygon[0].vertex, polygon[i - 1].vertex, polygon[i].vertex], shard)
      }
    }
  }
  for (let s = 0; s < shards; s++) {
    const triangles = Math.max(pivots[s * 4 + 3], 1)
    for (let axis = 0; axis < 3; axis++) pivots[s * 4 + axis] /= triangles
    pivots[s * 4 + 3] = random()
  }

  return { vertices: new Float32Array(vertices), pivots, relief: await relief }
}
