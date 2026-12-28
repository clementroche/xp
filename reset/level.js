// The parts that the world is made of: treadmills and posts from files, and simpler shapes made here.

import { transform } from './math.js'
import { load, loadGlb, loadObj } from './models.js'

export const NETWORKS = ['Instagram', 'YouTube', 'Twitter', 'WhatsApp', 'Facebook', 'Snapchat']

// Keep in sync with scene.wgsl
export const MATERIAL = { metal: 0, green: 1, post: 2, body: 3, white: 4, like: 5 }
export const LINE = { grid: 0, edge: 1, white: 2, like: 3, agent: 4 }

export const SLAT = 0.5 // between two slats of a belt

export const FLOATS_PER_VERTEX = 9 // position, normal, uv, material

const MATERIALS = { bordure_black: 'metal', soustapis_green: 'green', machine_green: 'green' }

function createMesh(nodes) {
  const vertices = []
  const indices = []
  for (const { name, matrix, geometry } of nodes) {
    const { positions, normals, uvs } = geometry
    const first = vertices.length / FLOATS_PER_VERTEX
    for (let i = 0; i < positions.length / 3; i++) {
      vertices.push(
        ...transform(matrix, positions.subarray(i * 3, i * 3 + 3)),
        ...transform(matrix, normals.subarray(i * 3, i * 3 + 3), 0),
        uvs[i * 2],
        uvs[i * 2 + 1],
        MATERIAL[MATERIALS[name]],
      )
    }
    for (const index of geometry.indices) indices.push(first + index)
  }
  return { vertices, indices }
}

function createPostMesh({ positions, normals, uvs }) {
  const vertices = []
  const count = positions.length / 3
  for (let i = 0; i < count; i++) {
    vertices.push(...positions.slice(i * 3, i * 3 + 3), ...normals.slice(i * 3, i * 3 + 3))
    vertices.push(uvs[i * 2], uvs[i * 2 + 1], MATERIAL.post)
  }
  return { vertices, indices: Array.from({ length: count }, (_, i) => i) }
}

// Two points per line, with its colour
function createLines(objects, getColor) {
  return objects.flatMap(({ name, lines }) => lines.flatMap((point) => [...point, getColor(name)]))
}

const toLines = (pairs, color) => pairs.flatMap(([a, b]) => [...a, color, ...b, color])

// A shape in front, and the same behind
function createPrism(outline, [near, far], material) {
  const vertices = []
  const indices = []
  const addFace = (points, normal) => {
    const first = vertices.length / FLOATS_PER_VERTEX
    for (const point of points) vertices.push(...point, ...normal, 0, 0, material)
    for (let i = 2; i < points.length; i++) indices.push(first, first + i - 1, first + i)
  }
  addFace(
    outline.map(([x, y]) => [x, y, near]),
    [0, 0, 1],
  )
  addFace(
    outline.map(([x, y]) => [x, y, far]),
    [0, 0, -1],
  )
  outline.forEach(([x, y], i) => {
    const [nextX, nextY] = outline[(i + 1) % outline.length]
    const length = Math.hypot(nextX - x, nextY - y)
    const normal = [(nextY - y) / length, (x - nextX) / length, 0]
    addFace(
      [
        [x, y, near],
        [nextX, nextY, near],
        [nextX, nextY, far],
        [x, y, far],
      ],
      normal,
    )
  })
  return { vertices, indices }
}

function getPrismEdges(outline, [near, far], hasSides = true) {
  return outline.flatMap(([x, y], i) => {
    const [nextX, nextY] = outline[(i + 1) % outline.length]
    const edges = [near, far].map((z) => [
      [x, y, z],
      [nextX, nextY, z],
    ])
    if (hasSides) edges.push([[x, y, near], [x, y, far]]) // prettier-ignore
    return edges
  })
}

// Counterclockwise, seen from the front
const getRectangle = (left, bottom, right, top) => [
  [left, bottom],
  [right, bottom],
  [right, top],
  [left, top],
]

