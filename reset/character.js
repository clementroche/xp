// The agent: its bones move on the CPU, which leaves its pose at hand for the trails.

import { compose, cross, dot, multiply, normalize, subtract } from './math.js'

const SHARP = Math.cos((16 * Math.PI) / 180) // between two faces, for their edge to be in the trails

function lerpInto(out, values, size, from, to, t) {
  for (let i = 0; i < size; i++) out[i] = values[from * size + i] * (1 - t) + values[to * size + i] * t
}

function addTo(sum, values, isRotation) {
  // Two opposite quaternions are the same rotation
  const sign = isRotation && sum.reduce((total, v, i) => total + v * values[i], 0) < 0 ? -1 : 1
  for (let i = 0; i < sum.length; i++) sum[i] += values[i] * sign
}

export function createCharacter({ nodes, skin, clips }) {
  const parts = ['black', 'green'].map((name) => nodes.find((node) => node.name === name).geometry)
  const counts = parts.map(({ positions }) => positions.length / 3)
  const count = counts[0] + counts[1]
  const join = (key, Values) => {
    const values = new Values(parts[0][key].length + parts[1][key].length)
    values.set(parts[0][key])
    values.set(parts[1][key], parts[0][key].length)
    return values
  }
  const rest = join('positions', Float32Array)
  const joints = join('joints', Uint8Array)
  const weights = join('weights', Float32Array)
  const indices = [...parts[0].indices, ...[...parts[1].indices].map((index) => index + counts[0])]

  // Each sharp edge once. Vertices are split where the normal changes, so they are compared by place.
  const places = new Map()
  const same = Array.from({ length: count }, (_, i) => {
    const key = [0, 1, 2].map((axis) => rest[i * 3 + axis].toFixed(4)).join()
    if (!places.has(key)) places.set(key, i)
    return places.get(key)
  })
  const edges = new Map()
  const getPoint = (i) => [...rest.subarray(i * 3, i * 3 + 3)]
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(getPoint)
    const normal = normalize(cross(subtract(b, a), subtract(c, a)))
    for (let side = 0; side < 3; side++) {
      const a = same[indices[i + side]]
      const b = same[indices[i + ((side + 1) % 3)]]
      if (a === b) continue
      const key = Math.min(a, b) * count + Math.max(a, b)
      const edge = edges.get(key)
      if (edge) edge.isSharp = dot(edge.normal, normal) < SHARP
      else edges.set(key, { points: [a, b], normal, isSharp: true })
    }
  }

  const positions = new Float32Array(count * 3)
  const times = {}
  // Parents come before their children
  const order = []
  const visit = (index) => {
    order.push(index)
    nodes[index].children.forEach(visit)
  }
  nodes.forEach((node, index) => node.parent === undefined && visit(index))
  const local = nodes.map(() => ({}))
  const world = nodes.map(({ matrix }) => matrix)
  const bones = skin.joints.map(() => new Array(16))
  const sample = [0, 0, 0, 0]

  return {
    positions,
    counts,
    indices,
    edges: [...edges.values()].filter(({ isSharp }) => isSharp).map(({ points }) => points),

    play(name) {
      times[name] = 0
    },

    stop(name) {
      delete times[name]
    },

    // Clips that play together are averaged. A fall stays on the ground.
    update(delta) {
      const playing = Object.keys(times)
      for (const pose of local) for (const path in pose) pose[path] = undefined
      for (const name of playing) {
        const { tracks, duration } = clips[name]
        const time = times[name] + delta
        times[name] = name === 'fall' ? Math.min(time, duration) : time % duration
        for (const { node, path, times: keys, values } of tracks) {
          const size = path === 'rotation' ? 4 : 3
          let to = keys.findIndex((key) => key > times[name])
          if (to < 0) to = keys.length - 1
          const from = Math.max(to - 1, 0)
          const t = from === to ? 0 : (times[name] - keys[from]) / (keys[to] - keys[from])
          const value = sample.slice(0, size)
          lerpInto(value, values, size, from, to, Math.min(Math.max(t, 0), 1))
          if (local[node][path]) addTo(local[node][path], value, size === 4)
          else local[node][path] = value
        }
      }
      for (const index of order) {
        const { parent, translation, rotation, scale } = nodes[index]
        const pose = local[index]
        const average = (values) => values.map((v) => v / playing.length)
        const turn = pose.rotation ?? rotation
        const length = Math.hypot(...turn)
        const matrix = compose(
          pose.translation ? average(pose.translation) : translation,
          turn.map((v) => v / length),
          pose.scale ? average(pose.scale) : scale,
        )
        world[index] = parent === undefined ? matrix : multiply(world[parent], matrix)
      }
      skin.joints.forEach((joint, i) => {
        multiply(world[joint], skin.inverses.subarray(i * 16, i * 16 + 16), bones[i])
      })
      for (let i = 0; i < count; i++) {
        let [x, y, z] = [0, 0, 0]
        const [px, py, pz] = [rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]]
        for (let k = i * 4; k < i * 4 + 4; k++) {
          const weight = weights[k]
          if (!weight) continue
          const m = bones[joints[k]]
          x += weight * (m[0] * px + m[4] * py + m[8] * pz + m[12])
          y += weight * (m[1] * px + m[5] * py + m[9] * pz + m[13])
          z += weight * (m[2] * px + m[6] * py + m[10] * pz + m[14])
        }
        positions[i * 3] = x
        positions[i * 3 + 1] = y
        positions[i * 3 + 2] = z
      }
    },
  }
}
