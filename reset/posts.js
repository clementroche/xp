// What the feeds carry: the formats of social networks, each one with its shape. Their screens are drawn here.

export const POST_SIZE = 512 // pixels, of each screen
export const VARIANTS = 2 // screens for each kind of post
const THICKNESS = 0.16
const UNIT = 100 // screens are drawn in hundredths of the world's unit
const BORDER = 3
const FONT = '"Helvetica Neue", Arial, sans-serif'
const WHITE = '#f4f8ff'
const DIM = 'rgb(200 215 240 / 45%)'
const LIVE = '#ff1f4b'

const PINK = '#ff2f7e'
const VIOLET = '#9a4dff'
const RED = '#ff1d25'
const CYAN = '#20f0ea'
const MINT = '#14f5a0'
const BLUE = '#2f7dff'
const YELLOW = '#fff000'
const PALE = '#cfe0ff'

// ---- Drawing

function createPen(context, width, height) {
  const isBlinking = []
  const pen = {
    width,
    height,
    context,
    isBlinking,

    box(x, y, w, h, radius, fill) {
      context.fillStyle = fill
      context.beginPath()
      context.roundRect(x, y, w, h, radius)
      context.fill()
    },

    circle(x, y, radius, fill) {
      context.fillStyle = fill
      context.beginPath()
      context.arc(x, y, radius, 0, Math.PI * 2)
      context.fill()
    },

    shape(points, fill) {
      context.fillStyle = fill
      context.beginPath()
      for (const [x, y] of points) context.lineTo(x, y)
      context.fill()
    },

    stroke(points, size, color) {
      context.strokeStyle = color
      context.lineWidth = size
      context.lineCap = context.lineJoin = 'round'
      context.beginPath()
      for (const [x, y] of points) context.lineTo(x, y)
      context.stroke()
    },

    text(value, x, y, size, { color = WHITE, align = 'left', weight = 800, limit } = {}) {
      context.fillStyle = color
      context.font = `${weight} ${size}px ${FONT}`
      context.textAlign = align
      context.textBaseline = 'middle'
      context.fillText(value, x, y, limit)
    },

    // Words that nobody reads
    words(x, y, w, count, { color = DIM, size = 4, gap = 9 } = {}) {
      for (let i = 0; i < count; i++) pen.box(x, y + i * gap, i === count - 1 ? w * 0.6 : w, size, size / 2, color)
    },

    gradient(from, to, stops) {
      const gradient = context.createLinearGradient(...from, ...to)
      stops.forEach((color, i) => gradient.addColorStop(i / (stops.length - 1), color))
      return gradient
    },

    avatar(x, y, radius, color) {
      context.save()
      pen.circle(x, y, radius, color)
      context.clip()
      pen.circle(x, y - radius * 0.2, radius * 0.38, '#0b0d14')
      pen.circle(x, y + radius * 0.95, radius * 0.72, '#0b0d14')
      context.restore()
    },

    heart(x, y, size, fill) {
      context.fillStyle = fill
      context.beginPath()
      context.moveTo(x, y + size)
      context.bezierCurveTo(x - size * 2, y - size * 0.3, x - size, y - size * 1.4, x, y - size * 0.4)
      context.bezierCurveTo(x + size, y - size * 1.4, x + size * 2, y - size * 0.3, x, y + size)
      context.fill()
    },

    play(x, y, size, fill = WHITE) {
      pen.shape(
        [
          [x - size * 0.7, y - size],
          [x + size, y],
          [x - size * 0.7, y + size],
        ],
        fill,
      )
    },

    // The part that blinks
    blink(x, y, w, h) {
      isBlinking.push([x, y, w, h])
    },

    live(x, y, size = 10) {
      const w = size * 3.6
      pen.box(x, y, w, size * 1.5, 3, LIVE)
      pen.circle(x + size * 0.65, y + size * 0.75, size * 0.28, WHITE)
      pen.text('LIVE', x + size * 1.15, y + size * 0.8, size)
      pen.blink(x, y, w, size * 1.5)
    },
  }
  return pen
}

