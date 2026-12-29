// What each part of the plaque means, in 3D above it. A scene draws itself on each frame, in
// millimeters: x to the right, y to the top of the plaque, z up from the metal.
// Facts: Sagan, Sagan & Drake, "A Message from Earth", Science, 1972.

import { DISH_DEPTH } from './meshes.js'
import { GLASS, PLANET, RING, STARS, SUN } from './stage.js'
import { add, clamp, frameAlong, mix, mixPoints, normalize, scale, smooth } from './vector.js'

const TAU = 2 * Math.PI
const HYDROGEN_PERIOD = 0.70402418e-9 // seconds, of the hyperfine transition

const WHITE = [0.86, 0.86, 0.84]
const STEEL = [0.7, 0.71, 0.74]
const FOIL = [0.95, 0.62, 0.22]
const BLACK = [0.03, 0.03, 0.035]
const BLUE = [0.16, 0.74, 1.05]
const AMBER = [1.5, 0.7, 0.18]
const LINE = [1.5, 1.15, 0.62]

const range = (count) => Array.from({ length: count }, (_, i) => i)
const spaced = (number) => String(number).replace(/\B(?=(\d{3})+$)/g, ' ')
const up = ([x, y], z) => [x, y, z]
// Repeats from 0 to 1, from the same number each time
const random = (i, k = 0) => {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453
  return v - Math.floor(v)
}

// A cone on a stick
function drawArrow(stage, a, b, radius, color, options) {
  const neck = mixPoints(a, b, 0.6)
  stage.tube(a, neck, radius, color, options)
  stage.tube(neck, b, radius * 2.6, color, { ...options, name: 'cone' })
}

// The rays of a star on a photo
function drawFlare({ stage, right, up }, center, size, color, strength) {
  const ray = (direction, length) => {
    // Thinner and thinner
    for (const part of [0.3, 0.45, 0.6, 0.75, 0.9, 1]) {
      const end = scale(direction, length * part)
      const radius = size * 0.045 * (1.15 - part)
      stage.light(add(center, scale(end, -1)), radius, color, strength, add(center, end))
    }
  }
  ray(right, size)
  ray(up, size)
  for (const side of [-1, 1]) ray(normalize(add(right, scale(up, side))), size * 0.45)
}

// Hydrogen: the electron of an atom flips, and the wave makes the one of the other atom flip too

const CYCLE = 5 // seconds
const FLIP = 0.12 // when, in a cycle
const ARRIVAL = 0.62

function drawAtom(s, center, radius, turn, excited, delay) {
  const { stage } = s
  const grow = s.rise(delay)
  if (grow < 0.01) return
  const r = radius * grow
  stage.sphere(center, r * 0.2, [0.85, 0.12, 0.06], { gloss: 0.8, axes: frameAlong([0, 0, 1]) })
  const spin = (at, angle, size, color, options) => {
    const direction = [Math.sin(angle), 0, Math.cos(angle)]
    drawArrow(
      stage,
      add(at, scale(direction, -size)),
      add(at, scale(direction, size)),
      size * 0.09,
      color,
      options,
    )
  }
  spin(center, 0, r * 0.42, [0.9, 0.5, 0.35], { metal: 0.6, gloss: 0.7 })

  const angle = s.time * 1.1 + center[0]
  const electron = add(center, [
    Math.cos(angle) * r,
    Math.sin(angle) * r * 0.96,
    Math.sin(angle) * r * 0.28,
  ])
  const orbit = range(65).map((i) => {
    const a = (i / 64) * TAU
    return add(center, [Math.cos(a) * r, Math.sin(a) * r * 0.96, Math.sin(a) * r * 0.28])
  })
  stage.path(orbit, 0.07, BLUE, 0.55)
  stage.sphere(electron, r * 0.12, [0.1, 0.3, 0.9], { gloss: 0.8, glow: 0.4 + excited })
  spin(electron, turn, r * 0.3, [0.35, 0.6, 1], { gloss: 0.6, glow: 0.25 + excited })
  stage.light(electron, r * (0.5 + excited * 0.7), BLUE, 0.5 + excited)
  stage.sphere(center, r * 1.08, [0.35, 0.55, 0.9], { kind: GLASS, glow: grow * 0.8 })
  return electron
}

