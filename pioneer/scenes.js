// What each part of the plaque says. A scene is a list of texts, and a drawing that goes with them.
// parts are the groups of plaque.svg that open it, inside of area: left, top, right, bottom. focus is
// where the camera goes, in the units of plaque.svg too.
// s.since(i) is the time since text i appeared, below 0 before that. Drawings live between y = -48
// and 96, the text goes below. Facts: Sagan, Sagan & Drake, "A Message from Earth", Science, 1972.

import { clamp01, mix, smooth } from './pen.js'

const TAU = 2 * Math.PI
const HYDROGEN_PERIOD = 0.70402418e-9 // seconds, of the hyperfine transition

const range = (count) => Array.from({ length: count }, (_, i) => i)
const wave = (from, to, step, height) =>
  range(Math.ceil((to - from) / step) + 1).map((i) => {
    const x = Math.min(from + i * step, to)
    return [x, height(x)]
  })
// Puts a point of plaque.svg in a scene
const placer =
  (centerX, centerY, scale, x = 0, y = 0) =>
  ([px, py]) => [x + (px - centerX) * scale, y + (centerY - py) * scale]
const spaced = (number) => String(number).replace(/\B(?=(\d{3})+$)/g, ' ')

// Hydrogen

const FLIP_EVERY = 4.2

function drawAtom(pen, [x, y], radius, angle, options, hot = 0) {
  pen.circle([x, y], radius, options)
  // As on the plaque: a line and a dot at one end for each spin
  const spin = (cx, cy, turn, extra) => {
    const [dx, dy] = [Math.sin(turn), Math.cos(turn)]
    const length = radius * 0.24
    pen.line(
      [
        [cx - dx * length, cy - dy * length],
        [cx + dx * length, cy + dy * length],
      ],
      extra,
    )
    pen.dot([cx + dx * length, cy + dy * length], radius * 0.045 + 0.4, extra)
  }
  const late = { ...options, at: (options.at ?? 0) + 0.7, for: 0.3 }
  spin(x, y - radius * 0.02, 0, late)
  spin(x, y + radius, angle, { ...late, hot })
}

const hydrogen = {
  id: 'hydrogen',
  parts: ['hydrogen'],
  title: 'Hydrogen',
  area: [520, 110, 1140, 380],
  focus: [830, 260],
  steps: [
    'Hydrogen: one proton, one electron. It is the most common atom in the universe.',
    'Both particles spin. Now and then, the electron flips over.',
    'Each flip sends out a radio wave, always the same one: 21 cm long, 0.7 billionths of a second.',
    'The mark between the two atoms is the digit 1. This length, or this time, is the unit that measures the rest.',
  ],
  draw(pen, s) {
    const t = s.since(0)
    const flipping = s.since(1)
    const waving = s.since(2)
    const both = s.since(3)
    const pair = smooth(both / 1.2)
    const x = mix(mix(0, -88, smooth(waving / 1)), -58, pair)
    const radius = mix(38, 34, pair)
    const center = [x, 22]

    // The pointer near the electron makes it flip, else it does by itself
    const phase = flipping > 0 ? (flipping - 0.8) / FLIP_EVERY : -1
    const turns = Math.max(0, Math.floor(phase) + smooth((phase % 1) * 5))
    const pushed =
      s.pointer && flipping > 0
        ? smooth(1 - Math.hypot(s.pointer[0] - x, s.pointer[1] - 60) / 30)
        : 0
    const angle = both >= 0 ? Math.PI : (turns + pushed) * Math.PI
    const isFlipping = phase > 0 && phase % 1 < 0.35
    drawAtom(pen, center, radius, angle, { t, at: 0.1, for: 1.2 }, isFlipping || pushed ? 1 : 0)

    const labels = { t, for: 0.5, gone: smooth(waving / 0.4) }
    pen.text('PROTON', [x + 6, 17], 5, { ...labels, at: 1.2 })
    pen.text('ELECTRON', [x + 11, 63], 5, { ...labels, at: 1.5 })

    // The wave leaves the electron after each flip
    if (waving >= 0) {
      const start = center[0] + radius + 6
      const travelled = waving * 46
      const gone = smooth(both / 0.5)
      const end = Math.min(145, start + travelled)
      const swing = (x) => 22 + 17 * Math.sin(((x - start - travelled) / 58) * TAU)
      pen.line(wave(start, end, 2, swing), { gone, hot: 0.8 })
      const crest = start + 58
      const size = { t: waving, for: 0.5, gone }
      pen.lines(
        [
          [
            [start, -4],
            [start, -14],
          ],
          [
            [start, -9],
            [crest, -9],
          ],
          [
            [crest, -4],
            [crest, -14],
          ],
        ],
        { ...size, at: 2.2 },
      )
      pen.text('21 CM', [(start + crest) / 2, -22], 7, { ...size, at: 2.6, align: 'center' })
      pen.text('0.7 NANOSECONDS', [(start + crest) / 2, 48], 5, { ...size, at: 3, align: 'center' })
    }

    if (both >= 0) {
      drawAtom(pen, [58, 22], radius, 0, { t: both, at: 0.6, for: 1 })
      pen.line(
        [
          [-20, 22],
          [20, 22],
        ],
        { t: both, at: 1.6, for: 0.4 },
      )
      const beat = 0.5 + 0.5 * Math.cos(both * 3)
      pen.line(
        [
          [0, 17],
          [0, 5],
        ],
        { t: both, at: 2, for: 0.3, hot: beat, width: 0.9 },
      )
      pen.text('1 = 21 CM', [0, -14], 6, { t: both, at: 2.4, for: 0.5, align: 'center' })
      pen.text('OR 0.7 NS', [0, -25], 6, { t: both, at: 2.9, for: 0.5, align: 'center' })
    }
  },
}

