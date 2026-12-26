// What is written over the picture: by the video player and the TV on one canvas, and by the camera,
// on the tape itself, on the other. Their pixels are as high as a line of the screen.

export const COLUMN = 2 // width of a pixel, in CSS pixels
export const MARGIN = { x: 12, y: 10 } // all the rest is in pixels of the display
export const ROW = 20 // from a line of text to the next one
export const VOLUME = { bars: 10, width: 7 } // of the whole bar, of one step

const LETTER = { width: 12, height: 14 }
const WHITE = '#f4f4f4'
const GREEN = '#3dff6e' // the TV
const BLINK = 0.4 // seconds
const SLOW_BLINK = 0.7

// Dots of 5x7 letters, a row after the other
const FONT = Object.fromEntries(
  `A 01110 10001 10001 11111 10001 10001 10001
B 11110 10001 10001 11110 10001 10001 11110
C 01110 10001 10000 10000 10000 10001 01110
D 11110 10001 10001 10001 10001 10001 11110
E 11111 10000 10000 11110 10000 10000 11111
F 11111 10000 10000 11110 10000 10000 10000
G 01110 10001 10000 10111 10001 10001 01110
I 01110 00100 00100 00100 00100 00100 01110
J 00111 00010 00010 00010 00010 10010 01100
K 10001 10010 10100 11000 10100 10010 10001
L 10000 10000 10000 10000 10000 10000 11111
M 10001 11011 10101 10101 10001 10001 10001
N 10001 11001 10101 10011 10001 10001 10001
O 01110 10001 10001 10001 10001 10001 01110
P 11110 10001 10001 11110 10000 10000 10000
R 11110 10001 10001 11110 10100 10010 10001
S 01111 10000 10000 01110 00001 00001 11110
T 11111 00100 00100 00100 00100 00100 00100
U 10001 10001 10001 10001 10001 10001 01110
V 10001 10001 10001 10001 10001 01010 00100
Y 10001 10001 01010 00100 00100 00100 00100
0 01110 10001 10011 10101 11001 10001 01110
1 00100 01100 00100 00100 00100 00100 01110
2 01110 10001 00001 00110 01000 10000 11111
3 11110 00001 00001 01110 00001 00001 11110
4 00010 00110 01010 10010 11111 00010 00010
5 11111 10000 11110 00001 00001 10001 01110
6 00110 01000 10000 11110 10001 10001 01110
7 11111 00001 00010 00100 01000 01000 01000
8 01110 10001 10001 01110 10001 10001 01110
9 01110 10001 10001 01111 00001 00010 01100
: 00000 00100 00100 00000 00100 00100 00000
. 00000 00000 00000 00000 00000 01100 01100
> 10000 11000 11100 11110 11100 11000 10000`
    .split('\n')
    .map((line) => [line[0], line.slice(2).split(' ')]),
)

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const pad = (value) => String(value).padStart(2, '0')

// Each dot is 2x2 pixels, and diagonals are filled in between, like the chips of the time did
function getPixels(letter) {
  const dots = FONT[letter]
  const pixels = []
  if (!dots) return pixels
  const isOn = (x, y) => dots[y]?.[x] === '1'
  for (let y = 0; y < LETTER.height; y++) {
    for (let x = 0; x < 10; x++) {
      const [column, row] = [x >> 1, y >> 1]
      const side = column + (x % 2 ? 1 : -1)
      const above = row + (y % 2 ? 1 : -1)
      const isCorner = isOn(side, row) && isOn(column, above) && !isOn(side, above)
      if (isOn(column, row) || isCorner) pixels.push([x, y])
    }
  }
  return pixels
}

const letters = Object.fromEntries(Object.keys(FONT).map((letter) => [letter, getPixels(letter)]))

function fill(context, color, rectangles) {
  // An outline, to be read over white
  context.fillStyle = '#000'
  for (const [x, y, width, height] of rectangles) {
    context.fillRect(x - 1, y - 1, width + 2, height + 2)
  }
  context.fillStyle = color
  for (const rectangle of rectangles) context.fillRect(...rectangle)
}

