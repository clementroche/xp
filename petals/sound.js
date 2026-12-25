// The sound of the valley, made from noise and sine waves: a breeze, the river, and birds.

const LOOP = 11 // seconds of noise and of river before they repeat
const LOUDEST = 0.5 // with the slider at its end

const random = (min, max) => min + Math.random() * (max - min)

// Pink noise, by Paul Kellet. Different in each ear, so it sounds wide.
function createNoise(context) {
  const buffer = context.createBuffer(2, LOOP * context.sampleRate, context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    let [a, b, c] = [0, 0, 0]
    const next = () => {
      const white = Math.random() * 2 - 1
      a = 0.99765 * a + white * 0.099046
      b = 0.963 * b + white * 0.2965164
      c = 0.57 * c + white * 1.0526913
      return (a + b + c + white * 0.1848) * 0.12
    }
    for (let i = 0; i < data.length; i++) data[i] = next()
    // The end fades into what comes before the start, so the loop has no click
    const fade = context.sampleRate / 4
    for (let i = 0; i < fade; i++) {
      const t = i / fade
      data[i] = data[i] * Math.sqrt(t) + data[data.length - fade + i] * Math.sqrt(1 - t)
    }
  }
  return { buffer, end: LOOP - 0.25 }
}

// How strong a part of the river is over time: smooth, but never regular
function createFlow(context) {
  const rate = 8000
  const buffer = context.createBuffer(1, LOOP * rate, rate)
  const data = buffer.getChannelData(0)
  const points = Array.from({ length: LOOP * 4 }, () => random(-1, 1))
  for (let i = 0; i < data.length; i++) {
    const at = (i / data.length) * points.length
    const from = points[Math.floor(at)]
    const to = points[(Math.floor(at) + 1) % points.length]
    const t = at % 1
    data[i] = from + (to - from) * t * t * (3 - 2 * t)
  }
  return buffer
}

// From the deep water to the spray: pitch, volume, how fast it changes, and where it is
export const RIVER = {
  deep: { name: 'Deep water', frequency: 260, volume: 0.2, speed: 0.35, pan: 0 },
  current: { name: 'Current', frequency: 480, volume: 0.24, speed: 0.6, pan: -0.35 },
  surface: { name: 'Surface', frequency: 820, volume: 0.26, speed: 0.9, pan: 0.4 },
  ripples: { name: 'Ripples', frequency: 1400, volume: 0.26, speed: 1.3, pan: -0.5 },
  splashes: { name: 'Splashes', frequency: 2400, volume: 0.24, speed: 1.8, pan: 0.5 },
  spray: { name: 'Spray', frequency: 4200, volume: 0.2, speed: 2.4, pan: 0 },
}
const LAYERS = ['breeze', 'gust', 'birds', ...Object.keys(RIVER)]