// Pulsars. The angle and the length of the lines are those of the plaque, the numbers are what it
// says, as read by Wm. Robert Johnston, https://johnstonsarchive.net/astro/pulsarmap.html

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
].map(([name, angle, length, ticks]) => ({
  name,
  angle: (angle / 360) * TAU,
  length: length * 0.066,
  digits: ticks.toString(2),
  ticks,
  period: ticks * HYDROGEN_PERIOD,
}))
const SLOWEST_FLASH = 0.5 // seconds. Faster ones are slowed down, they would flicker

function drawPulsar(pen, { digits, angle, length }, [x, y], options) {
  const at = (r) => [x + Math.cos(angle) * r, y + Math.sin(angle) * r]
  const size = Math.min(1.15, (length * 0.85) / digits.length)
  const start = length - digits.length * size
  pen.line([at(2), at(start - 1.5)], options)
  pen.binary(digits, at(start), size, { ...options, angle, width: 0.32 })
}

// A star that turns, with its two beams
function drawLighthouse(pen, [x, y], turn, options) {
  pen.circle([x, y], 7, options)
  const width = Math.cos(turn)
  for (const side of [1, -1])
    for (const edge of [-0.16, 0.16]) {
      const along = (r) => [x + side * r * width * 0.92, y + side * r * 0.4 + side * edge * r]
      pen.line([along(9), along(44)], { ...options, hot: Math.abs(width) ** 6 })
    }
}

