// Capitals made of single lines, for a tool to engrave, like the lettering guides of the technical
// drawings of the time. Each glyph is a width, then lines: pairs of digits are points on a grid of
// 4 × 6, y up. ~ rounds a line, o rounds and closes it.

const GLYPHS = {
  A: '4 002640 1232',
  B: '4 0006 ~06464303 ~03434000',
  C: '4 ~454606004041',
  D: '4 0006 ~06464000',
  E: '3.4 36060030 0323',
  F: '3.4 360600 0323',
  G: '4 ~454606004043 4323',
  H: '4 0006 4046 0343',
  I: '0 0006',
  J: '3 ~36300001',
  K: '3.8 0006 4602 2440',
  L: '3.2 060030',
  M: '4.6 0006224640',
  N: '4 00064046',
  O: '4.2 o06464000',
  P: '4 0006 ~06464303',
  Q: '4.2 o06464000 2240',
  R: '4 0006 ~06464303 2340',
  S: '4 ~4546060343400001',
  T: '4 0646 2620',
  U: '4 ~06004046',
  V: '4 062046',
  W: '5 0610244046',
  X: '4 0046 0640',
  Y: '4 062346 2320',
  Z: '4 06460040',
  0: '3.8 o06464000',
  1: '1.6 052620',
  2: '4 ~0506464300 0040',
  3: '4 ~0506464323 ~2343400001',
  4: '4 360242 3430',
  5: '4 460603 ~0343400001',
  6: '4 ~45460600404303',
  7: '4 064610',
  8: '4 o06464303 o03434000',
  9: '4 ~01004046060343',
  '.': '0 00',
  ',': '1 1200',
  "'": '0 0605',
  ':': '0 01 04',
  '-': '3 0333',
  '/': '4 0046',
  '×': '3 0135 0531',
  '+': '4 0343 2125',
  '=': '4 0242 0444',
  '?': '4 ~0506464323 2322 20',
  '÷': '4 0343 25 21',
  ' ': '2.6',
}
const SPACING = 1.75

// Cuts the corners, twice
function round(points, isClosed) {
  for (let pass = 0; pass < 2; pass++) {
    const next = isClosed ? [] : [points[0]]
    const count = points.length - (isClosed ? 0 : 1)
    for (let i = 0; i < count; i++) {
      const a = points[i]
      const b = points[(i + 1) % points.length]
      next.push(
        a.map((v, k) => v * 0.75 + b[k] * 0.25),
        a.map((v, k) => v * 0.25 + b[k] * 0.75),
      )
    }
    if (!isClosed) next.push(points.at(-1))
    points = next
  }
  return isClosed ? [...points, points[0]] : points
}

const FONT = Object.fromEntries(
  Object.entries(GLYPHS).map(([character, glyph]) => {
    const [width, ...lines] = glyph.split(' ')
    const strokes = lines.map((line) => {
      const points = line.match(/\d\d/g)?.map(([x, y]) => [Number(x), Number(y)])
      return /^\d/.test(line) ? points : round(points, line[0] === 'o')
    })
    return [character, { width: Number(width), strokes }]
  }),
)
FONT[' '].strokes = []

const getGlyph = (character) => FONT[character] ?? FONT['?']
const advance = (character) => getGlyph(character).width + SPACING

export const measure = (text, size) =>
  (([...text].reduce((sum, character) => sum + advance(character), 0) - SPACING) * size) / 6

// size is the height of the letters. x is where the text starts, or its middle, or its end.
export function layText(text, x, y, size, align = 'left') {
  const scale = size / 6
  let left = x - measure(text, size) * { left: 0, center: 0.5, right: 1 }[align]
  const strokes = []
  for (const character of text) {
    for (const stroke of getGlyph(character).strokes)
      strokes.push(stroke.map(([px, py]) => [left + px * scale, y + py * scale]))
    left += advance(character) * scale
  }
  return strokes
}

export function wrapText(text, size, width) {
  const lines = ['']
  for (const word of text.split(' ')) {
    const line = lines.at(-1)
    const longer = line ? `${line} ${word}` : word
    if (line && measure(longer, size) > width) lines.push(word)
    else lines[lines.length - 1] = longer
  }
  return lines
}
