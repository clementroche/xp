// Subdivided icosahedron: triangles of nearly equal size, without poles or seam.
export function icosphere(subdivisions) {
  const t = (1 + Math.sqrt(5)) / 2
  // prettier-ignore
  const vertices = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map(normalize)
  // prettier-ignore
  let indices = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
    1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
    3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
    4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ]

  for (let level = 0; level < subdivisions; level++) {
    const midpoints = new Map()
    const midpoint = (a, b) => {
      const key = Math.min(a, b) * 2 ** 26 + Math.max(a, b)
      let index = midpoints.get(key)
      if (index === undefined) {
        index = vertices.push(normalize(vertices[a].map((v, i) => v + vertices[b][i]))) - 1
        midpoints.set(key, index)
      }
      return index
    }

    const next = []
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]]
      const [ab, bc, ca] = [midpoint(a, b), midpoint(b, c), midpoint(c, a)]
      next.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca)
    }
    indices = next
  }

  // Six neighbours per vertex. The 12 original corners have five, padded with themselves.
  const neighbours = new Uint32Array(vertices.length * 6).map((_, i) => Math.floor(i / 6))
  const counts = new Uint8Array(vertices.length)
  for (let i = 0; i < indices.length; i += 3) {
    // each edge belongs to two triangles, in opposite directions, so every pair is seen once
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j]
      neighbours[a * 6 + counts[a]++] = indices[i + ((j + 1) % 3)]
    }
  }

  return {
    positions: new Float32Array(vertices.flatMap((v) => [...v, 0])),
    neighbours,
    stencils: createStencils(vertices, indices, neighbours, counts),
    indices: new Uint32Array(indices),
    count: vertices.length,
  }
}

// How much each neighbour weighs in the slope (xyz) and in the curvature (w) at a vertex.
// The triangles are not perfectly regular, and their spacing changes abruptly along the edges of
// the original icosahedron. Treating all neighbours alike would draw those edges in the ripples.
function createStencils(vertices, indices, neighbours, counts) {
  const stencils = new Float32Array(neighbours.length * 4)

  // Slope: fit h = ax + by + cx²/2 + dxy + ey²/2 to the neighbours by least squares, keep a and b.
  vertices.forEach((v, index) => {
    const tangent = normalize(Math.abs(v[1]) < 0.9 ? [v[2], 0, -v[0]] : [0, -v[2], v[1]])
    const bitangent = cross(v, tangent)

    // lengths are divided by the spacing of the mesh, to keep the system well conditioned
    const spacing = Math.hypot(...vertices[neighbours[index * 6]].map((n, i) => n - v[i]))
    const rows = []
    for (let k = 0; k < counts[index]; k++) {
      const n = vertices[neighbours[index * 6 + k]]
      const cos = dot(n, v)
      const scale = Math.acos(Math.min(cos, 1)) / Math.sqrt(1 - cos * cos) / spacing
      const x = dot(n, tangent) * scale
      const y = dot(n, bitangent) * scale
      rows.push([x, y, (x * x) / 2, x * y, (y * y) / 2])
    }

    const normal = rows[0].map((_, i) => rows[0].map((_, j) => rows.reduce((sum, r) => sum + r[i] * r[j], 0)))
    const [a, b] = solve(normal, [
      [1, 0, 0, 0, 0],
      [0, 1, 0, 0, 0],
    ])
    rows.forEach((row, k) => {
      const dx = dot(row, a) / spacing
      const dy = dot(row, b) / spacing
      stencils.set(
        tangent.map((t, i) => t * dx + bitangent[i] * dy),
        (index * 6 + k) * 4,
      )
    })
  })

  // Curvature: cotangent Laplacian. A least squares fit would work here too, but neighbours would
  // not pull on each other equally, and the waves would slowly gain energy until they blow up.
  const areas = new Float32Array(vertices.length)
  const slot = (a, b) => {
    let k = a * 6
    while (neighbours[k] !== b) k++
    return k * 4 + 3
  }
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const [a, b, c] = [0, 1, 2].map((k) => indices[i + ((j + k) % 3)])
      const ca = vertices[a].map((v, k) => v - vertices[c][k])
      const cb = vertices[b].map((v, k) => v - vertices[c][k])
      const cotangent = dot(ca, cb) / Math.hypot(...cross(ca, cb))
      const ab = vertices[a].map((v, k) => v - vertices[b][k])
      const area = (cotangent * dot(ab, ab)) / 8
      stencils[slot(a, b)] += cotangent / 2
      stencils[slot(b, a)] += cotangent / 2
      areas[a] += area
      areas[b] += area
    }
  }
  for (let i = 0; i < neighbours.length; i++) stencils[i * 4 + 3] /= areas[Math.floor(i / 6)]

  return stencils
}

// Solves matrix * x = b for several b, by Gauss-Jordan elimination.
function solve(matrix, targets) {
  const size = matrix.length
  const m = matrix.map((row, i) => [...row, ...targets.map((target) => target[i])])
  for (let i = 0; i < size; i++) {
    let pivot = i
    for (let j = i + 1; j < size; j++) if (Math.abs(m[j][i]) > Math.abs(m[pivot][i])) pivot = j
    ;[m[i], m[pivot]] = [m[pivot], m[i]]
    for (let j = 0; j < size; j++) {
      if (j === i) continue
      const factor = m[j][i] / m[i][i]
      for (let k = i; k < m[i].length; k++) m[j][k] -= factor * m[i][k]
    }
  }
  return targets.map((_, t) => m.map((row, i) => row[size + t] / row[i]))
}

function dot(a, b) {
  return a.reduce((sum, v, i) => sum + v * b[i], 0)
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function normalize(v) {
  const length = Math.hypot(...v)
  return v.map((x) => x / length)
}