const hydrogen = {
  id: 'hydrogen',
  title: 'Hydrogen',
  text: 'Two atoms of hydrogen, the most common one in the universe. When its electron flips over, it sends out a radio wave: 21 cm long, 0.7 nanoseconds. All the other numbers count in this unit.',
  parts: ['hydrogen'],
  area: [520, 110, 1140, 380],
  view: { x: 830, y: 230, z: 9, width: 58, height: 34, pitch: 60, yaw: -14 },
  draw(s) {
    const z = 12
    const centers = [up(s.place([636, 260]), z), up(s.place([1025, 260]), z)]
    const time = Math.max(0, s.time - 1.4)
    const phase = (time / CYCLE) % 1
    const turnsRight = Math.floor(time / CYCLE) % 2 === 0 // the wave goes one way, then back
    const [from, to] = turnsRight ? [0, 1] : [1, 0]
    // The atoms of the plaque: one has both spins up, the other has its electron upside down
    const flipped = [0, 0]
    flipped[from] = smooth((phase - FLIP) / 0.08)
    flipped[to] = 1 - smooth((phase - ARRIVAL) / 0.08)
    const bump = (at) => (time ? Math.exp(-(((phase - at) * 16) ** 2)) : 0)
    const excited = [0, 0]
    excited[from] = bump(FLIP + 0.04)
    excited[to] = bump(ARRIVAL + 0.04)
    const electrons = centers.map((center, i) =>
      drawAtom(s, center, 6.4, flipped[i] * Math.PI, excited[i], i * 0.25),
    )

    // The wave: a packet that travels between them
    const travel = (phase - FLIP - 0.04) / (ARRIVAL - FLIP)
    if (time && travel > 0 && travel < 1.05) {
      const direction = turnsRight ? 1 : -1
      const [a, b] = [centers[from][0] + direction * 3, centers[to][0] - direction * 3]
      const middle = mix(a, b, travel)
      const points = range(90).map((i) => {
        const x = mix(-9, 9, i / 89)
        const strength =
          Math.exp(-((x / 4.6) ** 2)) * smooth(travel * 6) * smooth((1.05 - travel) * 6)
        const at = middle + x
        return [at, centers[0][1], z + Math.sin((x / 4.2) * TAU) * 3.4 * strength]
      })
      s.stage.path(points, 0.16, AMBER, 0.95)
      for (let i = 4; i < 90; i += 4) s.stage.light(points[i - 4], 1.6, AMBER, 0.35, points[i])
    }

    const label = s.rise(1)
    s.stage.label('Proton', add(centers[0], [0, 0, -1.5]), { alpha: label, below: true })
    if (electrons[1]) s.stage.label('Electron', add(electrons[1], [0, 0, 2.6]), { alpha: label })
    const between = mixPoints(...centers, 0.5)
    s.stage.label('21 cm', add(between, [0, 0, 7]), {
      detail: '0.7 nanoseconds',
      alpha: s.rise(1.6),
    })
  },
}

// Pulsars. The angles and the lengths are those of the plaque, and the numbers what it says, as read
// by Wm. Robert Johnston, https://johnstonsarchive.net/astro/pulsarmap.html. The plaque is flat: the
// height comes from the name, which is where the pulsar is in the sky.