const SCENES = [
  // A place that somebody else went to
  (pen, w, h) => {
    pen.box(0, 0, w, h, 0, pen.gradient([0, 0], [0, h], ['#4a1fff', '#ff3d8b', '#ffb545']))
    pen.circle(w * 0.62, h * 0.52, Math.min(w, h) * 0.18, '#fff3b0')
    const hills = [0, 0.2, 0.42, 0.6, 0.8, 1].map((x, i) => [x * w, h * (i % 2 ? 0.55 : 0.78)])
    pen.shape([...hills, [w, h], [0, h]], '#1c0b4d')
    pen.box(0, h * 0.84, w, h * 0.16, 0, '#10e0ff')
  },
  // Somebody who talks to their phone
  (pen, w, h) => {
    const size = Math.min(w, h)
    pen.box(0, 0, w, h, 0, pen.gradient([0, 0], [w, h], ['#00d5ff', '#6a35ff', '#ff2f9e']))
    pen.circle(w / 2, h * 0.42, size * 0.33, 'rgb(255 255 255 / 85%)')
    pen.circle(w / 2, h * 0.42, size * 0.27, '#5a2bd8')
    pen.circle(w / 2, h * 0.42, size * 0.17, '#ffc9a3')
    pen.box(w / 2 - size * 0.3, h * 0.42 + size * 0.2, size * 0.6, h, size * 0.2, '#12082e')
    pen.box(w / 2 - size * 0.18, h * 0.42 - size * 0.2, size * 0.36, size * 0.12, size * 0.06, '#12082e')
  },
  // Food, which is getting cold
  (pen, w, h) => {
    const size = Math.min(w, h)
    pen.box(0, 0, w, h, 0, pen.gradient([0, 0], [w, h], ['#ff8a1f', '#ff2f5b']))
    pen.circle(w / 2, h / 2, size * 0.4, '#fff7ea')
    pen.circle(w / 2, h / 2, size * 0.3, '#ffdf3d')
    pen.circle(w / 2 - size * 0.08, h / 2 - size * 0.06, size * 0.13, '#39e05a')
    pen.circle(w / 2 + size * 0.12, h / 2 + size * 0.06, size * 0.1, '#ff3b3b')
  },
  // A cat
  (pen, w, h) => {
    const size = Math.min(w, h)
    const [x, y] = [w / 2, h * 0.55]
    pen.box(0, 0, w, h, 0, pen.gradient([0, 0], [0, h], ['#12e6b0', '#1570ff']))
    for (const side of [-1, 1]) {
      const ear = [0.32, 0.27, 0.04].map((dx, i) => [x + side * size * dx, y - size * [0.05, 0.42, 0.24][i]])
      pen.shape(ear, '#15101f')
    }
    pen.circle(x, y, size * 0.31, '#15101f')
    for (const side of [-1, 1]) pen.circle(x + side * size * 0.13, y - size * 0.03, size * 0.065, '#ffe93d')
  },
]

function drawPhoto(pen, x, y, w, h, scene, radius = 0) {
  const { context } = pen
  context.save()
  context.beginPath()
  context.roundRect(x, y, w, h, radius)
  context.clip()
  context.translate(x, y)
  SCENES[scene % SCENES.length](pen, w, h)
  context.restore()
}

// A phone held upright: all of the screen, and buttons on the right
function drawClip(pen, scene, { caption, color, draw }) {
  const { width: w, height: h } = pen
  drawPhoto(pen, 0, 0, w, h, scene)
  pen.box(0, h * 0.6, w, h * 0.4, 0, pen.gradient([0, h * 0.6], [0, h], ['rgb(0 0 0 / 0%)', 'rgb(0 0 0 / 85%)']))
  pen.avatar(w - 10, h * 0.36, 5, color)
  pen.heart(w - 10, h * 0.52, 4.2, color)
  pen.circle(w - 10, h * 0.65, 4, WHITE)
  pen.shape(
    [
      [w - 14, h * 0.77],
      [w - 5, h * 0.81],
      [w - 14, h * 0.85],
    ],
    WHITE,
  )
  pen.text(caption, 7, h - 17, 8, { limit: w - 24 })
  pen.box(7, h - 10, w - 30, 2.5, 1, DIM)
  draw?.(pen)
}

