// Reads the glTF and OBJ files of the game.

import { compose, multiply } from './math.js'

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }

export async function load(path) {
  const response = await fetch(new URL(`./assets/${path}`, import.meta.url))
  if (!response.ok) throw new Error(`Could not load ${path}`)
  return response
}

// Each node gets its matrix in the scene, and its geometry if it has one.
export async function loadGlb(path) {
  const buffer = await (await load(path)).arrayBuffer()
  const jsonLength = new DataView(buffer).getUint32(12, true)
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)))
  const start = 20 + jsonLength + 8

  function read(index) {
    const { bufferView, byteOffset = 0, componentType, count, type } = gltf.accessors[index]
    const view = gltf.bufferViews[bufferView]
    const Values = ARRAYS[componentType]
    const from = start + (view.byteOffset ?? 0) + byteOffset
    const length = count * COMPONENTS[type]
    return new Values(buffer.slice(from, from + length * Values.BYTES_PER_ELEMENT))
  }

  const nodes = gltf.nodes.map((node) => ({
    name: node.name,
    extras: node.extras,
    children: node.children ?? [],
    translation: node.translation ?? [0, 0, 0],
    rotation: node.rotation ?? [0, 0, 0, 1],
    scale: node.scale ?? [1, 1, 1],
  }))
  function place(index, parent, parentIndex) {
    const node = nodes[index]
    node.parent = parentIndex
    node.matrix = compose(node.translation, node.rotation, node.scale)
    if (parent) node.matrix = multiply(parent, node.matrix)
    for (const child of node.children) place(child, node.matrix, index)
  }
  for (const root of gltf.scenes[gltf.scene].nodes) place(root)

  gltf.nodes.forEach(({ mesh }, i) => {
    if (mesh === undefined) return
    const { attributes, indices } = gltf.meshes[mesh].primitives[0]
    nodes[i].geometry = {
      positions: read(attributes.POSITION),
      normals: read(attributes.NORMAL),
      uvs: read(attributes.TEXCOORD_0),
      joints: attributes.JOINTS_0 === undefined ? undefined : read(attributes.JOINTS_0),
      weights: attributes.WEIGHTS_0 === undefined ? undefined : read(attributes.WEIGHTS_0),
      indices: read(indices),
    }
  })

  const skin = gltf.skins?.[0]
  return {
    nodes,
    find: (name) => nodes.find((node) => node.name === name),
    skin: skin && { joints: skin.joints, inverses: read(skin.inverseBindMatrices) },
    clips: Object.fromEntries(
      (gltf.animations ?? []).map(({ name, channels, samplers }) => {
        const tracks = channels.map(({ target, sampler }) => ({
          node: target.node,
          path: target.path,
          times: read(samplers[sampler].input),
          values: read(samplers[sampler].output),
        }))
        return [name, { tracks, duration: Math.max(...tracks.map(({ times }) => times.at(-1))) }]
      }),
    ),
  }
}

// Each object of the file: its triangles, not indexed, and its lines, as pairs of points.
export async function loadObj(path) {
  const text = await (await load(path)).text()
  const positions = []
  const normals = []
  const uvs = []
  const objects = []
  for (const line of text.split('\n')) {
    const [type, ...values] = line.trim().split(/\s+/)
    if (type === 'v') positions.push(values.map(Number))
    else if (type === 'vn') normals.push(values.map(Number))
    else if (type === 'vt') uvs.push(values.map(Number))
    else if (type === 'o') objects.push({ name: values[0], positions: [], normals: [], uvs: [], lines: [] })
    else if (type === 'l') {
      const points = values.map((value) => positions[parseInt(value) - 1])
      for (let i = 1; i < points.length; i++) objects.at(-1).lines.push(points[i - 1], points[i])
    } else if (type === 'f') {
      const object = objects.at(-1)
      const corners = values.map((value) => value.split('/').map((index) => index - 1))
      for (let i = 2; i < corners.length; i++) {
        for (const [position, uv, normal] of [corners[0], corners[i - 1], corners[i]]) {
          object.positions.push(...positions[position])
          object.uvs.push(...(uvs[uv] ?? [0, 0]))
          object.normals.push(...normals[normal])
        }
      }
    }
  }
  return objects
}