const PULSARS = [
  ['1642-03', 16, 609, 550675372],
  ['1929+10', 47.4, 471, 321746104],
  ['1933+16', 52.1, 1207, 509549854],
  ['2016+28', 69, 490, 792520205],
  ['2217+47', 98.4, 681, 764842161],
  ['0329+54', 145, 521, 1014906390],
  ['0525+22', 182.8, 712, 5320116676],
  ['0531+21', 185.2, 782, 47057538],
  ['0823+26', 197.6, 472, 753751947],
  ['0950+08', 229.5, 430, 359455043],
  ['0833-45', 264.6, 704, 126726823],
  ['1240-64', 301.4, 1125, 551117432],
  ['1451-68', 310.5, 436, 374101871],
  ['1727-47', 342.8, 1033, 1178486506],
].map(([name, angle, length, ticks], i) => ({
  name,
  direction: [Math.cos((angle / 360) * TAU), Math.sin((angle / 360) * TAU)],
  length,
  slope: Math.tan(getLatitude(name)),
  period: ticks * HYDROGEN_PERIOD,
  axis: normalize([random(i, 1) - 0.5, random(i, 2) - 0.5, 0.9]),
}))
const SLOWEST_FLASH = 0.5 // seconds. Faster ones are slowed down, they would flicker
const SUN_PLACE = [868, 1210]

// Above the plane of the galaxy, in radians. The name of a pulsar is its right ascension, in hours
// and minutes, then its declination, in degrees.
function getLatitude(name) {
  const radians = (degrees) => (degrees / 360) * TAU
  const ascension = radians((Number(name.slice(0, 2)) + Number(name.slice(2, 4)) / 60) * 15)
  const declination = radians(Number(name.slice(4)))
  const [poleAscension, poleDeclination] = [radians(192.25), radians(27.4)]
  return Math.asin(
    Math.sin(declination) * Math.sin(poleDeclination) +
      Math.cos(declination) * Math.cos(poleDeclination) * Math.cos(ascension - poleAscension),
  )
}

const pulsars = {
  id: 'pulsars',
  title: 'Pulsar map',
  text: 'A map to find us. The lines go from the Sun to 14 pulsars, dead stars that turn like lighthouses, and to the center of the galaxy. The rhythm of each one is written on its line, in binary.',
  parts: ['pulsars'],
  area: [80, 380, 1520, 1950],
  view: { x: 1560, y: 1180, z: 16, width: 212, height: 100, pitch: 56, yaw: -10 },
  draw(s) {
    const { stage } = s
    const z = 27
    const ground = s.place(SUN_PLACE)
    const sun = up(ground, z * s.rise(0))
    stage.sphere(sun, 2.4 * s.rise(0), WHITE, { kind: SUN })
    stage.light(sun, 11 * s.rise(0), AMBER, 0.8)
    drawFlare(s, sun, 14 * s.rise(0), AMBER, 0.7)

    const stars = PULSARS.map((pulsar, i) => {
      const reach = pulsar.length * s.scale * s.rise(0.25 + i * 0.07)
      const [dx, dy] = pulsar.direction
      return add(sun, [dx * reach, dy * reach, pulsar.slope * reach])
    })
    const picked = s.pick(stars, 1.8)
    PULSARS.forEach(({ name, period, axis, direction, length }, i) => {
      const star = stars[i]
      const grow = s.rise(0.25 + i * 0.07)
      if (grow < 0.02) return
      const isPicked = i === picked
      stage.line(sun, star, isPicked ? 0.22 : 0.12, isPicked ? AMBER : [0.9, 0.85, 0.75], 0.9)
      if (isPicked) stage.light(sun, 1.6, AMBER, 0.5, star)
      // Where it is on the plaque
      const end = add(ground, scale(direction, length * s.scale))
      stage.line(up(end, 0.1), star, 0.05, [0.7, 0.75, 0.9], 0.35 * grow)

      // Its two beams
      const turn = (s.time / Math.max(period, SLOWEST_FLASH)) * TAU
      const [x, y, along] = frameAlong(axis)
      const beam = normalize(
        add(scale(x, Math.cos(turn)), scale(y, Math.sin(turn)), scale(along, 0.45)),
      )
      const size = (isPicked ? 1.5 : 1) * grow
      const toEye = Math.abs(beam[0] * s.toEye[0] + beam[1] * s.toEye[1] + beam[2] * s.toEye[2])
      const flash = toEye ** 8
      stage.sphere(star, 0.85 * size, [0.55, 0.75, 1], { glow: 0.6 + flash })
      stage.light(star, (3 + flash * 5) * size, BLUE, 0.7 + flash)
      for (const side of [-1, 1])
        for (const part of [0.35, 0.65, 1])
          stage.light(
            star,
            1.1 * size * part,
            BLUE,
            0.55,
            add(star, scale(beam, side * 8 * size * part)),
          )
      if (isPicked)
        stage.label(`Pulsar ${name}`, add(star, [0, 0, 2.5]), {
          detail: `turns in ${period.toFixed(3)} s`,
          alpha: s.rise(1.5),
        })
    })
    stage.label('Sun', add(sun, [0, 0, -2.6]), { alpha: s.rise(0.6), below: true })

    // The 15th line
    const grow = s.rise(0.9)
    const center = add(up(s.place([2790, SUN_PLACE[1]]), z), [0, 0, 0])
    stage.line(sun, mixPoints(sun, center, grow), 0.12, [0.9, 0.85, 0.75], 0.9)
    const swirl = s.rise(1.3)
    if (swirl < 0.02) return
    stage.light(center, 9 * swirl, AMBER, 1)
    drawFlare(s, center, 16 * swirl, AMBER, 0.6)
    for (const i of range(520)) {
      const away = random(i, 3) ** 0.8
      const arm = (i % 4) / 4
      const angle =
        arm * TAU + away * 5.2 - s.time * 0.12 + (random(i, 5) - 0.5) * (0.35 + 0.5 * (1 - away))
      const r = (1 + away * 23) * swirl
      const color = away < 0.3 ? AMBER : [0.55, 0.7, 1.2]
      const height = (random(i, 7) - 0.5) * 3 * (1 - away)
      stage.light(
        add(center, [Math.cos(angle) * r, Math.sin(angle) * r, height]),
        0.5 + random(i, 9) * 0.9,
        color,
        0.75,
      )
    }
    stage.label('Center of the galaxy', add(center, [0, 0, s.isNarrow ? -9 : 15]), {
      alpha: s.rise(1.8),
      below: s.isNarrow,
    })
  },
}