function write(context, text, x, y, color) {
  const pixels = [...text].flatMap((letter, i) =>
    (letters[letter] ?? []).map(([px, py]) => [x + i * LETTER.width + px, y + py, 1, 1]),
  )
  fill(context, color, pixels)
}

// A canvas that is only drawn again when what it shows has changed
function createLayer(draw) {
  const canvas = new OffscreenCanvas(1, 1)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  let shown
  return {
    context,
    // Returns whether it has changed
    update(columns, rows, content) {
      const key = JSON.stringify([columns, rows, content])
      if (key === shown) return false
      shown = key
      canvas.width = columns // also clears it
      canvas.height = rows
      draw(context, content)
      return true
    },
  }
}

const player = createLayer(
  (context, { isStopped, isShown, counter, isCut, isTracking, isOn, bars }) => {
    const { width, height } = context.canvas
    const right = width - MARGIN.x
    const writeMiddle = (text, y) => {
      const x = Math.round((width - text.length * LETTER.width) / 2)
      write(context, text, x, Math.round(y), WHITE)
    }
    if (isStopped) {
      write(context, 'STOP', MARGIN.x, MARGIN.y, WHITE)
      if (isShown) writeMiddle('PRESS PLAY >', (height - LETTER.height) / 2)
      return
    }
    if (!isCut) {
      write(context, 'PLAY >', MARGIN.x, MARGIN.y, WHITE)
      write(context, counter, MARGIN.x, MARGIN.y + ROW, WHITE)
      write(context, 'SP', MARGIN.x, MARGIN.y + 2 * ROW, WHITE)
    }

    const label = isOn ? 'VOLUME' : 'MUTE'
    // The space after the last letter doesn't count
    write(context, label, right + 2 - label.length * LETTER.width, MARGIN.y, GREEN)
    const start = right + 2 - VOLUME.bars * VOLUME.width
    const steps = Array.from({ length: VOLUME.bars }, (_, i) => {
      const x = start + i * VOLUME.width
      const y = MARGIN.y + ROW
      return i < bars ? [x, y, VOLUME.width - 2, LETTER.height] : [x, y + 6, VOLUME.width - 2, 2]
    })
    fill(context, GREEN, steps)

    if (isTracking) writeMiddle('AUTO TRACKING', height - MARGIN.y - 4 * ROW)
  },
)

const camera = createLayer((context, { hour, date }) => {
  const bottom = context.canvas.height - MARGIN.y
  write(context, hour, MARGIN.x, bottom - ROW - LETTER.height, WHITE)
  write(context, date, MARGIN.x, bottom - LETTER.height, WHITE)
})

export const layers = { player: player.context, camera: camera.context }

// Returns which ones have changed. `time` is in seconds, since the start of the tape.
export function updateDisplay(columns, rows, { time, isStopped, isCut, isTracking, isOn, volume }) {
  const seconds = Math.floor(time)
  const minutes = Math.floor(seconds / 60)
  const now = new Date()
  const hours = now.getHours()
  return {
    player: player.update(columns, rows, {
      isStopped,
      isShown: isStopped && performance.now() % (2000 * SLOW_BLINK) < 1000 * SLOW_BLINK,
      isCut,
      counter: `${Math.floor(minutes / 60)}:${pad(minutes % 60)}:${pad(seconds % 60)}`,
      isTracking: isTracking && time % (2 * BLINK) < BLINK * 1.5,
      isOn,
      bars: isOn ? Math.round(volume * VOLUME.bars) : 0,
    }),
    camera: camera.update(columns, rows, {
      hour: `${hours < 12 ? 'AM' : 'PM'} ${hours % 12 || 12}:${pad(now.getMinutes())}`,
      date: `${MONTHS[now.getMonth()]}.${pad(now.getDate())} ${now.getFullYear()}`,
    }),
  }
}
