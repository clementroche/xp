// The bowl is in 4 pieces. The seams between them are many small shapes, that turn gold one by one.

const GOLD = [1, 0.808, 0.286]
export const RED = [1, 0.341, 0.212]
const SIZE = [68.6, 31.1]

// Where each piece is when the bowl is broken, from its place, and its angle in degrees
const BROKEN = [
  [-5.697, -9.13, 29.7],
  [8.308, 3.16, -18.05],
  [-7.943, 10.734, -21.57],
  [5.338, 10.434, 12.69],
]

// How much further they are on the table
const FALLEN = [6, 9, -11, -9]

export async function loadBowl() {
  const pieces = await (await fetch(new URL('./bowl.json', import.meta.url))).json()
  // How far each piece is from its place, 0 is repaired and 1 is broken
  const spread = [1, 1, 1, 1]
  // How many shapes of each seam are gold
  const gold = [0, 0, 0, 0]

  // Turns a shape of the piece, given as [x, y, x, y...], into points of the bowl
  function place(index, shape) {
    const { position } = pieces[index]
    const [x, y, degrees] = BROKEN[index]
    const amount = spread[index]
    const angle = ((degrees * Math.PI) / 180) * amount
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const points = []
    for (let i = 0; i < shape.length; i += 2) {
      const [px, py] = [shape[i], shape[i + 1]]
      points.push([
        position[0] + x * amount + px * cos - py * sin,
        position[1] + y * amount + px * sin + py * cos,
        (position[0] + px) / SIZE[0] + 0.5,
        0.5 - (position[1] + py) / SIZE[1],
      ])
    }
    return points
  }

  return {
    spread,
    gold,

    // The middle of each shape of a seam, in order
    getSeam: (index) => pieces[index].seam.map(({ position }) => place(index, position)[0]),

    // `guide` is the piece whose seam shows in red where it has no gold yet.
    // `isOnTable` lets the broken pieces fall, next to each other.
    add(view, { x, y, z, scale, guide, isOnTable }) {
      const move = (points) => points.map(([px, py, u, v]) => [x + px * scale, y + py * scale, u, v])
      if (isOnTable && spread[0]) {
        pieces.forEach(({ shape }, i) => {
          const points = place(i, shape)
          const bottom = Math.min(...points.map(([, py]) => py))
          const fallen = points.map(([px, py, u, v]) => [px + FALLEN[i], py - bottom - SIZE[1] / 2, u, v])
          view.addShape('bowl', move(fallen), { z })
        })
        return
      }
      pieces.forEach(({ shape }, i) => view.addShape('bowl', move(place(i, shape)), { z }))
      pieces.forEach(({ seam }, i) => {
        seam.forEach((piece, j) => {
          const color = j < gold[i] ? GOLD : i === guide ? RED : undefined
          if (color) view.addShape('bowl', move(place(i, piece.shape)), { z, color })
        })
      })
    },
  }
}
