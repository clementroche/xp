// The outline of a round mesh is where its surface turns away from the eye. Crossing the triangles
// where that happens, one after the other, gives closed lines, clockwise around what faces the eye.

export function createContour({ positions, normals, triangles }) {
  const vertices = Float32Array.from(positions.flat())
  const directions = Float32Array.from(normals.flat())
  const edges = [] // pairs of vertices
  const known = new Map()
  const edgeOf = (a, b) => {
    const key = a < b ? a * positions.length + b : b * positions.length + a
    if (!known.has(key)) {
      known.set(key, edges.length / 2)
      edges.push(a, b)
    }
    return known.get(key)
  }
  const corners = Uint32Array.from(triangles.flat())
  const sides = Uint32Array.from(
    triangles.flatMap(([a, b, c]) => [edgeOf(a, b), edgeOf(b, c), edgeOf(c, a)]),
  )
  const facing = new Float32Array(positions.length)
  const next = new Int32Array(edges.length / 2)

  return (eye) => {
    for (let i = 0; i < facing.length; i++) {
      const v = i * 3
      facing[i] =
        directions[v] * (eye[0] - vertices[v]) +
        directions[v + 1] * (eye[1] - vertices[v + 1]) +
        directions[v + 2] * (eye[2] - vertices[v + 2])
    }

    next.fill(-1)
    const crossed = []
    for (let t = 0; t < corners.length; t += 3) {
      const a = facing[corners[t]] >= 0
      const b = facing[corners[t + 1]] >= 0
      const c = facing[corners[t + 2]] >= 0
      if (a === b && b === c) continue
      const leaves = a && !b ? 0 : b && !c ? 1 : 2
      const enters = !a && b ? 0 : !b && c ? 1 : 2
      next[sides[t + enters]] = sides[t + leaves]
      crossed.push(sides[t + enters])
    }

    const lines = []
    for (const start of crossed) {
      if (next[start] < 0) continue
      const points = []
      const outwards = []
      let edge = start
      while (edge >= 0 && next[edge] >= 0) {
        const a = edges[edge * 2]
        const b = edges[edge * 2 + 1]
        const amount = facing[a] / (facing[a] - facing[b])
        for (let i = 0; i < 3; i++) {
          points.push(vertices[a * 3 + i] + (vertices[b * 3 + i] - vertices[a * 3 + i]) * amount)
          outwards.push(
            directions[a * 3 + i] + (directions[b * 3 + i] - directions[a * 3 + i]) * amount,
          )
        }
        const following = next[edge]
        next[edge] = -1
        edge = following
      }
      lines.push({ points, normals: outwards, closed: true })
    }
    return lines
  }
}