// Its slats are evenly spaced, so that nobody sees where the movement starts again.
// It is longer than what is seen: the shader cuts it inside the machines.
function createBelt() {
  const [left, right] = [-8, 8]
  const [front, back] = [0.37, -0.37]
  const slats = Array.from({ length: (right - left) / SLAT + 1 }, (_, i) => [
    [left + i * SLAT, 1, front],
    [left + i * SLAT, 1, back],
  ])
  const sides = [front, back].map((z) => [
    [left, 1, z],
    [right, 1, z],
  ])
  return {
    mesh: createPrism(getRectangle(left, 0.95, right, 1), [front, back], MATERIAL.metal),
    lines: toLines([...slats, ...sides], LINE.grid),
  }
}

function createPlatform() {
  const outline = getRectangle(-6.5, -0.55, 6.5, 0)
  const depth = [0.5, -0.5]
  const columns = Array.from({ length: 12 }, (_, i) => [
    [i - 5.5, 0, 0.5],
    [i - 5.5, 0, -0.5],
  ])
  return {
    mesh: createPrism(outline, depth, MATERIAL.metal),
    lines: [...toLines(getPrismEdges(outline, depth), LINE.grid), ...toLines(columns, LINE.grid)],
  }
}

// A window that nobody asked for, with a cross that is too small
function createPopup() {
  const outline = getRectangle(-0.44, 0, 0.44, 0.72)
  const depth = [0.1, -0.1]
  const z = depth[0] + 0.005
  const draw = (points) => points.map((point) => point.map(([x, y]) => [x, y, z]))
  const box = (...sides) => getRectangle(...sides).map((point, i, all) => [point, all[(i + 1) % 4]])
  const edges = [
    ...getPrismEdges(outline, depth),
    ...draw([
      [
        [-0.44, 0.57],
        [0.44, 0.57],
      ],
    ]),
  ]
  const content = draw([
    [
      [0.33, 0.61],
      [0.39, 0.67],
    ],
    [
      [0.33, 0.67],
      [0.39, 0.61],
    ],
    [
      [-0.32, 0.45],
      [0.32, 0.45],
    ],
    [
      [-0.32, 0.36],
      [0.12, 0.36],
    ],
    ...box(-0.32, 0.1, 0.32, 0.25),
  ])
  return {
    mesh: createPrism(outline, depth, MATERIAL.green),
    lines: toLines([...edges, ...content], LINE.white),
  }
}

function createLike() {
  const outline = Array.from({ length: 28 }, (_, i) => {
    const t = (-i / 28) * Math.PI * 2
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)
    return [(16 * Math.sin(t) ** 3) / 70, y / 70]
  })
  // From its dip, which sees all of the shape
  const depth = [0.06, -0.06]
  return {
    mesh: createPrism(outline, depth, MATERIAL.like),
    lines: toLines(getPrismEdges(outline, depth, false), LINE.like),
  }
}

function getBounds(positions) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  positions.forEach((v, i) => {
    min[i % 3] = Math.min(min[i % 3], v)
    max[i % 3] = Math.max(max[i % 3], v)
  })
  return { min, max }
}

async function loadPost(name) {
  const [objects, image] = await Promise.all([
    loadObj(`posts/${name}.obj`),
    load(`posts/${name}.png`)
      .then((response) => response.blob())
      .then((blob) => createImageBitmap(blob, { colorSpaceConversion: 'none' })),
  ])
  const find = (part) => objects.find((object) => object.name.startsWith(part))
  return {
    image,
    mesh: createPostMesh(find('model_solid')),
    lines: createLines([find('model_wireframe')], () => LINE.white),
    box: getBounds(find('model_hitbox').positions),
  }
}

export async function loadLevel() {
  const [treadmill, treadmillLines, character, ...posts] = await Promise.all([
    loadGlb('models/treadmill.glb'),
    loadObj('models/treadmill-lines.obj'),
    loadGlb('models/character.glb'),
    ...NETWORKS.map((name) => loadPost(name.toLowerCase())),
  ])
  const getColor = (name) => (name.includes('green') ? LINE.grid : LINE.edge)
  const drawn = treadmill.nodes.filter(({ name, geometry }) => geometry && MATERIALS[name])
  return {
    character,
    posts,
    treadmill: {
      mesh: createMesh(drawn),
      lines: createLines(
        treadmillLines.filter(({ name }) => !name.startsWith('tapis')),
        getColor,
      ),
    },
    belt: createBelt(),
    platform: createPlatform(),
    popup: createPopup(),
    like: createLike(),
  }
}