export function createGraph(context) {
  const output = new GainNode(context, { gain: 0 })
  output.connect(context.destination)

  // Each layer goes through its own switch
  const layers = Object.fromEntries(LAYERS.map((key) => [key, new GainNode(context)]))
  for (const layer of Object.values(layers)) layer.connect(output)

  const loop = ({ buffer, end }, ...nodes) => {
    const source = new AudioBufferSourceNode(context, { buffer, loop: true, loopEnd: end })
    ;[source, ...nodes].reduce((from, to) => from.connect(to))
    source.start(0, Math.random() * end)
  }
  // Slowly moves a value up and down
  const drift = (param, frequency, amount) => {
    const wave = new OscillatorNode(context, { frequency })
    wave.connect(new GainNode(context, { gain: amount })).connect(param)
    wave.start()
  }

  const noise = createNoise(context)
  const breeze = new GainNode(context, { gain: 0.34 })
  const breezeTone = new BiquadFilterNode(context, { type: 'lowpass', frequency: 420, Q: 0.6 })
  // Without the rumble that small speakers can't play
  loop(
    noise,
    new BiquadFilterNode(context, { type: 'highpass', frequency: 180 }),
    breezeTone,
    breeze,
    layers.breeze,
  )
  drift(breeze.gain, 0.07, 0.1)
  drift(breezeTone.frequency, 0.11, 120)

  // What the pointer and the scroll blow
  const gust = new GainNode(context, { gain: 0 })
  const gustTone = new BiquadFilterNode(context, { type: 'bandpass', frequency: 500, Q: 0.7 })
  loop(noise, gustTone, gust, layers.gust)

  // Only noise, in wide bands that come and go on their own. Notes would sound like bubbles.
  const flow = createFlow(context)
  for (const [key, { frequency, volume, speed, pan }] of Object.entries(RIVER)) {
    const band = new GainNode(context, { gain: volume })
    const tone = new BiquadFilterNode(context, { type: 'bandpass', frequency, Q: 0.8 })
    loop(noise, tone, band, new StereoPannerNode(context, { pan }), layers[key])
    const change = new AudioBufferSourceNode(context, { buffer: flow, loop: true, playbackRate: speed })
    change.connect(new GainNode(context, { gain: volume * 0.55 })).connect(band.gain)
    change.start(0, Math.random() * LOOP)
  }

  // A few calls of the same bird, somewhere around
  function sing() {
    const start = context.currentTime + 0.05
    const pan = new StereoPannerNode(context, { pan: random(-0.9, 0.9) })
    const far = new BiquadFilterNode(context, { type: 'lowpass', frequency: random(3500, 7000) })
    const echo = new DelayNode(context, { delayTime: 0.19 })
    pan.connect(far).connect(layers.birds)
    far
      .connect(echo)
      .connect(new GainNode(context, { gain: 0.25 }))
      .connect(layers.birds)

    const pitch = random(2300, 4200)
    const bend = random(0.75, 1.35)
    const length = random(0.06, 0.16)
    const gap = length + random(0.04, 0.14)
    const volume = random(0.012, 0.04)
    const calls = Math.floor(random(2, 7))
    for (let i = 0; i < calls; i++) {
      const at = start + i * gap
      const voice = new OscillatorNode(context, { frequency: pitch })
      voice.frequency.setValueAtTime(pitch * random(0.96, 1.04), at)
      voice.frequency.exponentialRampToValueAtTime(pitch * bend, at + length)
      const envelope = new GainNode(context, { gain: 0 })
      envelope.gain.setValueAtTime(0, at)
      envelope.gain.linearRampToValueAtTime(volume, at + length * 0.3)
      envelope.gain.linearRampToValueAtTime(0, at + length)
      voice.connect(envelope).connect(pan)
      voice.start(at)
      voice.stop(at + length)
    }
  }

  return { output, layers, gust, gustTone, sing }
}

// `volume` goes from 0 to 1
export function createSound(volume) {
  let context
  let graph
  let isOn = false
  let wind = 0
  let untilBird = 2
  const silent = new Set()

  // Squared, because ears hear small volumes better
  const fadeTo = (value, duration) =>
    graph.output.gain.setTargetAtTime(value ** 2 * LOUDEST, context.currentTime, duration)

  const switchLayers = () => {
    for (const [key, { gain }] of Object.entries(graph?.layers ?? {})) {
      gain.setTargetAtTime(silent.has(key) ? 0 : 1, context.currentTime, 0.03)
    }
  }

  // Quiet while the page is hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) context?.suspend()
    else if (isOn) context.resume()
  })

  return {
    get isOn() {
      return isOn
    },

    // The output of each layer, once the sound has started
    get layers() {
      return graph?.layers
    },

    setLayer(key, isHeard) {
      if (isHeard) silent.delete(key)
      else silent.add(key)
      switchLayers()
    },

    toggle() {
      isOn = !isOn
      if (!context) {
        context = new AudioContext()
        graph = createGraph(context)
        switchLayers()
      }
      context.resume()
      fadeTo(isOn ? volume : 0, isOn ? 1 : 0.2)
    },

    setVolume(value) {
      volume = value
      if (isOn) fadeTo(volume, 0.05)
    },

    // `blow` is how strong the wind is now, from 0 to 1
    update(blow, delta) {
      // It rises fast and falls slowly
      wind += (blow - wind) * (1 - Math.exp(-delta * (blow > wind ? 6 : 1.4)))
      if (!isOn) return
      graph.gust.gain.setTargetAtTime(wind * 0.35, context.currentTime, 0.05)
      graph.gustTone.frequency.setTargetAtTime(350 + wind * 650, context.currentTime, 0.05)
      untilBird -= delta
      if (untilBird > 0) return
      graph.sing()
      untilBird = random(2, 9)
    },
  }
}