// Spacecraft. z of the axes is where the dish looks. Sizes in meters, about.

function drawCraft(stage, origin, axes, size) {
  const at = (x, y, z) => add(origin, ...[x, y, z].map((v, i) => scale(axes[i], v * size)))
  const tube = (a, b, radius, color, options) =>
    stage.tube(at(...a), at(...b), radius * size, color, options)
  const [x, y, z] = axes

  // The dish and what stands in front of it
  const depth = 1.37 * size
  stage.mesh('dish', [scale(x, depth), scale(y, depth), scale(z, depth)], at(0, 0, 0), WHITE, {
    gloss: 0.35,
  })
  const rim = 1.37 * DISH_DEPTH
  for (const i of range(48)) {
    const [a, b] = [i, i + 1].map((k) => [
      Math.cos((k / 48) * TAU) * 1.37,
      Math.sin((k / 48) * TAU) * 1.37,
      rim,
    ])
    tube(a, b, 0.018, STEEL, { metal: 0.6 })
  }
  for (const i of range(3)) {
    const angle = (i / 3) * TAU + 0.5
    tube([Math.cos(angle) * 1.2, Math.sin(angle) * 1.2, rim * 0.8], [0, 0, 1.25], 0.018, STEEL, {
      metal: 0.7,
    })
  }
  tube([0, 0, 1.12], [0, 0, 1.42], 0.1, FOIL, { metal: 0.8, gloss: 0.7 })
  tube([0, 0, 1.12], [0, 0, 0.98], 0.13, WHITE, { name: 'cone' })

  // The body, wrapped in gold
  tube([0, 0, -0.42], [0, 0, -0.04], 0.71, FOIL, { name: 'prism', metal: 0.9, gloss: 0.55 })
  tube([0.62, 0.35, -0.4], [0.62, 0.35, -0.06], 0.36, FOIL, {
    name: 'prism',
    metal: 0.9,
    gloss: 0.55,
  })
  tube([0, 0, -0.42], [0, 0, -0.62], 0.32, STEEL, { metal: 0.9, gloss: 0.6 })
  tube([0, 0, -0.62], [0, 0, -0.95], 0.03, WHITE)

  // Two booms with the generators, one with the magnetometer
  const boom = (angle, length) => {
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    return (reach, z = -0.22) => [c * reach * length, s * reach * length, z]
  }
  for (const angle of [TAU / 3 + Math.PI / 6, (2 * TAU) / 3 + Math.PI / 6]) {
    const to = boom(angle, 3)
    for (const side of [-0.09, 0.09])
      tube(to(0.2, -0.22 + side), to(0.82, -0.22 + side), 0.016, STEEL, { metal: 0.8 })
    for (const [start, end] of [
      [0.8, 0.94],
      [0.97, 1.11],
    ]) {
      tube(to(start), to(end), 0.13, BLACK, { gloss: 0.5 })
      for (const turn of [0, TAU / 6]) {
        const [a, b] = [to(start), to(end)]
        const [side, other] = frameAlong([b[0] - a[0], b[1] - a[1], 0], turn)
        for (const v of [side, other])
          tube(
            add(mixPoints(a, b, 0.5), scale(v, -0.27)),
            add(mixPoints(a, b, 0.5), scale(v, 0.27)),
            0.045,
            BLACK,
            { gloss: 0.5 },
          )
      }
    }
  }
  const to = boom(Math.PI / 6, 5.2)
  tube(to(0.12), to(1), 0.014, STEEL, { metal: 0.8 })
  tube(to(1), to(1.05), 0.07, WHITE)
  // Where the plaque is, on the struts of the antenna
  tube([-0.52, -0.52, -0.36], [-0.56, -0.56, -0.36], 0.1, FOIL, {
    name: 'prism',
    metal: 1,
    gloss: 0.9,
  })
  return {
    dish: at(0, 0, rim),
    generator: at(...boom(TAU / 3 + Math.PI / 6, 3)(0.95)),
    magnetometer: at(...to(1)),
    feed: at(0, 0, 1.42),
  }
}

