// The sound of an old tape on an old TV. Everything is made from noise and simple waves, there is
// nothing to load. All of it goes through the tape, whose speed is never quite steady.

const LOUDEST = 1 // with the slider at its end
const LOOP = 5 // seconds of noise before it repeats
const MAINS = 50 // Hz

const LAYERS = ['hiss', 'hum', 'tracking', 'dropouts', 'glitch', 'hits']

// Lighter solids are higher. Partials are far from a musical scale, like struck metal.
const PITCHES = {
  tetrahedron: 1130,
  pyramid: 940,
  triangularPrism: 850,
  octahedron: 760,
  box: 520,
  hexagonalPrism: 455,
  cuboctahedron: 395,
  icosahedron: 340,
  dodecahedron: 290,
}
const PARTIALS = [
  [1, 1, 0.5],
  [2.76, 0.5, 0.28],
  [5.4, 0.25, 0.14],
  [8.93, 0.12, 0.07],
]

const random = (min, max) => min + Math.random() * (max - min)

// Different in each ear, so it sounds wide
function createNoise(context) {
  const buffer = context.createBuffer(2, LOOP * context.sampleRate, context.sampleRate)
  for (const side of [0, 1]) {
    const data = buffer.getChannelData(side)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  return buffer
}

export function createGraph(context) {
  const gain = (value, output) => {
    const node = new GainNode(context, { gain: value })
    node.connect(output)
    return node
  }
  const filter = (type, frequency, Q, output) => {
    const node = new BiquadFilterNode(context, { type, frequency, Q })
    node.connect(output)
    return node
  }
  const wave = (type, frequency, output) => {
    const node = new OscillatorNode(context, { type, frequency })
    node.connect(output)
    node.start()
    return node
  }
  const buffer = createNoise(context)
  const loop = (output) => {
    const node = new AudioBufferSourceNode(context, { buffer, loop: true })
    node.connect(output)
    node.start(0, random(0, LOOP))
  }
  const ease = (param, value, duration = 0.03) =>
    param.setTargetAtTime(value, context.currentTime, duration)

  const output = gain(0, context.destination)

  // The tape: a delay that changes bends the pitch, slowly (wow) and fast (flutter)
  const tape = new DelayNode(context, { delayTime: 0.03, maxDelayTime: 0.1 })
  tape.connect(filter('lowpass', 9000, 0.5, output))
  const wow = gain(0.0012, tape.delayTime)
  wave('sine', 0.7, wow)
  const flutter = gain(0.00006, tape.delayTime)
  wave('sine', 9, flutter)

  // Each layer goes through its own switch
  const layers = Object.fromEntries(LAYERS.map((key) => [key, gain(1, tape)]))

  const hiss = gain(0.022, layers.hiss)
  loop(filter('highpass', 2200, 0.4, filter('lowpass', 7500, 0.4, hiss)))

  // The transformer, and the buzz of a picture drawn 50 times per second
  const hum = gain(0.05, layers.hum)
  wave('sine', MAINS * 2, hum)
  wave('sine', MAINS * 3, gain(0.35, hum))
  wave('sawtooth', MAINS, filter('bandpass', 1100, 0.6, gain(0.5, hum)))

  // Noise chopped by the video heads, 50 times per second
  const chopped = (output) => {
    const chop = gain(0.5, output)
    wave('sawtooth', MAINS, gain(0.5, chop.gain))
    return chop
  }
  const tracking = gain(0, layers.tracking)
  const trackingTone = filter('bandpass', 2400, 0.8, chopped(tracking))
  loop(trackingTone)

  // The same, but torn, over the whine of a tape that is dragged
  const glitch = gain(0, layers.glitch)
  const glitchTone = filter('bandpass', 1200, 1.2, chopped(gain(1.6, glitch)))
  loop(glitchTone)
  const whine = wave('sawtooth', 70, filter('lowpass', 900, 3, gain(0.22, glitch)))

  function burst(output, { level, decay, frequency, Q }) {
    const at = context.currentTime
    const node = new AudioBufferSourceNode(context, { buffer })
    const envelope = gain(0, output)
    envelope.gain.setValueAtTime(level, at)
    envelope.gain.exponentialRampToValueAtTime(1e-4, at + decay)
    node.connect(filter('bandpass', frequency, Q, envelope))
    node.start(at, random(0, LOOP - 1), decay)
    node.onended = () => envelope.disconnect()
  }

  function strike(output, { level, decay, from, to = from }) {
    const at = context.currentTime
    const node = new OscillatorNode(context, { frequency: from })
    node.frequency.exponentialRampToValueAtTime(to, at + decay)
    const envelope = gain(0, output)
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(level, at + 0.002)
    envelope.gain.exponentialRampToValueAtTime(1e-4, at + decay)
    node.connect(envelope)
    node.start(at)
    node.stop(at + decay)
    node.onended = () => envelope.disconnect()
  }

  // From the left (-1) to the right (1)
  function place(pan, layer) {
    const node = new StereoPannerNode(context, { pan: Math.min(Math.max(pan, -1), 1) })
    node.connect(layer)
    setTimeout(() => node.disconnect(), 2000)
    return node
  }

  return {
    output,
    layers,
    ease,

    // All from 0 to 1: how much the tape skips, and how much of the tracking band is on screen
    update({ skip, band }) {
      ease(hiss.gain, 0.022 * (1 + band + 2 * skip))
      ease(tracking.gain, band * 0.32, 0.08)
      ease(trackingTone.frequency, 1600 + band * 1400 + random(-300, 300))
      ease(glitch.gain, Math.min(skip * 2, 1) * 0.3)
      ease(glitchTone.frequency, 500 + skip * 1800 + random(-1, 1) * 900 * skip)
      ease(whine.frequency, 45 + skip * 260 + random(-1, 1) * 60 * skip)
      ease(wow.gain, 0.0012 + skip * 0.006)
      ease(flutter.gain, 0.00006 + skip * 0.0006)
    },

    dropout() {
      const output = place(random(-0.8, 0.8), layers.dropouts)
      const level = random(0.15, 0.6)
      burst(output, { level, decay: random(0.004, 0.03), frequency: random(1800, 6000), Q: 1.5 })
    },

    // The picture has rolled by once
    roll() {
      strike(layers.glitch, { level: 0.5, decay: 0.16, from: 120, to: 45 })
      burst(layers.glitch, { level: 0.5, decay: 0.05, frequency: 900, Q: 1 })
    },

    // `strength` from 0 to 1
    hit(name, strength, pan) {
      const output = place(pan, layers.hits)
      const pitch = PITCHES[name] * random(0.98, 1.02)
      for (const [ratio, level, decay] of PARTIALS) {
        // Softer hits are duller too
        const loud = 0.32 * level * strength ** (0.8 + ratio * 0.12)
        strike(output, { level: loud, decay: decay * (0.5 + strength), from: pitch * ratio })
      }
      burst(output, { level: 0.5 * strength, decay: 0.02, frequency: pitch * 3, Q: 0.8 })
    },
  }
}

// `volume` goes from 0 to 1
export function createSound(volume) {
  let context
  let graph
  let isOn = false
  const silent = new Set()

  // Squared, because ears hear small volumes better
  const fadeTo = (value, duration) => graph.ease(graph.output.gain, value ** 2 * LOUDEST, duration)

  const switchLayers = () => {
    for (const [key, layer] of Object.entries(graph?.layers ?? {})) {
      graph.ease(layer.gain, silent.has(key) ? 0 : 1)
    }
  }

  // Quiet while the page is hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) context?.suspend()
    else if (isOn) context.resume()
  })

  // Nothing plays, not even later, while the sound is off
  const play =
    (name) =>
    (...args) => {
      if (isOn && context.state === 'running') graph[name](...args)
    }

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
      fadeTo(isOn ? volume : 0, isOn ? 0.1 : 0.05)
    },

    setVolume(value) {
      volume = value
      if (isOn) fadeTo(volume, 0.05)
    },

    update: play('update'),
    dropout: play('dropout'),
    roll: play('roll'),
    hit: play('hit'),
  }
}
