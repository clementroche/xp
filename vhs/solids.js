import { add, cross, dot, normalize, scale, subtract } from './vector.js'

const GOLDEN = (1 + Math.sqrt(5)) / 2
const EPSILON = 1e-4
const signs = [-1, 1]

// The corners around the middle of a regular polygon
const polygon = (sides, radius, y) =>
  Array.from({ length: sides }, (_, i) => {
    const angle = (i / sides) * 2 * Math.PI
    return [Math.cos(angle) * radius, y, Math.sin(angle) * radius]
  })
// A coordinate at 0, the others at ±a and ±b, in the three directions
const rectangles = (a, b) =>
  signs.flatMap((s) =>
    signs.flatMap((t) => [
      [0, s * a, t * b],
      [s * a, t * b, 0],
      [t * b, 0, s * a],
    ]),
  )
const cube = signs.flatMap((x) => signs.flatMap((y) => signs.map((z) => [x, y, z])))

// Convex, with their centre of mass at 0. The heights of the prisms and of the pyramid make them as
// hard to turn around any axis as the regular ones: the inertia of a solid is a single number.
const POINTS = {
  box: cube,
  tetrahedron: cube.filter(([x, y, z]) => x * y * z > 0),
  octahedron: [0, 1, 2].flatMap((axis) =>
    signs.map((sign) => [0, 1, 2].map((i) => (i === axis ? sign : 0))),
  ),
  icosahedron: rectangles(1, GOLDEN),
  dodecahedron: [...cube, ...rectangles(1 / GOLDEN, GOLDEN)],
  cuboctahedron: rectangles(1, 1),
  hexagonalPrism: signs.flatMap((sign) => polygon(6, 1, sign * Math.sqrt(5 / 8))),
  triangularPrism: signs.flatMap((sign) => polygon(3, 1, sign * Math.sqrt(3 / 8))),
  pyramid: [...polygon(4, 1, -Math.sqrt(1 / 6)), [0, Math.sqrt(3 / 2), 0]],
}
// From the centre to the furthest corner. It's 1 for the others.
const RADII = { box: Math.sqrt(3) / 2 }

// The faces of a convex solid, from its points only: each plane that has all the others behind it
function findFaces(points) {
  const faces = []
  for (let a = 0; a < points.length; a++) {
    for (let b = a + 1; b < points.length; b++) {
      for (let c = b + 1; c < points.length; c++) {
        let normal = cross(subtract(points[b], points[a]), subtract(points[c], points[a]))
        if (Math.hypot(...normal) < EPSILON) continue
        normal = normalize(normal)
        if (dot(normal, points[a]) < 0) normal = scale(normal, -1)
        const distance = dot(normal, points[a])
        if (points.some((point) => dot(normal, point) > distance + EPSILON)) continue
        if (faces.some((face) => dot(face.normal, normal) > 1 - EPSILON)) continue
        const corners = points.filter((point) => dot(normal, point) > distance - EPSILON)
        const center = scale(
          corners.reduce((sum, point) => add(sum, point)),
          1 / corners.length,
        )
        const right = normalize(subtract(corners[0], center))
        const up = cross(normal, right)
        const angle = (point) => {
          const offset = subtract(point, center)
          return Math.atan2(dot(offset, up), dot(offset, right))
        }
        faces.push({ normal, corners: corners.sort((p, q) => angle(p) - angle(q)) })
      }
    }
  }
  return faces
}

// Opposite directions count as one
function unique(directions) {
  return directions.filter(
    (a, i) => !directions.slice(0, i).some((b) => Math.abs(dot(a, b)) > 1 - EPSILON),
  )
}

// Each corner with the normal of its face
function triangulate(faces) {
  return faces.flatMap(({ normal, corners }) =>
    corners
      .slice(2)
      .flatMap((corner, i) => [corners[0], corners[i + 1], corner].map((p) => [...p, ...normal])),
  )
}

// Adds up the tetrahedra that go from the centre to each triangle, with a density of 1
function weigh(triangles) {
  let mass = 0
  let inertia = 0
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = triangles.slice(i, i + 3).map((corner) => corner.slice(0, 3))
    const volume = Math.abs(dot(a, cross(b, c))) / 6
    const sum = add(add(a, b), c)
    mass += volume
    inertia += (volume / 30) * (dot(a, a) + dot(b, b) + dot(c, c) + dot(sum, sum))
  }
  return { mass, inertia }
}

export function createSolid(name, size = 1) {
  const radius = (RADII[name] ?? 1) * size
  const longest = Math.max(...POINTS[name].map((point) => Math.hypot(...point)))
  const points = POINTS[name].map((point) => scale(point, radius / longest))
  const faces = findFaces(points)
  const sides = faces.flatMap(({ corners }) =>
    corners.map((corner, i) => normalize(subtract(corners[(i + 1) % corners.length], corner))),
  )
  const triangles = triangulate(faces)
  return {
    points,
    normals: unique(faces.map(({ normal }) => normal)),
    edges: unique(sides),
    triangles,
    planes: faces.map(({ normal, corners }) => [...normal, dot(normal, corners[0])]),
    radius,
    ...weigh(triangles),
  }
}
