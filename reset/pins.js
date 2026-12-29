// The game in the ad: pull a pin to give hearts to the agent. Whichever you pull, notifications fall out.

const WIDTH = 320
const HEIGHT = 300
const RADIUS = 7
const GRAVITY = 700 // per second squared
const STEP = 1 / 120
const PULL_DURATION = 0.35
const FAIL_AFTER = 1.1 // seconds, once pulled
const RESET_AFTER = 2.8
const DEMO_AFTER = 2.5 // seconds without a click, then a hand shows how not to do it
const PIN_Y = 128
const COLORS = {
  back: '#2a1163',
  wall: '#8d6bff',
  heart: '#ff5fa8',
  badge: '#ff2b2b',
  pin: '#ffd21f',
  body: '#cfc3ff',
  helmet: '#2ff000',
}

// From one point to another
const WALLS = [
  [40, 30, 40, 150],
  [160, 30, 160, 140],
  [280, 30, 280, 150],
  [40, 150, 110, 215],
  [280, 150, 210, 215],
  [110, 215, 110, 285],
  [210, 215, 210, 285],
  [110, 285, 210, 285],
]
const SIDES = [
  { from: 40, to: 160, handle: 18 },
  { from: 160, to: 280, handle: 302 },
]

export function createPins(canvas, { onFail }) {
  const context = canvas.getContext('2d')
  let balls
  let pulled // 0 or 1
  let sincePulled
  let sinceReset
  let hasFailed
  let rest = 0

  function reset() {
    pulled = undefined
    sincePulled = 0
    sinceReset = 0
    hasFailed = false
    balls = SIDES.flatMap(({ from }, side) =>
      Array.from({ length: 21 }, (_, i) => ({
        side,
        x: from + 16 + (i % 7) * 14.5 + Math.random(),
        y: PIN_Y - 12 - Math.floor(i / 7) * 14.5,
        vx: 0,
        vy: 0,
      })),
    )
  }

  function pull(side) {
    if (pulled !== undefined) return
    pulled = side
    sincePulled = 0
  }

  // Pushes a ball out of a wall
  function collide(ball, [ax, ay, bx, by]) {
    const [dx, dy] = [bx - ax, by - ay]
    const t = Math.min(Math.max(((ball.x - ax) * dx + (ball.y - ay) * dy) / (dx * dx + dy * dy), 0), 1)
    const [nx, ny] = [ball.x - ax - dx * t, ball.y - ay - dy * t]
    const distance = Math.hypot(nx, ny) || 1e-6
    if (distance >= RADIUS + 2) return
    const push = (RADIUS + 2 - distance) / distance
    ball.x += nx * push
    ball.y += ny * push
    const speed = Math.min((ball.vx * nx + ball.vy * ny) / distance, 0) * 1.2
    ball.vx -= (speed * nx) / distance
    ball.vy -= (speed * ny) / distance
  }

  function step() {
    const isOpen = (side) => pulled === side && sincePulled > PULL_DURATION / 2
    const walls = [...WALLS]
    SIDES.forEach(({ from, to }, side) => !isOpen(side) && walls.push([from, PIN_Y, to, PIN_Y]))
    for (const ball of balls) {
      ball.vy += GRAVITY * STEP
      ball.x += ball.vx * STEP
      ball.y += ball.vy * STEP
    }
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        const [a, b] = [balls[i], balls[j]]
        const [dx, dy] = [b.x - a.x, b.y - a.y]
        const distance = Math.hypot(dx, dy) || 1e-6
        if (distance >= RADIUS * 2) continue
        const push = (RADIUS * 2 - distance) / distance / 2
        a.x -= dx * push
        a.y -= dy * push
        b.x += dx * push
        b.y += dy * push
        const speed = Math.min(((b.vx - a.vx) * dx + (b.vy - a.vy) * dy) / distance, 0) * 0.55
        a.vx += (speed * dx) / distance
        a.vy += (speed * dy) / distance
        b.vx -= (speed * dx) / distance
        b.vy -= (speed * dy) / distance
      }
    }
    for (const ball of balls) {
      for (const wall of walls) collide(ball, wall)
      ball.vx *= 0.995
      ball.vy *= 0.995
    }
  }

  function drawHeart({ x, y }) {
    context.fillStyle = COLORS.heart
    context.beginPath()
    context.moveTo(x, y + 6)
    context.bezierCurveTo(x - 12, y - 2, x - 6, y - 10, x, y - 4)
    context.bezierCurveTo(x + 6, y - 10, x + 12, y - 2, x, y + 6)
    context.fill()
  }

  function drawBadge({ x, y }) {
    context.fillStyle = COLORS.badge
    context.beginPath()
    context.arc(x, y, RADIUS, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#fff'
    context.fillText('99', x, y + 0.5)
  }

  function drawAgent() {
    const [x, y] = [160, hasFailed ? 279 : 281]
    context.save()
    context.translate(x, y)
    if (hasFailed) context.rotate(Math.PI / 2)
    context.fillStyle = COLORS.body
    context.fillRect(-7, -30, 14, 20)
    context.fillRect(-7, -12, 5, 12)
    context.fillRect(2, -12, 5, 12)
    context.fillStyle = COLORS.helmet
    context.beginPath()
    context.arc(0, -36, 10, Math.PI, 0)
    context.fill()
    context.restore()
  }

  function drawPin({ from, to, handle }, side) {
    const direction = side ? 1 : -1
    const out = pulled === side ? Math.min(sincePulled / PULL_DURATION, 1) * 150 * direction : 0
    context.strokeStyle = COLORS.pin
    context.lineWidth = 5
    context.beginPath()
    context.moveTo((side ? from + 4 : to - 4) + out, PIN_Y)
    context.lineTo(handle - 8 * direction + out, PIN_Y)
    context.stroke()
    context.beginPath()
    context.arc(handle + out, PIN_Y, 9, 0, Math.PI * 2)
    context.stroke()
  }

  function drawHand() {
    const t = (sinceReset % 1) * 2 - 1
    context.font = '30px system-ui'
    context.fillText('👆', SIDES[1].handle - 4, PIN_Y + 26 + Math.abs(t) * 8)
  }

  function draw() {
    const ratio = Math.min(devicePixelRatio, 2) * Math.max(canvas.clientWidth / WIDTH, 0.5)
    const [width, height] = [Math.round(WIDTH * ratio), Math.round(HEIGHT * ratio)]
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.fillStyle = COLORS.back
    context.fillRect(0, 0, WIDTH, HEIGHT)
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    drawAgent()
    context.font = 'bold 7px system-ui'
    // The notifications are always behind the pin that you pull
    const bad = pulled ?? 0
    for (const ball of balls) (ball.side === bad ? drawBadge : drawHeart)(ball)
    context.lineCap = 'round'
    context.lineWidth = 5
    context.strokeStyle = COLORS.wall
    context.beginPath()
    for (const [ax, ay, bx, by] of WALLS) {
      context.moveTo(ax, ay)
      context.lineTo(bx, by)
    }
    context.stroke()
    SIDES.forEach(drawPin)
    if (pulled === undefined) drawHand()
    if (!hasFailed) return
    context.font = '900 64px system-ui'
    context.lineWidth = 10
    context.strokeStyle = '#fff'
    context.fillStyle = COLORS.badge
    context.strokeText('FAIL!', WIDTH / 2, 90)
    context.fillText('FAIL!', WIDTH / 2, 90)
  }

  canvas.addEventListener('pointerdown', ({ clientX }) => {
    const { left, width } = canvas.getBoundingClientRect()
    pull(clientX < left + width / 2 ? 0 : 1)
  })

  return {
    reset,

    update(delta) {
      sinceReset += delta
      if (pulled === undefined && sinceReset > DEMO_AFTER) pull(1)
      if (pulled !== undefined) sincePulled += delta
      if (!hasFailed && sincePulled > FAIL_AFTER) {
        hasFailed = true
        onFail()
      }
      if (sincePulled > RESET_AFTER) reset()
      for (rest += delta; rest > STEP; rest -= STEP) step()
      draw()
    },
  }
}