const pulsars = {
  id: 'pulsars',
  parts: ['pulsars'],
  title: 'Pulsar map',
  area: [80, 380, 1520, 1950],
  focus: [865, 1210],
  scale: 0.36,
  steps: [
    'This is a map. The lines meet at the Sun, and 14 of them point to pulsars.',
    'A pulsar is a dead star that turns like a lighthouse. Each one has its own rhythm.',
    'Along each line, its rhythm in binary: I is 1, - is 0. It counts hydrogen ticks in one turn. Move over a line.',
    'Pulsars slow down with age. The rhythms tell when the plaque left, and the crossing tells where from.',
    'The 15th line has no number. It goes to the center of the galaxy.',
  ],
  draw(pen, s) {
    const t = s.since(0)
    const lighthouse = s.since(1)
    const reading = s.since(2)
    const crossing = s.since(3)
    const galaxy = s.since(4)
    const sun = [mix(0, -62, smooth(lighthouse / 1)), 26]
    const isReading = reading > 0 && crossing < 0

    let picked = Math.floor(Math.max(0, reading) / 3.5) % PULSARS.length
    if (s.pointer && isReading) {
      const [dx, dy] = [s.pointer[0] - sun[0], s.pointer[1] - sun[1]]
      const pointed = Math.atan2(dy, dx)
      const away = ({ angle }) =>
        Math.abs(Math.atan2(Math.sin(angle - pointed), Math.cos(angle - pointed)))
      if (Math.hypot(dx, dy) < 90)
        picked = PULSARS.reduce((best, p, i) => (away(p) < away(PULSARS[best]) ? i : best), 0)
    }

    pen.dot(sun, 1.4, {
      t,
      hot: crossing > 2 && galaxy < 0 ? 0.6 + 0.4 * Math.cos(crossing * 4) : 0,
    })
    PULSARS.forEach((pulsar, i) => {
      const hot = isReading && i === picked ? 1 : 0
      if (crossing >= 0 && crossing < 3.2) {
        // Drawn again, from the pulsars back to the Sun
        const back = smooth((crossing - 0.3 - i * 0.09) / 1.2)
        const at = (r) => [sun[0] + Math.cos(pulsar.angle) * r, sun[1] + Math.sin(pulsar.angle) * r]
        pen.circle(at(pulsar.length + 3), 1.4, { hot: 1 })
        pen.line([at(pulsar.length), at(pulsar.length * (1 - back))], { hot: 1 - back })
      } else drawPulsar(pen, pulsar, sun, { t, at: 0.3 + i * 0.16, for: 0.6, hot })
    })
    if (crossing > 1.5 && galaxy < 0) {
      const ring = ((crossing - 1.5) % 2) / 2
      pen.circle(sun, 3 + ring * 16, { hot: 1 - ring, gone: ring })
    }
    pen.text('SUN', [sun[0] + 38, sun[1] - 2.5], 5, {
      t,
      at: 2.6,
      for: 0.3,
      align: 'center',
      gone: smooth(lighthouse / 0.4),
    })

    if (lighthouse >= 0 && galaxy < 0) {
      const { name, digits, ticks, period } = PULSARS[picked]
      const shown = reading >= 0 ? Math.max(period, SLOWEST_FLASH) : 1.4
      const turns = lighthouse / shown
      const place = [84, 58]
      const drawing = { t: lighthouse, at: 0.8, for: 0.8 }
      drawLighthouse(pen, place, turns * Math.PI, drawing)
      // What a radio telescope sees: a peak each time a beam goes by
      const peak = (x) => {
        const phase = turns - (140 - x) / 60
        return Math.exp(-(((phase - Math.round(phase)) * 11) ** 2))
      }
      const visible = clamp01((lighthouse - 1.4) / 0.8)
      if (visible)
        pen.line(
          wave(140 - 112 * visible, 140, 1, (x) => 14 + 15 * peak(x)),
          { hot: 0.15 },
        )
      if (isReading) {
        const since = s.pointer ? Infinity : reading % 3.5
        const panel = { t: since, for: 0.35 }
        pen.text(`PULSAR ${name}`, [28, 0], 6, panel)
        const half = Math.ceil(digits.length / 2)
        pen.binary(digits.slice(0, half), [29, -10], 6, { ...panel, at: 0.2 })
        pen.binary(digits.slice(half), [29, -19], 6, { ...panel, at: 0.4 })
        pen.text(`= ${spaced(ticks)} TICKS`, [28, -32], 5, { ...panel, at: 0.7 })
        const slowed = period < SLOWEST_FLASH ? ' S, SLOWED HERE' : ' SECONDS'
        pen.text(`= ${period.toFixed(3)}${slowed}`, [28, -42], 5, { ...panel, at: 0.9 })
      }
      if (crossing >= 0) {
        const at = { t: crossing, for: 0.5, align: 'center' }
        pen.text('WHERE: THE CROSSING', [84, -6], 5, { ...at, at: 1.6 })
        pen.text('WHEN: THE RHYTHM', [84, -18], 5, { ...at, at: 2.2 })
      }
    }

    if (galaxy >= 0) {
      const center = [86, 26]
      const line = { t: galaxy, at: 0.2, for: 1.2, hot: 0.9 }
      pen.line(
        [
          [sun[0] + 3, sun[1]],
          [center[0] - 5, center[1]],
        ],
        line,
      )
      pen.line(
        [
          [center[0] - 5, 22],
          [center[0] - 5, 30],
        ],
        { ...line, at: 1.4, for: 0.1 },
      )
      pen.dot(center, 2.6, { t: galaxy, at: 1.4 })
      for (const arm of [0, 1, 2, 3])
        pen.line(
          range(44).map((i) => {
            const angle = (arm / 4) * TAU + i * 0.1 + galaxy * 0.12
            const r = 6 + i * 1.05
            return [center[0] + Math.cos(angle) * r, center[1] + Math.sin(angle) * r * 0.62]
          }),
          { t: galaxy, at: 1.5 + arm * 0.25, for: 1.2 },
        )
      pen.text('CENTER OF THE GALAXY', [center[0], -24], 5, {
        t: galaxy,
        at: 2.6,
        for: 0.6,
        align: 'center',
      })
    }
  },
}

