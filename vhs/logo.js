// The logo of the channel. Its letters are strokes, cut flat at the top and at the bottom, so it's the
// same on every device. The ring behind them is drawn by scene.wgsl.

const SIZE = 2048
const WEIGHT = 0.25 // of a stroke, for letters as high as 1
const SLANT = 0.2
const SPACE = 0.09 // between letters
const OUTLINE = 7

// How wide, then strokes: lines through points, or [x, y, radius, from, to] for the arcs, in turns.
// Those that go over 0 or 1 are cut there.
// prettier-ignore
const LETTERS = {
  A: [0.94, [[0.07, 1.25], [0.49, -0.25]], [[0.87, 1.25], [0.45, -0.25]], [[0.2, 0.72], [0.74, 0.72]]],
  D: [0.85, [[0.125, 0], [0.125, 1]], [[0, 0.125], [0.35, 0.5, 0.375, -0.25, 0.25], [0, 0.875]]],
  E: [0.6, [[0.125, 0], [0.125, 1]], [[0, 0.125], [0.6, 0.125]], [[0, 0.5], [0.54, 0.5]], [[0, 0.875], [0.6, 0.875]]],
  I: [0.25, [[0.125, 0], [0.125, 1]]],
  L: [0.6, [[0.125, 0], [0.125, 1]], [[0, 0.875], [0.6, 0.875]]],
  N: [0.85, [[0.125, 0], [0.125, 1]], [[0.725, 0], [0.725, 1]], [[-0.025, -0.25], [0.875, 1.25]]],
  O: [1, [[0.5, 0.5, 0.375, 0, 1]]],
  P: [0.69, [[0.125, 0], [0.125, 1]], [[0, 0.125], [0.375, 0.315, 0.19, -0.25, 0.25], [0, 0.505]]],
  S: [0.65, [[0.61, 0.125], [0.315, 0.3125, 0.1875, -0.25, -0.75], [0.335, 0.6875, 0.1875, -0.25, 0.25], [0.02, 0.875]]],
  T: [0.72, [[0, 0.125], [0.72, 0.125]], [[0.36, 0], [0.36, 1]]],
  V: [0.88, [[0.06, -0.25], [0.51, 1.25]], [[0.82, -0.25], [0.37, 1.25]]],
  X: [0.88, [[-0.02, -0.25], [0.9, 1.25]], [[0.9, -0.25], [-0.02, 1.25]]],
  Y: [0.88, [[-0.02, -0.25], [0.44, 0.55], [0.9, -0.25]], [[0.44, 0.45], [0.44, 1]]],
}

const measure = (text) =>
  [...text].reduce((sum, letter) => sum + (LETTERS[letter]?.[0] ?? 0.3) + SPACE, -SPACE)

const createCanvas = () => new OffscreenCanvas(SIZE, SIZE).getContext('2d')

// White letters on nothing. `x` is their left side, and `y` their bottom.
function write(text, { x, y, height }) {
  const context = createCanvas()
  context.lineWidth = WEIGHT
  context.strokeStyle = '#fff'
  context.setTransform(height, 0, -SLANT * height, height, x + SLANT * height, y - height)
  context.beginPath()
  context.rect(-1, 0, 100, 1)
  context.clip()
  for (const letter of text) {
    const [width, ...strokes] = LETTERS[letter] ?? [0.3]
    for (const stroke of strokes) {
      context.beginPath()
      for (const [px, py, radius, from, to] of stroke) {
        if (radius === undefined) context.lineTo(px, py)
        else context.arc(px, py, radius, from * 2 * Math.PI, to * 2 * Math.PI, to < from)
      }
      context.stroke()
    }
    context.translate(width + SPACE, 0)
  }
  return context.canvas
}

function tint(source, color) {
  const context = createCanvas()
  context.drawImage(source, 0, 0)
  context.globalCompositeOperation = 'source-in'
  context.fillStyle = color
  context.fillRect(0, 0, SIZE, SIZE)
  return context.canvas
}

// Red is how bright it is. Green and blue tell apart what comes last in the opening: the second word,
// and the line under it.
export function drawLogo() {
  const context = createCanvas()
  const outlined = (letters, inside, edge) => {
    const outline = tint(letters, edge)
    for (let i = 0; i < 32; i++) {
      const angle = (i / 32) * 2 * Math.PI
      context.drawImage(outline, Math.cos(angle) * OUTLINE, Math.sin(angle) * OUTLINE)
    }
    context.drawImage(tint(letters, inside), 0, 0)
  }
  const height = 1780 / (measure('DAILY XP') + SLANT)
  const start = (SIZE - 1780) / 2
  const y = SIZE / 2 + height / 2
  const second = start + (measure('DAILY ') + SPACE) * height
  const right = start + 1780 - SLANT * height
  const small = height * 0.3
  outlined(write('DAILY', { x: start, y, height }), 'rgb(20 0 0)', 'rgb(255 0 0)')
  outlined(write('XP', { x: second, y, height }), 'rgb(255 255 0)', 'rgb(0 255 0)')
  const under = { x: right - measure('TELEVISION') * small, y: y + small * 1.75, height: small }
  context.drawImage(tint(write('TELEVISION', under), 'rgb(190 0 255)'), 0, 0)
  return context.canvas.convertToBlob()
}