const spacecraft = {
  id: 'spacecraft',
  title: 'Spacecraft',
  text: 'Pioneer 10, drawn behind the two figures at the same scale, to show how tall they are. It left on March 2, 1972, the first craft fast enough to escape the Solar System.',
  parts: ['spacecraft'],
  area: [1500, 20, 1840, 1900],
  view: { x: 1840, y: 1010, z: 34, width: 124, height: 92, pitch: 66, yaw: -16 },
  draw(s) {
    const { stage } = s
    const grow = s.rise(0)
    if (grow < 0.02) return
    const origin = up(s.place([1840, 1010]), 6 + 32 * grow + Math.sin(s.time * 0.8) * 0.8)
    const direction = normalize([0.62, -0.5, 0.5 + Math.sin(s.time * 0.5) * 0.04])
    // It turns around its antenna to stay stable
    const axes = frameAlong(direction, s.time * 0.35 + (1 - grow) * 2)
    const points = drawCraft(stage, origin, axes, 13 * grow)

    // Its radio
    const [x, y] = axes
    for (const i of range(4)) {
      const age = (s.time * 0.35 + i / 4) % 1
      const center = add(points.feed, scale(direction, age * 46))
      const r = 3 + age * 15
      const ring = range(49).map((k) =>
        add(center, scale(x, Math.cos((k / 48) * TAU) * r), scale(y, Math.sin((k / 48) * TAU) * r)),
      )
      stage.path(ring, 0.12, BLUE, (1 - age) * smooth(age * 6) * s.rise(0.8))
    }
    const alpha = s.rise(1)
    stage.label('Dish antenna', add(points.dish, [0, 0, 20]), {
      detail: '2.74 m wide',
      alpha,
    })
    stage.label('Nuclear generators', points.generator, { alpha })
    stage.label('Magnetometer', points.magnetometer, { alpha })
  },
}