// Spacecraft

// What the two figures hide on the plaque: the rim of the dish, and the legs that hold its feed
const HIDDEN = [
  [
    [-10.2, 53.8],
    [-10.2, -28],
  ],
  [
    [-17.6, -24],
    [-11, -34],
  ],
  [
    [-10.2, 46.2],
    [-2.3, 43.2],
  ],
  [
    [18, 35.7],
    [36, 28.8],
  ],
  [
    [14, 26],
    [35, 26],
  ],
  [
    [-10.2, 3.6],
    [5, 10.2],
  ],
  [
    [12, 13.2],
    [36, 23],
  ],
]

const placeCraft = placer(2240, 955, 0.066, 0, 26)

const spacecraft = {
  id: 'spacecraft',
  parts: ['spacecraft'],
  title: 'Spacecraft',
  area: [1500, 20, 1840, 1900],
  focus: [1860, 955],
  steps: [
    'Behind the two figures stands Pioneer 10 itself, in profile. The long curve is its dish antenna.',
    'The dish is 2.74 meters wide. The figures are drawn at the same scale, so the craft gives their size.',
    'It left on March 2, 1972: the first craft fast enough to escape the Solar System.',
  ],
  draw(pen, s) {
    const t = s.since(0)
    const scale = s.since(1)
    const leaving = s.since(2)
    const place = placeCraft
    const float = (p) => {
      const [px, py] = place(p)
      return [px, py + (leaving > 0 ? Math.sin(leaving * 0.9) * 1.6 * smooth(leaving / 2) : 0)]
    }
    pen.art(s.drawing.spacecraft, float, { t, at: 0.1, for: 2.4 })

    const lift = float([0, 0])[1] - place([0, 0])[1]
    for (const line of HIDDEN)
      pen.dashes(...line.map(([x, y]) => [x, y + lift]), {
        t,
        at: 2.4,
        for: 0.4,
        dash: 1.4,
        width: 0.35,
        gone: smooth(scale / 0.8) * (1 - smooth(leaving / 0.8)),
      })

    // Its radio, towards the Earth
    const calls = { gone: smooth(scale / 0.4) }
    if (t > 2.6 && scale < 0.4)
      for (const i of range(3)) {
        const age = ((t - 2.6) * 0.4 + i / 3) % 1
        pen.arc([50, 26], 10 + age * 80, -0.5, 0.5, {
          hot: 1 - age,
          gone: Math.max(calls.gone, age ** 3),
        })
      }
    pen.text('DISH ANTENNA', [-58, 78], 5, { t, at: 2.4, for: 0.4, align: 'right', ...calls })
    pen.line(
      [
        [-56, 78],
        [-28, 66],
      ],
      { t, at: 2.8, for: 0.2, ...calls },
    )

    if (scale >= 0) {
      const gone = smooth(leaving / 0.6)
      const people = { t: scale, gone, width: 0.42 }
      pen.art(s.drawing.man, place, { ...people, at: 1.6, for: 1.6 })
      pen.art(s.drawing.woman, place, { ...people, at: 2.2, for: 1.6 })
      const [top, bottom] = [place([0, 40])[1], place([0, 1868])[1]]
      const size = { t: scale, for: 0.6, gone }
      pen.lines(
        [
          [
            [-64, top],
            [-54, top],
          ],
          [
            [-59, top],
            [-59, bottom],
          ],
          [
            [-64, bottom],
            [-54, bottom],
          ],
        ],
        { ...size, at: 0.3 },
      )
      pen.text('2.74 M', [-68, 23], 7, { ...size, at: 0.9, align: 'right' })
    }

    if (leaving >= 0) {
      const speed = s.pointer ? 26 + (s.pointer[0] + 150) * 0.35 : 46
      s.memory.path = (s.memory.path ?? 0) + speed * s.delta
      for (const i of range(26)) {
        const depth = 0.4 + ((i * 0.618) % 1)
        const x = 150 - ((i * 71.3 + s.memory.path * depth) % 300)
        const y = -40 + ((i * 47.7) % 118)
        const isBehind = x > -48 && x < 55 && y > -36 && y < 88
        if (!isBehind)
          pen.line(
            [
              [x, y],
              [x + speed * 0.16 * depth, y],
            ],
            { hot: depth > 1, width: 0.25 + depth * 0.2 },
          )
      }
    }
  },
}

