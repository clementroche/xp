// The intro and the factory of level 1: what is drawn, and where the agent can walk.

import { transform } from './math.js'
import { load, loadGlb, loadObj } from './models.js'

export const POSTS = ['instagram', 'youtube', 'twitter', 'whatsapp', 'facebook', 'snapchat']

// Keep in sync with scene.wgsl
export const MATERIAL = { metal: 0, green: 1, post: 2, sign: 3, terminal: 4, body: 5, white: 6, paper: 7, phone: 8 }
const LINE = { green: 0, black: 1, white: 2 }

export const FLOATS_PER_VERTEX = 9 // position, normal, uv, material

const MATERIALS = {
  model_border: 'green',
  model_platform: 'metal',
  model_sign: 'metal',
  model_sign_screen: 'sign',
  model_terminal_black: 'metal',
  model_terminal_green: 'green',
  model_terminal_screen: 'terminal',
  tapis: 'metal',
  bordure_black: 'metal',
  soustapis_green: 'green',
  machine_green: 'green',
  // Intro
  model_floor: 'paper',
  model_interact: 'paper',
  model_spawn: 'paper',
  model_pipes_vert: 'green',
  model_smartphone: 'paper',
  model_smartphone_cam: 'paper',
  model_smartphone_screen: 'phone',
}

// Copies are numbered, like model_border_2
const getMaterial = (name) => MATERIALS[name] ?? MATERIALS[name.replace(/_\d+$/, '')]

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
        MATERIAL[getMaterial(name)],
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
function createLines(objects, color) {
  return objects.flatMap(({ name, lines }) => {
    const code = LINE[color ?? (name.includes('green') ? 'green' : 'black')]
    return lines.flatMap((point) => [...point, code])
  })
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

// Finds what is under a point: the name and the height of each zone, from the top.
function createGround(zones) {
  const triangles = zones.flatMap(({ name, matrix, geometry }) => {
    const { positions, indices } = geometry
    const corners = [...indices].map((i) => transform(matrix, positions.subarray(i * 3, i * 3 + 3)))
    return Array.from({ length: corners.length / 3 }, (_, i) => ({
      name,
      corners: corners.slice(i * 3, i * 3 + 3),
    }))
  })
  return (x, z) => {
    const hits = []
    for (const { name, corners } of triangles) {
      const [a, b, c] = corners
      const area = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
      if (Math.abs(area) < 1e-9) continue // vertical
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / area
      const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / area
      if (u < 0 || v < 0 || u + v > 1) continue
      hits.push({ name, y: u * a[1] + v * b[1] + (1 - u - v) * c[1] })
    }
    return hits.sort((a, b) => b.y - a.y)
  }
}

const isDrawn = ({ name, geometry }) => geometry && getMaterial(name)
const getZones = ({ nodes }) => nodes.filter(({ name, geometry }) => geometry && name.startsWith('zone_'))

async function loadIntro() {
  const [intro, lines] = await Promise.all([loadGlb('models/intro.glb'), loadObj('models/intro-lines.obj')])
  const isPhone = ({ name }) => name.startsWith('model_smartphone')
  const isStill = (object) => !isPhone(object)
  const drawn = intro.nodes.filter(isDrawn)
  return {
    still: { mesh: createMesh(drawn.filter(isStill)), lines: createLines(lines.filter(isStill), 'black') },
    phone: { mesh: createMesh(drawn.filter(isPhone)), lines: createLines(lines.filter(isPhone), 'black') },
    spawn: intro.find('zone_spawn').matrix.slice(12, 15),
    getGround: createGround(getZones(intro)),
  }
}

export async function loadLevel() {
  const [intro, level, levelLines, treadmill, treadmillLines, character, ...posts] = await Promise.all([
    loadIntro(),
    loadGlb('models/level.glb'),
    loadObj('models/level-lines.obj'),
    loadGlb('models/treadmill.glb'),
    loadObj('models/treadmill-lines.obj'),
    loadGlb('models/character.glb'),
    ...POSTS.map(async (name) => {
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
        lines: createLines([find('model_wireframe')], 'white'),
        box: getBounds(find('model_hitbox').positions),
      }
    }),
  ])

  const isBelt = ({ name }) => name.startsWith('tapis')
  const getPlace = (name) => level.find(name).matrix.slice(12, 15)

  return {
    intro,
    character,
    posts,
    level: { mesh: createMesh(level.nodes.filter(isDrawn)), lines: createLines(levelLines) },
    treadmill: {
      mesh: createMesh(treadmill.nodes.filter((node) => isDrawn(node) && !isBelt(node))),
      lines: createLines(treadmillLines.filter((object) => !isBelt(object))),
    },
    belt: {
      mesh: createMesh(treadmill.nodes.filter(isBelt)),
      lines: createLines(treadmillLines.filter(isBelt)),
    },
    treadmills: level.nodes
      .filter(({ extras }) => extras?.instance === 'treadmill')
      .map(({ matrix, extras }) => ({ x: matrix[12], z: matrix[14], zone: extras.zone })),
    checkpoints: ['zone_chekpoint_A', 'zone_chekpoint_B'].map((name) => ({ name, place: getPlace(name) })),
    spawn: getPlace('zone_spawn'),
    getGround: createGround(getZones(level)),
  }
}