// Man and woman, standing up from their drawing: silhouettes open on the stars that we are made of,
// with all the lines of the engraving in light

const FEET = { man: [2130, 1822], woman: [2630, 1822] }
const HAND = {
  x: 1905,
  y: 850,
  length: 130,
  // On the left of the shoulder, then of the head
  isPart: (x, y) => x < Math.min(1940 + Math.max(780 - y, 0) * 0.9, 2010),
}
// holes are points between the arms and the body, sky is the seed of the stars inside
export const FIGURES = {
  man: { feet: FEET.man, holes: [[2243, 1060]], hand: HAND, sky: 5 },
  woman: {
    feet: FEET.woman,
    holes: [
      [2518, 1030],
      [2692, 1060],
    ],
    sky: 48,
  },
}

function drawFigure(s, name, feet, stand, bend = 0) {
  const { stage } = s
  const { lines, pivot } = s.figures[name]
  const [c, d] = [Math.cos((stand * Math.PI) / 2), Math.sin((stand * Math.PI) / 2)]
  const k = s.scale
  const axes = [
    [k, 0, 0],
    [0, k * c, k * d],
    [0, -k * d, k * c],
  ]
  const origin = up(feet, 0.4)
  stage.mesh(name, axes, origin, [FIGURES[name].sky, 0, 0], { kind: STARS, bend, pivot })
  const place = ([x, y, z, weight]) => {
    if (weight) {
      const [dx, dy] = [x - pivot[0], y - pivot[1]]
      const [cos, sin] = [Math.cos(bend * weight), Math.sin(bend * weight)]
      x = pivot[0] + dx * cos - dy * sin
      y = pivot[1] + dx * sin + dy * cos
    }
    return add(origin, scale(axes[0], x), scale(axes[1], y), scale(axes[2], z))
  }
  // On both faces
  for (const side of [1, -1])
    for (const [a, b] of lines) {
      const [from, to] = [a, b].map(([x, y, z, weight]) => place([x, y, (z + 1.5) * side, weight]))
      stage.line(from, to, 0.15, LINE)
    }
  return (x, y, z = 0) => place([x - FEET[name][0], FEET[name][1] - y, z, 0])
}

const people = {
  id: 'people',
  title: 'Man and woman',
  text: 'Who made the plaque, drawn by Linda Salzman Sagan. The carbon and the oxygen in our bodies were made in stars. The raised hand is a sign of good will. It also shows a thumb, and how an arm moves.',
  parts: ['man', 'woman'],
  area: [1840, 530, 2880, 1840],
  view: { x: 2370, y: 1700, z: 42, width: 108, height: 104, pitch: 60, yaw: -12 },
  draw(s) {
    // The hand follows the pointer, else it waves
    const goal = s.pointer ? clamp((s.pointer[0] - 0.3) * -3, -1, 1) : Math.sin(s.time * 3.6)
    s.memory.hand = mix(s.memory.hand ?? 0, goal * 0.32, 1 - Math.exp(-s.delta * 9))
    const [man, woman] = [s.rise(0), s.rise(0.25)]
    const onMan = drawFigure(s, 'man', s.place(FEET.man), man, s.memory.hand * man)
    const onWoman = drawFigure(s, 'woman', s.place(FEET.woman), woman)
    const alpha = s.rise(1.1)
    s.stage.label('Good will', onMan(1905, 540), { alpha })
    s.stage.label('Woman', onWoman(2630, 590), { alpha, detail: '1.68 m' })
  },
}

// The number 8