// Man and woman

const HAND = [1905, 790] // the wrist
const placePeople = placer(2350, 1190, 0.098, 14, 26)

const people = {
  id: 'people',
  parts: ['man', 'woman'],
  title: 'Man and woman',
  area: [1840, 530, 2880, 1840],
  focus: [2360, 1190],
  steps: [
    'A man and a woman, drawn by Linda Salzman Sagan. They show who made the plaque.',
    'The raised hand means good will. It may not be understood, but it shows the thumb and how an arm moves.',
    'They first held hands. But a stranger could have seen a single creature, so they were set apart.',
  ],
  draw(pen, s) {
    const t = s.since(0)
    const greeting = s.since(1)
    const apart = s.since(2)
    // The hand follows the pointer, else it waves
    const amount = smooth(greeting / 0.8) * (1 - smooth(apart / 0.6))
    const goal = s.pointer
      ? Math.max(-1, Math.min(1, (s.pointer[0] + 34) / 40))
      : Math.sin(greeting * 3.4)
    s.memory.hand = mix(s.memory.hand ?? 0, goal * amount * 0.34, 1 - Math.exp(-s.delta * 9))
    const wave = (point) => {
      const [x, y] = point
      if (x > 2010 || y > HAND[1] + 60) return placePeople(point)
      const angle = s.memory.hand * smooth((HAND[1] + 60 - y) / 130)
      const [dx, dy] = [x - HAND[0], y - HAND[1]]
      const [c, d] = [Math.cos(angle), Math.sin(angle)]
      return placePeople([HAND[0] + dx * c - dy * d, HAND[1] + dx * d + dy * c])
    }
    pen.art(s.drawing.man, wave, { t, at: 0.1, for: 2.6 })
    pen.art(s.drawing.woman, placePeople, { t, at: 1.2, for: 2.6 })

    if (greeting >= 0 && apart < 0.5) {
      const hand = placePeople([1905, 690])
      const options = { t: greeting, gone: smooth(apart / 0.4) }
      pen.circle(hand, 15, { ...options, at: 0.2, for: 0.7 })
      pen.line(
        [
          [hand[0] - 15, hand[1]],
          [-72, hand[1]],
        ],
        { ...options, at: 0.9, for: 0.3 },
      )
      pen.text('THUMB', [-76, hand[1] + 4], 6, { ...options, at: 1.2, for: 0.3, align: 'right' })
      pen.text('GOOD WILL', [-76, hand[1] - 9], 6, {
        ...options,
        at: 1.5,
        for: 0.4,
        align: 'right',
      })
    }

    if (apart >= 0) {
      const split = smooth((apart - 3) / 1.2)
      const outline = (x, width, options) =>
        pen.line(
          range(73).map((i) => {
            const angle = (i / 72) * TAU
            return [x + Math.cos(angle) * width, 25 + Math.sin(angle) * 68]
          }),
          options,
        )
      const left = placePeople([2130, 0])[0]
      const right = placePeople([2650, 0])[0]
      const hands = [placePeople([2270, 1230]), placePeople([2470, 1250])]
      pen.dashes(...hands, { t: apart, at: 0.2, for: 0.4, dash: 1.6, hot: 1, gone: split })
      if (apart < 3) outline(14, 58, { t: apart, at: 0.7, for: 1, hot: 0.3 })
      else {
        outline(mix(14, left, split), mix(58, 27, split), { hot: 1 - split })
        outline(mix(14, right, split), mix(58, 25, split), { hot: 1 - split })
      }
      const count = { t: apart, for: 0.4 }
      pen.text('1 CREATURE?', [82, 22], 6, { ...count, at: 1.7, gone: split })
      pen.text('2 PEOPLE', [82, 22], 6, { ...count, at: 4 })
    }
  },
}