const drawCamera = (pen, x, y, size, color) => {
  const { context } = pen
  context.strokeStyle = color
  context.lineWidth = size * 0.18
  context.beginPath()
  context.roundRect(x - size / 2, y - size / 2, size, size, size * 0.3)
  context.stroke()
  context.beginPath()
  context.arc(x, y, size * 0.24, 0, Math.PI * 2)
  context.stroke()
  pen.circle(x + size * 0.28, y - size * 0.28, size * 0.07, color)
}

const drawNote = (pen, x, y, size) => {
  for (const [shift, color] of [
    [-0.09, CYAN],
    [0.09, LIVE],
    [0, WHITE],
  ]) {
    const left = x + shift * size
    const top = y + shift * size
    pen.circle(left - size * 0.12, top + size * 0.28, size * 0.2, color)
    pen.stroke(
      [
        [left + size * 0.05, top + size * 0.25],
        [left + size * 0.05, top - size * 0.4],
        [left + size * 0.32, top - size * 0.15],
      ],
      size * 0.14,
      color,
    )
  }
}

const drawTube = (pen, x, y, size) => {
  pen.box(x - size * 0.7, y - size * 0.5, size * 1.4, size, size * 0.26, RED)
  pen.play(x, y, size * 0.26)
}

function drawDark(pen, color) {
  const { context, width: w, height: h } = pen
  pen.box(0, 0, w, h, 0, '#070a12')
  context.globalAlpha = 0.3
  pen.box(0, 0, w, h, 0, pen.gradient([0, 0], [w, h], [color, '#070a12']))
  context.globalAlpha = 1
}

function drawGroup(pen, color, { name, unread, messages, faces }) {
  const { width: w, height: h } = pen
  drawDark(pen, color)
  pen.box(0, 0, w, 21, 0, color)
  faces.slice(0, 3).forEach((face, i) => pen.avatar(13 + i * 9, 11, 7, face))
  pen.text(name, 43, 11.5, 12, { color: '#04110c', limit: w - 82 })
  pen.box(w - 34, 4, 28, 14, 7, LIVE)
  pen.text(unread, w - 20, 11.5, 10, { align: 'center' })
  pen.blink(w - 34, 4, 28, 14)
  messages.forEach(([text, isMine], i) => {
    const size = 11
    const wide = text.length * size * 0.6 + 14
    const x = i % 2 ? w - wide - 8 : 24
    const y = 26 + i * 15.5
    if (!(i % 2)) pen.avatar(14, y + 7, 6, faces[i % faces.length])
    pen.box(x, y, wide, 13.5, 6, isMine ? color : '#26314a')
    pen.text(text, x + wide / 2, y + 7.2, size, { align: 'center', color: isMine ? '#04110c' : WHITE, limit: wide - 8 })
  })
  pen.box(8, h - 1, w - 16, 1, 0, color)
}

function drawBubble(pen, color, end, { text, isTyping }) {
  const { width: w, height: h } = pen
  pen.box(0, 0, w, h, 0, pen.gradient([0, 0], [w, h], [color, end]))
  const y = (h - 12) / 2
  if (isTyping) {
    for (const i of [-1, 0, 1]) pen.circle(w / 2 + i * 16, y, 5.5, WHITE)
    pen.blink(w / 2 - 24, y - 8, 48, 16)
  } else pen.text(text, w / 2, y + 1, 19, { align: 'center', limit: w - 14 })
}

// ---- Kinds of posts