const height = {
  id: 'height',
  title: 'The number 8',
  text: 'Next to the woman, between two marks, the plaque says I - - -. This is 1000 in binary: 8. She is 8 waves of hydrogen tall, 8 × 21 cm = 1.68 m.',
  parts: ['height'],
  area: [2890, 600, 3060, 1860],
  view: { x: 2700, y: 1760, z: 40, width: 92, height: 98, pitch: 76, yaw: -8 },
  draw(s) {
    const { stage } = s
    const stand = s.rise(0)
    const onWoman = drawFigure(s, 'woman', s.place(FEET.woman), stand)
    const tall = onWoman(2630, 640)[2] - 0.4
    const [x, y] = s.place([2900, 1822])
    const count = clamp((s.time - 1) / 0.3, 0, 8) * stand
    const point = (i) => [x + Math.sin((i - s.time * 0.7) * TAU) * 2.6, y, 0.4 + (i / 8) * tall]
    const points = range(Math.floor(count * 24) + 1).map((i) => point(i / 24))
    stage.path(points, 0.24, AMBER, 1)
    for (let i = 4; i < points.length; i += 4) stage.light(points[i - 4], 2, AMBER, 0.35, points[i])

    // The marks of the plaque, as tall as her
    for (const [i, z] of [
      [0, 0.4],
      [1, tall + 0.4],
    ])
      stage.tube([x - 26, y, z], [mix(x - 26, x + 13, s.rise(0.5 + i * 0.2)), y, z], 0.16, STEEL, {
        metal: 0.7,
      })
    for (const i of range(9)) {
      if (i > count) continue
      const z = 0.4 + (i / 8) * tall
      stage.line([x + 4.5, y, z], [x + 7, y, z], 0.12, [1, 0.95, 0.85])
      if (i < count - 0.5 && i < 8)
        stage.label(String(i + 1), [x + 9, y, z + tall / 16], { centered: true })
    }
    // I - - -
    const alpha = s.rise(3.4)
    for (const i of range(4)) {
      const at = [x + 19 + i * 4.2, y, tall * 0.62]
      const span = i ? [1.3 * alpha, 0, 0] : [0, 0, 2.6 * alpha]
      stage.tube(add(at, scale(span, -1)), add(at, span), 0.42, FOIL, {
        metal: 1,
        gloss: 0.8,
        glow: 0.45,
      })
    }
    stage.label('= 8', [x + 25.5, y, tall * 0.62 - 4.5], {
      alpha,
      below: true,
      detail: '8 × 21 cm = 1.68 m',
    })
  },
}

// Solar system. The numbers are the ones of the plaque, in tenths of the orbit of Mercury. The sizes
// are not to scale.

const PLANETS = [
  ['Mercury', 10, 545, 2251, 1.5, 0, 6],
  ['Venus', 19, 767, 2254, 2.5, 3, 9],
  ['Earth', 26, 989, 2254, 2.6, 23, 3],
  ['Mars', 39, 1210, 2255, 1.9, 25, 3],
  ['Jupiter', 134, 1415, 2257, 5.4, 3, 2.4],
  ['Saturn', 247, 1639, 2258, 4.1, 27, 2.4],
  ['Uranus', 495, 1864, 2257, 3.4, 98, 3],
  ['Neptune', 780, 2089, 2258, 3.3, 28, 3],
  ['Pluto', 1020, 2313, 2259, 1.2, 60, 6],
].map(([name, distance, x, y, radius, tilt, day]) => ({
  name,
  distance,
  x,
  y,
  radius,
  axis: [Math.sin((tilt / 360) * TAU), 0, Math.cos((tilt / 360) * TAU)],
  day,
}))
const MERCURY_ORBIT = 57.9 // millions of km
const FLIGHT = 9 // seconds

