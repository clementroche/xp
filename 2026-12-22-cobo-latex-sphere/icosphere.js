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
    indices: new Uint32Array(indices),
    count: vertices.length,
  }
}

function normalize(v) {
  const length = Math.hypot(...v)
  return v.map((x) => x / length)
}