// `format` decides which feeds they are on, and `name` follows "Distracted by"
export const POSTS = [
  {
    name: 'an Instagram post',
    format: 'post',
    size: [0.74, 0.82],
    color: PINK,
    draw(pen, variant) {
      const { width: w, height: h } = pen
      drawDark(pen, PINK)
      pen.circle(11, 10, 7, pen.gradient([4, 17], [18, 3], ['#ffb02e', PINK, VIOLET]))
      pen.avatar(11, 10, 5.4, '#ffd9c2')
      pen.words(22, 8, 30, 1, { color: WHITE })
      drawCamera(pen, w - 11, 10, 10, WHITE)
      drawPhoto(pen, 0, 19, w, 46, variant ? 2 : 0)
      pen.heart(11, h - 10, 5, PINK)
      pen.circle(25, h - 9, 4, DIM)
      pen.text(variant ? '12' : '1.4M', w - 7, h - 8, 10, { align: 'right' })
    },
  },
  {
    name: 'an Instagram reel',
    format: 'clip',
    size: [0.54, 0.88],
    color: VIOLET,
    draw(pen, variant) {
      const draw = () => {
        pen.box(4, 4, 15, 13, 3, WHITE)
        pen.box(4, 7.5, 15, 1.5, 0, VIOLET)
        pen.play(11.5, 12.6, 2.6, VIOLET)
        pen.text('Reels', 22, 11, 9)
      }
      drawClip(pen, variant ? 0 : 1, { caption: variant ? '5AM club' : 'day 1 of 1', color: PINK, draw })
    },
  },
  {
    name: 'a YouTube video',
    format: 'video',
    size: [1.24, 0.8],
    color: RED,
    draw(pen, variant) {
      const { width: w, height: h } = pen
      drawDark(pen, RED)
      drawPhoto(pen, 0, 0, w, h - 18, variant ? 3 : 1)
      const lines = variant ? ['10 HOURS', 'OF CAT'] : ['I QUIT', 'SOCIALS']
      lines.forEach((line, i) => {
        pen.box(5, 6 + i * 17, line.length * 9.6 + 6, 15.5, 2, i ? RED : '#ffe600')
        pen.text(line, 8, 14.5 + i * 17, 14, { color: i ? WHITE : '#000', weight: 900 })
      })
      drawTube(pen, w - 22, 14, 18)
      pen.box(w - 31, h - 33, 27, 11, 2, 'rgb(0 0 0 / 85%)')
      pen.text(variant ? '9:59:59' : '47:12', w - 17.5, h - 27, 8, { align: 'center', limit: 24 })
      pen.box(0, h - 20, w, 3, 0, DIM)
      pen.box(0, h - 20, w * 0.62, 3, 0, RED)
      pen.circle(w * 0.62, h - 18.5, 3.2, RED)
      pen.avatar(11, h - 8, 6, '#ffcf70')
      pen.words(22, h - 12, 80, 2, { size: 3, gap: 5.5, color: WHITE })
    },
  },
  {
    name: 'a YouTube Short',
    format: 'clip',
    size: [0.54, 0.88],
    color: RED,
    draw(pen, variant) {
      const draw = () => {
        drawTube(pen, 13, 11, 12)
        pen.text('Shorts', 24, 11.5, 8.5)
      }
      drawClip(pen, variant ? 3 : 2, { caption: variant ? 'wait for it' : 'life hack', color: RED, draw })
    },
  },
  {
    name: 'a TikTok',
    format: 'clip',
    size: [0.54, 0.88],
    color: CYAN,
    draw(pen, variant) {
      const { width: w, height: h } = pen
      const draw = () => {
        drawNote(pen, 14, 14, 18)
        pen.circle(w - 10, h - 9, 6, '#10131c')
        pen.circle(w - 10, h - 9, 2.4, LIVE)
      }
      drawClip(pen, variant ? 2 : 1, { caption: variant ? 'POV: lunch' : 'part 2/97', color: LIVE, draw })
    },
  },
  {
    name: 'a TikTok live',
    format: 'live',
    size: [0.62, 0.88],
    color: LIVE,
    draw(pen, variant) {
      const { width: w, height: h } = pen
      drawPhoto(pen, 0, 0, w, h, variant ? 3 : 1)
      pen.box(0, h * 0.55, w, h * 0.45, 0, pen.gradient([0, h * 0.55], [0, h], ['rgb(0 0 0 / 0%)', 'rgb(0 0 0 / 90%)']))
      pen.live(5, 5, 9)
      drawNote(pen, w - 10, 12, 13)
      for (const [i, color] of ['#ffcf70', CYAN, '#ff9ad5'].entries()) {
        pen.avatar(9, h - 30 + i * 10, 4, color)
        pen.words(16, h - 32 + i * 10, 24 - i * 5, 1, { color: WHITE })
      }
      for (const [i, y] of [0.4, 0.55, 0.72, 0.86].entries()) pen.heart(w - 9 - (i % 2) * 6, h * y, 2.6 + i * 0.6, PINK)
    },
  },
  {
    name: 'a YouTube live',
    format: 'live',
    size: [1.36, 0.8],
    color: LIVE,
    draw(pen, variant) {
      const { width: w, height: h } = pen
      drawDark(pen, RED)
      const wide = w - 42
      drawPhoto(pen, 0, 0, wide, h, variant ? 0 : 2)
      pen.live(5, 5, 12)
      pen.box(5, h - 18, 62, 14, 3, 'rgb(0 0 0 / 80%)')
      pen.text(variant ? '2 watching' : '84K watching', 36, h - 10.5, 9, { align: 'center', limit: 56 })
      drawTube(pen, wide - 14, 12, 13)
      // The chat, which goes too fast to be read
      const colors = [CYAN, YELLOW, PINK, MINT, VIOLET, PALE, '#ff9a3d']
      colors.forEach((color, i) => {
        pen.circle(wide + 7, 8 + i * 10.8, 3, color)
        pen.words(wide + 13, 6 + i * 10.8, 12 + ((i * 7) % 13), 1, { color: i % 3 ? DIM : WHITE })
      })
    },
  },
  {
    name: 'an opinion on X',
    format: 'post',
    size: [1.06, 0.66],
    color: PALE,
    draw(pen, variant) {
      const { width: w, height: h } = pen
      drawDark(pen, '#31405f')
      pen.avatar(14, 14, 9, variant ? '#ff9a3d' : '#8fb4ff')
      pen.words(27, 8, 34, 1, { color: WHITE })
      pen.words(27, 16, 22, 1, { size: 3 })
      pen.stroke([[w - 18, 7], [w - 7, 20]], 3.4, WHITE) // prettier-ignore
      pen.stroke([[w - 7, 7], [w - 18, 20]], 1.6, WHITE) // prettier-ignore
      const lines = variant ? ['Unpopular', 'opinion: 1/84'] : ['Nobody:', 'Me: a thread']
      lines.forEach((line, i) => pen.text(line, 8, 32 + i * 13, 13, { limit: w - 14 }))
      for (const [i, color] of [DIM, MINT, PINK, DIM].entries()) {
        pen.circle(12 + i * 25, h - 8, 3, color)
        pen.words(17 + i * 25, h - 9.5, 9, 1, { color, size: 3 })
      }
    },
  },
  {
    name: 'the family group',
    format: 'group',
    size: [1.8, 0.76],
    color: MINT,
    draw(pen, variant) {
      const faces = ['#ffcf70', '#ff9ad5', '#8fd0ff', '#ffa06b']
      drawGroup(
        pen,
        MINT,
        variant
          ? { name: 'Family (no uncle)', unread: '37', faces, messages: [['who told him'], ['not me', true], ['...']] }
          : { name: 'Family', unread: '99+', faces, messages: [['GOOD MORNING'], ['ok', true], ['[blurry photo]']] },
      )
    },
  },
  {
    name: 'a Facebook group',
    format: 'group',
    size: [1.6, 0.76],
    color: BLUE,
    draw(pen, variant) {
      const faces = ['#ffd27a', '#b7ff9a', '#ffb0c8', '#9ae8ff']
      drawGroup(
        pen,
        BLUE,
        variant
          ? { name: 'Used sofas', unread: '64', faces, messages: [['is it free?'], ['no', true], ['still free?']] }
          : { name: 'Neighbours', unread: '99+', faces, messages: [['what was that?'], ['a noise'], ['WHO WAS IT']] },
      )
    },
  },
  {
    name: 'a Facebook post',
    format: 'post',
    size: [0.94, 0.82],
    color: BLUE,
    draw(pen, variant) {
      const { width: w, height: h } = pen
      drawDark(pen, BLUE)
      pen.box(0, 0, w, 20, 0, BLUE)
      pen.avatar(12, 10, 7, '#ffd9b0')
      pen.words(23, 8, 36, 1, { color: WHITE })
      pen.circle(w - 12, 10, 7.5, WHITE)
      pen.text('f', w - 11.5, 11.5, 15, { color: BLUE, align: 'center', weight: 900 })
      drawPhoto(pen, 0, 20, w, 42, variant ? 3 : 2)
      pen.box(0, 45, w, 17, 0, 'rgb(0 0 0 / 65%)')
      pen.text(variant ? 'Share or bad luck' : '14 years ago', w / 2, 53, 10, { align: 'center', limit: w - 10 })
      pen.circle(11, h - 10, 5.5, BLUE)
      pen.circle(20, h - 10, 5.5, LIVE)
      pen.circle(29, h - 10, 5.5, '#ffd83d')
      pen.words(42, h - 12, 42, 1)
    },
  },
  {
    name: 'a DM',
    format: 'message',
    size: [0.86, 0.56],
    tail: -1,
    color: VIOLET,
    draw: (pen, variant) => drawBubble(pen, '#ff3d9a', '#5b3dff', variant ? { text: 'u up?' } : { isTyping: true }),
  },
  {
    name: 'a WhatsApp message',
    format: 'message',
    size: [0.8, 0.54],
    tail: 1,
    color: MINT,
    draw: (pen, variant) => drawBubble(pen, '#0fbf74', '#08785c', { text: variant ? 'call me' : 'hello??' }),
  },
  {
    name: 'a snap',
    format: 'post',
    size: [0.66, 0.74],
    color: YELLOW,
    draw(pen, variant) {
      const { width: w, height: h, context } = pen
      pen.box(0, 0, w, h, 0, YELLOW)
      // A ghost
      context.fillStyle = WHITE
      context.strokeStyle = '#000'
      context.lineWidth = 3
      context.lineJoin = 'round'
      context.beginPath()
      context.moveTo(w / 2 - 13, 32)
      context.bezierCurveTo(w / 2 - 13, 6, w / 2 + 13, 6, w / 2 + 13, 32)
      for (const [x, y] of [[23, 40], [14, 45], [8, 51], [0, 48], [-8, 51], [-14, 45], [-23, 40]]) context.lineTo(w / 2 + x, y) // prettier-ignore
      context.closePath()
      context.fill()
      context.stroke()
      pen.circle(w / 2 - 4.5, 24, 2, '#000')
      pen.circle(w / 2 + 4.5, 24, 2, '#000')
      pen.text(variant ? '412 days' : '1 sec', w / 2, h - 12, 12, { color: '#000', align: 'center', limit: w - 10 })
    },
  },
]

