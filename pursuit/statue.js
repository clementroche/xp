// Loads the statue from a glTF file and breaks it into shards.

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
const ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }

export const FLOATS_PER_VERTEX = 10 // position, normal, occlusion, shard, uv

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

  // Each triangle joins the closest of a few triangles picked at random
  const triangles = indices.length / 3
  const centers = new Float32Array(triangles * 3)
  for (let t = 0; t < triangles; t++) {
    for (let corner = 0; corner < 3; corner++) {
      place(indices[t * 3 + corner]).forEach((v, axis) => (centers[t * 3 + axis] += v / 3))
    }
  }
  const random = createRandom(109)
  const seeds = Array.from({ length: shards }, () => Math.floor(random() * triangles) * 3)

  const vertices = new Float32Array(indices.length * FLOATS_PER_VERTEX)
  const pivots = new Float32Array(shards * 4) // w counts triangles, then holds a random number
  for (let t = 0; t < triangles; t++) {
    let shard = 0
    let closest = Infinity
    for (let s = 0; s < shards; s++) {
      const dx = centers[t * 3] - centers[seeds[s]]
      const dy = centers[t * 3 + 1] - centers[seeds[s] + 1]
      const dz = centers[t * 3 + 2] - centers[seeds[s] + 2]
      const distance = dx * dx + dy * dy + dz * dz
      if (distance < closest) [shard, closest] = [s, distance]
    }
    for (let axis = 0; axis < 3; axis++) pivots[shard * 4 + axis] += centers[t * 3 + axis]
    pivots[shard * 4 + 3]++

    for (let corner = t * 3; corner < t * 3 + 3; corner++) {
      const i = indices[corner]
      vertices.set(
        [
          ...place(i),
          ...normals.subarray(i * 3, i * 3 + 3),
          occlusion[i] / 255,
          shard,
          uvs[i * 2] / 65535,
          uvs[i * 2 + 1] / 65535,
        ],
        corner * FLOATS_PER_VERTEX,
      )
    }
  }
  for (let s = 0; s < shards; s++) {
    const count = Math.max(pivots[s * 4 + 3], 1)
    for (let axis = 0; axis < 3; axis++) pivots[s * 4 + axis] /= count
    pivots[s * 4 + 3] = random()
  }

  return { vertices, pivots, relief: await relief }
}