// Height

const UNIT = 13.4 // of the scene for 21 cm

const height = {
  id: 'height',
  parts: ['height'],
  title: 'The number 8',
  area: [2890, 600, 3060, 1860],
  focus: [2975, 1230],
  steps: [
    'Between two marks, next to the woman: I - - -. In binary that is 1000, our number 8. Move to count.',
    'Eight of what? Of the hydrogen wave: 8 × 21 cm = 1.68 meters, the height of the woman.',
  ],
  draw(pen, s) {
    const counting = s.since(0)
    const measuring = s.since(1)
    const gone = smooth(measuring / 0.5)
    if (gone < 1) {
      const auto = Math.min(8, Math.max(0, Math.floor((counting - 1) / 0.55)))
      const value = s.pointer ? Math.round(clamp01((s.pointer[0] + 110) / 220) * 15) : auto
      ;[8, 4, 2, 1].forEach((weight, i) => {
        const x = -81 + i * 54
        const isOn = (value & weight) > 0
        const key = `digit${i}`
        s.memory[key] = mix(s.memory[key] ?? 0, isOn ? 1 : 0, 1 - Math.exp(-s.delta * 14))
        // The dash of the 0 stands up to become the I of the 1
        const turn = (s.memory[key] * Math.PI) / 2
        const reach = mix(13, 21, s.memory[key])
        const [dx, dy] = [Math.cos(turn) * reach, Math.sin(turn) * reach]
        pen.line(
          [
            [x - dx, 48 - dy],
            [x + dx, 48 + dy],
          ],
          {
            t: counting,
            at: 0.1 + i * 0.15,
            for: 0.3,
            width: 1.1,
            hot: isOn ? 0.9 : 0,
            gone,
          },
        )
        pen.text(String(weight), [x, 9], 7, {
          t: counting,
          at: 0.8,
          for: 0.3,
          align: 'center',
          gone,
          hot: isOn ? 0.9 : 0,
        })
      })
      pen.text(`= ${value}`, [0, -30], 20, {
        gone,
        align: 'center',
        t: counting,
        at: 0.9,
        width: 0.9,
      })
    }
    if (measuring >= 0) {
      const scale = (UNIT * 8) / 1189
      const place = placer(2650, 1829, scale, 22, -28)
      pen.art(s.drawing.woman, place, { t: measuring, at: 0.5, for: 2 })
      const marks = { t: measuring, at: 0.6, for: 0.4 }
      for (const y of [-28, -28 + UNIT * 8])
        pen.line(
          [
            [-62, y],
            [62, y],
          ],
          { ...marks, width: 0.35 },
        )
      const count = Math.min(8, Math.max(0, (measuring - 1.4) / 0.42))
      // Waves, on top of each other
      const travel = measuring * 1.5
      pen.line(
        range(Math.round(count * 16) + 1).map((i) => {
          const y = (i / 16) * UNIT
          return [-34 + Math.sin((i / 16 - travel) * TAU) * 7, -28 + y]
        }),
        { hot: 0.8, gone: count ? 0 : 1 },
      )
      for (const i of range(Math.floor(count))) {
        const y = -28 + (i + 1) * UNIT
        pen.line([
          [-52, y],
          [-47, y],
        ])
        pen.text(String(i + 1), [-56, y - UNIT / 2 - 2.5], 5, { align: 'right' })
      }
      pen.text('8 × 21 CM', [72, 34], 7, { t: measuring, at: 5, for: 0.4 })
      pen.text('= 1.68 M', [72, 20], 7, { t: measuring, at: 5.5, for: 0.4 })
    }
  },
}