const planets = {
  id: 'planets',
  title: 'Solar System',
  text: 'The Sun and its nine planets, as they were counted in 1972. The binary numbers are their distances to the Sun. The probe leaves the Earth, passes Jupiter, and goes out.',
  parts: ['planets', 'path', 'probe'],
  area: [90, 1930, 2420, 2340],
  view: { x: 1230, y: 2180, z: 9, width: 152, height: 62, pitch: 62, yaw: -9 },
  draw(s) {
    const { stage } = s
    const z = 11
    const sunGrow = s.rise(0)
    const sun = up(s.place([223, 2213]), z * sunGrow)
    stage.sphere(sun, 7.2 * sunGrow, WHITE, {
      kind: SUN,
      axes: frameAlong([0.1, 0, 1], s.time * 0.1),
    })
    stage.light(sun, 17 * sunGrow, AMBER, 0.75)
    drawFlare(s, sun, 25 * sunGrow, AMBER, 0.45)
    stage.label('Sun', add(sun, [0, 0, 7.6]), { alpha: s.rise(0.6) })

    const places = PLANETS.map(({ x, y }, i) => up(s.place([x, y]), z * s.rise(0.12 + i * 0.09)))
    const picked = s.pick(places, 2.4)
    // The numbers of a planet need the room of its neighbours
    const isCrowded = (i) => s.isNarrow || (picked >= 0 && Math.abs(i - picked) === 1)
    PLANETS.forEach(({ name, distance, radius, axis, day }, i) => {
      const grow = s.rise(0.12 + i * 0.09)
      if (grow < 0.02) return
      const isPicked = i === picked
      const key = `planet${i}`
      s.memory[key] = mix(s.memory[key] ?? 1, isPicked ? 1.25 : 1, 1 - Math.exp(-s.delta * 8))
      const size = radius * grow * s.memory[key]
      const axes = frameAlong(axis, (s.time / day) * TAU * 0.5)
      stage.sphere(places[i], size, WHITE, { kind: PLANET + i, axes })
      if (name === 'Saturn')
        stage.mesh(
          'ring',
          axes.map((v) => scale(v, size)),
          places[i],
          WHITE,
          { kind: RING },
        )
      stage.label(name, add(places[i], [0, 0, size + 0.8]), {
        alpha: isPicked || !isCrowded(i) ? s.rise(0.8 + i * 0.09) : 0,
        detail: isPicked
          ? `${distance} on the plaque, ${spaced(Math.round((distance / 10) * MERCURY_ORBIT))} million km`
          : '',
      })
      if (isPicked) {
        const bright = s.rise(1.4)
        const from = add(sun, [7.4, 0, 0])
        stage.line(from, places[i], 0.1, AMBER, 0.8 * bright)
      }
    })

    // The engraved path of the probe, which rises above Jupiter
    const { path } = s.drawing
    const count = path.findIndex(([, ay], i) => i > 20 && ay < 2090) // without the arrow
    const at = (t) => {
      const i = clamp(Math.floor(t * (count - 1)), 0, count - 1)
      const lift = 9 * smooth(t * 1.6) + 13 * smooth((t - 0.45) / 0.55)
      return up(s.place(path[i]), z + lift)
    }
    const flight = ((s.time - 1.6) % FLIGHT) / FLIGHT
    if (s.time < 1.6) return
    const progress = smooth(flight / 0.85)
    const fade = 1 - smooth((flight - 0.92) / 0.08)
    const trail = range(61).map((i) => at((i / 60) * progress))
    stage.path(trail, 0.13, BLUE, 0.9 * fade)
    for (let i = 3; i <= 60; i += 3) stage.light(trail[i - 3], 1.2, BLUE, 0.4 * fade, trail[i])
    const probe = at(progress)
    // The antenna looks at the Earth
    const back = normalize(add(places[2], scale(probe, -1)))
    const facing = Math.hypot(...back) > 0.5 ? back : [-1, 0, 0]
    drawCraft(stage, probe, frameAlong(facing, s.time), 1.5 * fade * smooth(flight * 12))
    stage.label('Pioneer 10', add(probe, [0, 0, 4]), { alpha: fade * smooth((flight - 0.5) * 12) })
  },
}

export const SCENES = [hydrogen, pulsars, spacecraft, people, height, planets]

// The scene that a point of plaque.svg opens, or -1
export const findScene = ([x, y]) =>
  SCENES.findIndex(
    ({ area: [left, top, right, bottom] }) => x > left && y > top && x < right && y < bottom,
  )
