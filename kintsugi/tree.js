// A tree of boxes around triangles, to find what a ray hits without trying them all.
// A node is [min x, y, z, first, max x, y, z, count]. Without a count, `first` is the first of its two children.

const BINS = 12
const LEAF = 4

// `groups` are the triangles of one part. Fills `nodes` and `triangles`, shared by all the parts, and
// returns where its tree starts.
export function growTree(vertices, groups, nodes, triangles) {
  const all = []
  for (const { layer, indices } of groups) {
    for (let i = 0; i < indices.length; i += 3) all.push([indices[i], indices[i + 1], indices[i + 2], layer])
  }
  const count = all.length
  const low = new Float32Array(count * 3)
  const high = new Float32Array(count * 3)
  const middle = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = [0, 1, 2].map((j) => vertices[all[i][j] * 8 + k])
      low[i * 3 + k] = Math.min(a, b, c)
      high[i * 3 + k] = Math.max(a, b, c)
      middle[i * 3 + k] = (low[i * 3 + k] + high[i * 3 + k]) / 2
    }
  }
  const order = Uint32Array.from({ length: count }, (_, i) => i)
  const base = triangles.length
  const root = nodes.length
  nodes.push(undefined)

  const grow = (box, i) => {
    for (let k = 0; k < 3; k++) {
      box[k] = Math.min(box[k], low[i * 3 + k])
      box[k + 3] = Math.max(box[k + 3], high[i * 3 + k])
    }
  }
  const empty = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  const area = ([a, b, c, d, e, f]) => (d < a ? 0 : (d - a) * (e - b) + (e - b) * (f - c) + (f - c) * (d - a))
  const join = (a, b) => {
    for (let k = 0; k < 3; k++) {
      a[k] = Math.min(a[k], b[k])
      a[k + 3] = Math.max(a[k + 3], b[k + 3])
    }
  }

  function split(node, from, to) {
    const box = empty()
    const spread = empty()
    for (let i = from; i < to; i++) {
      grow(box, order[i])
      for (let k = 0; k < 3; k++) {
        const value = middle[order[i] * 3 + k]
        spread[k] = Math.min(spread[k], value)
        spread[k + 3] = Math.max(spread[k + 3], value)
      }
    }
    let best = { cost: Infinity }
    if (to - from > LEAF) {
      for (let k = 0; k < 3; k++) {
        const size = spread[k + 3] - spread[k]
        if (size < 1e-6) continue
        const boxes = Array.from({ length: BINS }, empty)
        const counts = new Uint32Array(BINS)
        const getBin = (i) => Math.min(BINS - 1, Math.floor(((middle[i * 3 + k] - spread[k]) / size) * BINS))
        for (let i = from; i < to; i++) {
          const bin = getBin(order[i])
          counts[bin]++
          grow(boxes[bin], order[i])
        }
        // The cost of what is on the right of each cut, then on its left
        const costs = new Float32Array(BINS)
        for (let cut = BINS - 1, side = empty(), sum = 0; cut > 0; cut--) {
          join(side, boxes[cut])
          sum += counts[cut]
          costs[cut] = sum ? area(side) * sum : Infinity
        }
        for (let cut = 1, side = empty(), sum = 0; cut < BINS; cut++) {
          join(side, boxes[cut - 1])
          sum += counts[cut - 1]
          const cost = sum ? costs[cut] + area(side) * sum : Infinity
          if (cost < best.cost) best = { cost, isLeft: (i) => getBin(i) < cut }
        }
      }
    }
    if (best.cost === Infinity) {
      nodes[node] = [...box.slice(0, 3), base + from, ...box.slice(3), to - from]
      return
    }
    let edge = from
    for (let i = from; i < to; i++) {
      if (!best.isLeft(order[i])) continue
      ;[order[i], order[edge]] = [order[edge], order[i]]
      edge++
    }
    const children = nodes.length
    nodes.push(undefined, undefined)
    nodes[node] = [...box.slice(0, 3), children, ...box.slice(3), 0]
    split(children, from, edge)
    split(children + 1, edge, to)
  }
  split(root, 0, count)
  for (const i of order) triangles.push(all[i])
  return root
}

// The closest triangle on a ray: { t, layer, u, v, position }
export function castRay({ vertices, nodes, triangles }, root, origin, direction) {
  let best
  const stack = [root]
  const inverse = direction.map((v) => 1 / v)
  while (stack.length) {
    const node = nodes[stack.pop()]
    let [near, far] = [0, best?.t ?? Infinity]
    for (let k = 0; k < 3; k++) {
      const a = (node[k] - origin[k]) * inverse[k]
      const b = (node[k + 4] - origin[k]) * inverse[k]
      near = Math.max(near, Math.min(a, b))
      far = Math.min(far, Math.max(a, b))
    }
    if (near > far) continue
    if (!node[7]) {
      stack.push(node[3], node[3] + 1)
      continue
    }
    for (let i = node[3]; i < node[3] + node[7]; i++) {
      const [ia, ib, ic, layer] = triangles[i]
      const get = (index) => [vertices[index * 8], vertices[index * 8 + 1], vertices[index * 8 + 2]]
      const a = get(ia)
      const [e, f] = [get(ib), get(ic)].map((p) => p.map((v, k) => v - a[k]))
      const p = cross(direction, f)
      const det = dot(e, p)
      if (Math.abs(det) < 1e-12) continue
      const s = origin.map((v, k) => v - a[k])
      const u = dot(s, p) / det
      const q = cross(s, e)
      const v = dot(direction, q) / det
      const t = dot(f, q) / det
      if (u < 0 || v < 0 || u + v > 1 || t < 1e-4 || (best && t >= best.t)) continue
      const blend = (k) => vertices[ia * 8 + k] * (1 - u - v) + vertices[ib * 8 + k] * u + vertices[ic * 8 + k] * v
      best = { t, layer, u: blend(3), v: blend(7) }
    }
  }
  if (best) best.position = origin.map((v, k) => v + direction[k] * best.t)
  return best
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
