import { add, cross, dot, normalize, scale, subtract } from './vector.js'

const GOLDEN = (1 + Math.sqrt(5)) / 2
const EPSILON = 1e-4
const signs = [-1, 1]

// Every solid has a radius of 1, apart from the box, whose side is 1. As they are all regular, they
// are as hard to turn around any axis: their inertia is a single number, here for a mass of 1.
const DEFINITIONS = {
  box: {
    points: signs.flatMap((x) => signs.flatMap((y) => signs.map((z) => [x / 2, y / 2, z / 2]))),
    volume: 1,
    inertia: 1 / 6,
  },
  tetrahedron: {
    points: [
      [1, 1, 1],
      [-1, -1, 1],
      [-1, 1, -1],
      [1, -1, -1],
    ].map(normalize),
    volume: 8 / (9 * Math.sqrt(3)),
    inertia: 2 / 15,
  },
  octahedron: {
    points: [0, 1, 2].flatMap((axis) =>
      signs.map((sign) => [0, 1, 2].map((i) => (i === axis ? sign : 0))),
    ),
    volume: 4 / 3,
    inertia: 1 / 5,
  },
  icosahedron: {
    points: signs
      .flatMap((a) =>
        signs.flatMap((b) => [
          [0, a, b * GOLDEN],
          [a, b * GOLDEN, 0],
          [b * GOLDEN, 0, a],
        ]),
      )
      .map(normalize),
    volume: 2.536,
    inertia: 0.2895,
  },
}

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

// Triangles, each corner with how far it is from the three sides: a pixel is on an edge when one of
// these gets to 0. The diagonal of a square is no edge, so nothing gets to 0 there.
function triangulate(faces) {
  return faces.flatMap(({ corners }) =>
    corners.slice(2).flatMap((_, i) => {
      const isFirst = i === 0
      const isLast = i === corners.length - 3
      return [
        [...corners[0], 1, Number(!isLast), Number(!isFirst)],
        [...corners[i + 1], 0, 1, Number(!isFirst)],
        [...corners[i + 2], 0, Number(!isLast), 1],
      ]
    }),
  )
}

export function createSolid(name, size = 1) {
  const { volume, inertia, ...definition } = DEFINITIONS[name]
  const points = definition.points.map((point) => scale(point, size))
  const faces = findFaces(points)
  const sides = faces.flatMap(({ corners }) =>
    corners.map((corner, i) => normalize(subtract(corners[(i + 1) % corners.length], corner))),
  )
  return {
    points,
    normals: unique(faces.map(({ normal }) => normal)),
    edges: unique(sides),
    triangles: triangulate(faces),
    radius: Math.max(...points.map((point) => Math.hypot(...point))),
    mass: volume * size ** 3,
    inertia: volume * size ** 3 * inertia * size ** 2,
  }
}