// On all of a canvas
export function drawScreen(context, type, variant) {
  const { size, color, draw } = POSTS[type]
  const { width: pixels, height: rows } = context.canvas
  const [width, height] = size.map((side) => side * UNIT)
  context.setTransform(pixels / width, 0, 0, rows / height, 0, 0)
  const pen = createPen(context, width, height)
  draw(pen, variant)
  // The sides of the post have the colour of the border
  context.strokeStyle = color
  context.lineWidth = BORDER
  context.strokeRect(0, 0, width, height)
  return { isBlinking: pen.isBlinking, scale: [pixels / width, rows / height] }
}

// Each screen, and the smaller and smaller copies that keep it from flickering. Alpha tells what blinks.
export function drawScreens() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = POST_SIZE
  const context = canvas.getContext('2d', { willReadFrequently: true })
  return POSTS.flatMap((_, type) =>
    Array.from({ length: VARIANTS }, (_, variant) => {
      const { isBlinking, scale } = drawScreen(context, type, variant)
      const { data } = context.getImageData(0, 0, POST_SIZE, POST_SIZE)
      for (const [x, y, w, h] of isBlinking) {
        for (let row = Math.floor(y * scale[1]); row < (y + h) * scale[1]; row++) {
          for (let column = Math.floor(x * scale[0]); column < (x + w) * scale[0]; column++) {
            data[(row * POST_SIZE + column) * 4 + 3] = 0
          }
        }
      }
      return getLevels(data)
    }),
  )
}