// Solar system. The numbers are the ones of the plaque.

const PLANETS = [
  ['Mercury', 10, 545, 2251, 0.24],
  ['Venus', 19, 767, 2254, 0.62],
  ['Earth', 26, 989, 2254, 1],
  ['Mars', 39, 1210, 2255, 1.88],
  ['Jupiter', 134, 1415, 2257, 11.9],
  ['Saturn', 247, 1639, 2258, 29.4],
  ['Uranus', 495, 1864, 2257, 84],
  ['Neptune', 780, 2089, 2258, 165],
  ['Pluto', 1020, 2313, 2259, 248],
].map(([name, distance, x, y, years]) => ({ name, distance, x, y, years }))
const MERCURY_ORBIT = 57.9 // millions of km

const placeRow = placer(1215, 2255, 0.118, 0, 30)

const planets = {
  id: 'planets',
  parts: ['planets', 'path', 'probe'],
  title: 'Solar System',
  area: [90, 1930, 2420, 2340],
  focus: [1240, 2150],
  scale: 0.46,
  steps: [
    'The Sun and its nine planets, as they were counted in 1972. Saturn has its rings.',
    'The numbers are distances to the Sun. One unit is a tenth of the orbit of Mercury. Move over a planet.',
    'In the row they are side by side. With their real distances, the planets spread like this.',
    'The arrow is the path of Pioneer 10: from the Earth, past Jupiter, then out of the Solar System.',
  ],
  draw(pen, s) {
    const t = s.since(0)
    const reading = s.since(1)
    const spreading = s.since(2)
    const flying = s.since(3)
    const isRow = spreading < 0.5 || flying >= 0
    const hidden = flying >= 0 ? 0 : smooth(spreading / 0.5)
    const row = flying >= 0 ? flying : t

    let picked = Math.floor(Math.max(0, reading) / 2.6) % PLANETS.length
    if (s.pointer) {
      const away = (planet) => Math.abs(placeRow([planet.x, 0])[0] - s.pointer[0])
      picked = PLANETS.reduce((best, p, i) => (away(p) < away(PLANETS[best]) ? i : best), 0)
    }
    const isReading = reading >= 0 && spreading < 0

    if (isRow) {
      pen.art(s.drawing.planets, placeRow, { t: row, at: 0.1, for: 2, gone: hidden })
      PLANETS.forEach(({ name, x }, i) => {
        const isPicked = isReading && i === picked
        pen.text(name.toUpperCase(), [placeRow([x, 0])[0], i % 2 ? 8 : -2], 4.2, {
          t: row,
          at: 1.2 + i * 0.1,
          for: 0.3,
          align: 'center',
          gone: hidden,
          hot: isPicked ? 1 : 0,
        })
      })
      pen.text('SUN', [placeRow([223, 0])[0], 8], 4.2, {
        t: row,
        at: 1,
        for: 0.2,
        align: 'center',
        gone: hidden,
      })
    }

    if (isReading) {
      const { name, distance, x, y } = PLANETS[picked]
      const [px, py] = placeRow([x, y])
      pen.circle([px, py], 9, { hot: 1 })
      const [sunX] = placeRow([332, 0])
      pen.lines(
        [
          [
            [sunX, 56],
            [px, 56],
          ],
          [
            [px, 53],
            [px, 59],
          ],
          [
            [sunX, 53],
            [sunX, 59],
          ],
        ],
        { hot: 0.7 },
      )
      const since = s.pointer ? Infinity : reading % 2.6
      const digits = distance.toString(2)
      const panel = { t: since, for: 0.3 }
      pen.binary(digits, [-((digits.length - 1) * 9) / 2, 78], 9, { ...panel, width: 0.8 })
      const km = Math.round((distance / 10) * MERCURY_ORBIT)
      pen.text(`${name.toUpperCase()} = ${distance}`, [0, -21], 8, {
        ...panel,
        at: 0.2,
        align: 'center',
      })
      pen.text(`ABOUT ${spaced(km)} MILLION KM`, [0, -36], 5, {
        ...panel,
        at: 0.5,
        align: 'center',
      })
    }

    if (spreading >= 0 && flying < 0) {
      // Zooms out from Mercury to Pluto. The pointer can do it too.
      const auto = smooth((spreading - 1.2) / 7)
      const goal = s.pointer ? clamp01((s.pointer[0] + 130) / 260) : auto
      s.memory.zoom = mix(s.memory.zoom ?? 0, goal, 1 - Math.exp(-s.delta * 4))
      const scale = 24 / 10 / (1020 / 28) ** s.memory.zoom
      const center = [0, 24]
      pen.dot(center, Math.max(0.9, 3 * (1 - s.memory.zoom)), { t: spreading, at: 0.4 })
      PLANETS.forEach(({ name, distance, years }, i) => {
        const radius = distance * scale
        const gone = Math.max(smooth((radius - 78) / 40), smooth((3 - radius) / 2))
        if (gone >= 1) return
        const orbit = { t: spreading, at: 0.4 + i * 0.1, gone }
        pen.circle(center, radius, { ...orbit, for: 0.8, width: 0.35, squash: 0.86 })
        const angle = 0.6 + i * 2.1 + (spreading * 0.9) / Math.sqrt(years)
        const place = [
          center[0] + Math.cos(angle) * radius,
          center[1] + Math.sin(angle) * radius * 0.86,
        ]
        pen.dot(place, 1.5, { ...orbit, hot: 1 })
        if (radius > 14)
          pen.text(name.toUpperCase(), [place[0] + 4, place[1] - 1.8], 4, { ...orbit, at: 1.2 })
      })
    }

    if (flying >= 0) {
      const { path, probe } = s.drawing
      pen.art(path, placeRow, { t: flying, at: 1.6, for: 2.6, hot: 0.5 })
      if (flying > 4.2) {
        const [x, y] = path[Math.floor((((flying - 4.2) % 5) / 5) * path.length)]
        pen.dot(placeRow([x, y]), 1.8, { hot: 1 })
      }
      pen.art(probe, placeRow, { t: flying, at: 4, for: 0.6, hot: 0.4 })
      const label = { t: flying, for: 0.5 }
      pen.text('MARCH 1972', [placeRow([989, 0])[0], -14], 5, { ...label, at: 2, align: 'center' })
      pen.text('DECEMBER 1973', [placeRow([1415, 0])[0] + 4, -14], 5, {
        ...label,
        at: 3,
        align: 'left',
      })
      pen.text('PIONEER 10', [placeRow([1730, 0])[0], 62], 5, { ...label, at: 4.4 })
    }
  },
}

export const SCENES = [hydrogen, pulsars, spacecraft, people, height, planets]
