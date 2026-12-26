// The room, measured on the original drawing of it, 2000 by 312 pixels.

const PIXELS = 55.7 // for one unit
export const WALL = -1.2 // how deep it is
const FRONT = 2
const OUTSIDE = -2.6

// Where each picture is in images/props.webp
const PROPS = {
  leaves: [468, 782, 257, 505],
  pot: [645, 254, 336, 450],
  fan: [0, 1652, 526, 287],
  lamp: [412, 1287, 218, 282],
  shelves: [0, 254, 645, 528],
  boards: [981, 516, 639, 260],
  cabinet: [0, 782, 468, 452],
  brush: [1252, 1220, 462, 263],
  dottedCushion: [0, 1939, 380, 86],
  pinkCushion: [598, 1701, 377, 84],
  hills: [725, 1199, 527, 243],
  river: [630, 1442, 446, 259],
  books: [598, 1785, 310, 151],
  counter: [1750, 0, 284, 294],
  coffeePot: [1554, 1483, 210, 200],
  teapot: [1764, 1479, 268, 124],
  lantern: [1714, 1106, 278, 373],
  dresser: [1707, 294, 309, 401],
  frames: [1625, 695, 386, 411],
  portrait: [1334, 1483, 220, 453],
  leftGrid: [0, 1234, 412, 418],
  rightGrid: [960, 776, 400, 423],
  strip: [526, 1569, 72, 453],
  stool: [725, 704, 235, 495],
  floorA: [1024, 0, 726, 258],
  floorB: [981, 258, 726, 258],
  table: [0, 0, 1024, 254],
}
const SHEET = 2048

export const toX = (pixels) => pixels / PIXELS
export const toY = (pixels) => (156 - pixels) / PIXELS

// Deeper things are made bigger, so they look like the drawing when the camera is in front of them
const getGrowth = (z) => (12 - z) / 12

// From its left, bottom and width on the drawing
function prop(name, left, bottom, width, z = 0) {
  const [x, y, w, h] = PROPS[name]
  const growth = getGrowth(z)
  const height = (width * h) / w
  return {
    texture: 'props',
    uv: [x / SHEET, y / SHEET, (x + w) / SHEET, (y + h) / SHEET],
    x: toX(left + width / 2),
    y: toY(bottom - height / 2) * growth,
    z,
    width: toX(width) * growth,
    height: toX(height) * growth,
  }
}

// What is seen through a window moves behind it
const behind = (outside, grid) => ({ ...outside, window: grid })

const leftGrid = prop('leftGrid', 447, 131, 134, WALL)
const rightGrid = prop('rightGrid', 1177, 126, 126, WALL)

function createFloor() {
  const tiles = []
  const width = 392 * getGrowth(WALL)
  for (let i = -3; i < 8; i++) {
    tiles.push({ ...prop(i % 2 ? 'floorA' : 'floorB', 0, 346, 393, WALL), x: toX((i + 0.5) * width) })
  }
  return tiles
}

// From back to front
export const BACK = [
  behind(prop('hills', 404, 134, 220, OUTSIDE), leftGrid),
  behind(prop('river', 1142, 129, 196, OUTSIDE), rightGrid),
  ...createFloor(),
  leftGrid,
  rightGrid,
  prop('shelves', 137, 209, 255, WALL),
  prop('strip', 408, 144, 24, WALL),
  prop('frames', 642, 138, 184, WALL),
  prop('portrait', 1594, 94, 99, WALL),
  prop('boards', 1750, 112, 232, WALL),
  prop('lamp', 43, 68, 61, WALL),
  prop('lantern', 987, 96, 70, WALL),
]

export const MIDDLE = [
  prop('dresser', 2, 210, 98, -0.6),
  prop('pinkCushion', 757, 262, 145, -0.4),
  prop('stool', 861, 209, 71, -0.4),
  prop('fan', 1411, 208, 223, -0.4),
  prop('dottedCushion', 1600, 259, 154, -0.4),
  prop('books', 1360, 256, 118),
  prop('counter', 1849, 341, 160),
  prop('cabinet', 423, 374, 277),
  prop('table', 886, 316, 492),
  prop('pot', 1092, 194, 112, -0.2),
  prop('teapot', 908, 226, 128),
  prop('coffeePot', 1279, 220, 70),
  prop('brush', 1160, 215, 81),
]

export const FRONT_PROPS = [prop('leaves', 1538, 377, 122, FRONT)]

// What moves when Romo passes, from its middle and bottom on the drawing
const moving = (left, bottom, size, z) => ({
  x: toX(left),
  y: toY(bottom - size / 2) * getGrowth(z),
  z,
  size: toX(size) * getGrowth(z),
})

export const CAT = moving(482, 168, 100, WALL)
export const MOBILE = moving(1796, 213, 142, WALL)
export const PLANT = moving(150, 330, 290, FRONT)
export const PETALS = [toX(895), toX(1520)]

export const BOWL = { x: toX(1086), y: toY(195), z: 0, scale: toX(86) / 68.6 }

export const GROUND = toY(284)
export const LENGTH = toX(2000)

// What Momo can jump on, going up through it
export const PLATFORMS = [
  [423, 700, 238],
  [861, 930, 117],
  [886, 1378, 214],
  [1378, 1478, 203],
  [1849, 2010, 194],
].map(([left, right, top]) => ({ left: toX(left), right: toX(right), y: toY(top) }))