function getLevels(data) {
  const levels = [data]
  for (let size = POST_SIZE / 2; size >= 1; size /= 2) {
    const from = levels.at(-1)
    const to = new Uint8Array(size * size * 4)
    const line = size * 8
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const source = y * 2 * line + x * 8
        for (let i = source; i < source + 4; i++) {
          to[(y * size + x) * 4 + i - source] = (from[i] + from[i + 4] + from[i + line] + from[i + line + 4] + 2) >> 2
        }
      }
    }
    levels.push(to)
  }
  return levels
}

// ---- Shapes

// Seen from above, as x and z
function getOutline([width, depth], tail) {
  const [right, front] = [width / 2, depth / 2 - (tail ? 0.12 : 0)]
  const back = -depth / 2
  const radius = tail ? 0.17 : 0.07
  const corners = [
    [right - radius, front - radius],
    [radius - right, front - radius],
    [radius - right, back + radius],
    [right - radius, back + radius],
  ]
  const outline = corners.flatMap(([x, z], corner) =>
    Array.from({ length: 6 }, (_, i) => {
      const angle = ((corner + i / 5) * Math.PI) / 2
      return [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius]
    }),
  )
  if (!tail) return outline
  // Between the two corners in front
  const points = [
    [right - 0.17, front],
    [right - 0.06, depth / 2],
    [right - 0.36, front],
  ]
  if (tail < 0) points.reverse()
  outline.splice(6, 0, ...points.map(([x, z]) => [x * tail, z]))
  return outline
}

// A slab whose top is a screen
export function createPost({ size, tail, color }, { material, line }) {
  const outline = getOutline(size, tail)
  const vertices = []
  const indices = []
  const add = (x, y, z) => vertices.push(x, y, z, 0, 1, 0, x / size[0] + 0.5, 0.5 - z / size[1], material)
  add(0, THICKNESS, 0)
  for (const [x, z] of outline) {
    add(x, THICKNESS, z)
    add(x, 0, z)
  }
  outline.forEach((_, i) => {
    const [top, bottom] = [1 + i * 2, 2 + i * 2]
    const next = ((i + 1) % outline.length) * 2
    indices.push(0, top, 1 + next, top, bottom, 1 + next, bottom, 2 + next, 1 + next)
  })
  const lines = [THICKNESS, 0].flatMap((y) =>
    outline.flatMap(([x, z], i) => {
      const [nextX, nextZ] = outline[(i + 1) % outline.length]
      return [x, y, z, line(color), nextX, y, nextZ, line(color)]
    }),
  )
  const [x, z] = size.map((side) => side / 2)
  return { mesh: { vertices, indices }, lines, box: { min: [-x, 0, -z], max: [x, THICKNESS, z] } }
}
