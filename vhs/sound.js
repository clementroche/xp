// The sound of an old tape on an old TV. Everything is made from noise and simple waves, there is
// nothing to load. All of it goes through the tape, whose speed is never quite steady.

const LOUDEST = 1 // with the slider at its end
const LOOP = 5 // seconds of noise before it repeats
const MAINS = 50 // Hz

const LAYERS = ['music', 'hiss', 'hum', 'tracking', 'glitch']

// The music of the opening: voices that wander close to each other, then slide apart into a chord. In
// seconds since the channel has started, like the drawing in scene.wgsl.
const CHORD = [41.2, 82.4, 123.5, 164.8, 246.9, 329.6, 415.3, 493.9, 659.3, 830.6] // E major, in Hz
const VOICES = 3 // for each note
const BLUR = [170, 420] // Hz, where they start
const SLIDE = { from: [1.4, 1.9], to: [3.2, 3.7] }
const MUSIC = { level: 0.075, soft: 0.22, hold: 5.6, end: 9.5 }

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

  let stopMusic

  // `delay` is how long before the channel starts
  function playMusic(delay) {
    stopMusic?.()
    const at = context.currentTime + delay
    const loudness = gain(0, layers.music)
    const { level, soft, hold, end } = MUSIC
    loudness.gain.setValueAtTime(0, at)
    loudness.gain.linearRampToValueAtTime(level * soft, at + 1.2)
    loudness.gain.setValueAtTime(level * soft, at + SLIDE.from[0])
    loudness.gain.exponentialRampToValueAtTime(level, at + SLIDE.to[1])
    loudness.gain.setValueAtTime(level, at + hold)
    loudness.gain.exponentialRampToValueAtTime(level * 1e-3, at + end)
    const tone = filter('lowpass', 500, 0.7, loudness)
    tone.frequency.setValueAtTime(500, at + SLIDE.from[0])
    tone.frequency.exponentialRampToValueAtTime(7000, at + SLIDE.to[1])
    tone.frequency.setValueAtTime(7000, at + hold)
    tone.frequency.exponentialRampToValueAtTime(300, at + end)

    const voices = CHORD.flatMap((note, i) =>
      Array.from({ length: VOICES }, () => {
        const pan = new StereoPannerNode(context, { pan: i < 2 ? 0 : random(-0.9, 0.9) })
        // The lowest ones carry the others
        pan.connect(gain(i < 3 ? 1.5 : 1, tone))
        const start = Math.log2(random(...BLUR))
        const target = Math.log2(note) + random(-5, 5) / 1200
        const [from, to] = [random(...SLIDE.from), random(...SLIDE.to)]
        const [rate, phase] = [random(0.15, 0.5), random(0, 1)]
        const pitches = Float32Array.from({ length: 256 }, (_, step) => {
          const time = (step / 255) * to
          const t = Math.max((time - from) / (to - from), 0)
          const eased = t * t * (3 - 2 * t)
          const wander = Math.sin((time * rate + phase) * 2 * Math.PI) * 0.12
          return 2 ** (start + wander + (target - start - wander) * eased)
        })
        const node = new OscillatorNode(context, { type: 'sawtooth', frequency: pitches[0] })
        node.frequency.setValueCurveAtTime(pitches, at, to)
        node.connect(pan)
        node.start(at)
        node.stop(at + end)
        return node
      }),
    )
    voices[0].onended = () => loudness.disconnect()
    stopMusic = () => {
      stopMusic = null
      loudness.gain.cancelScheduledValues(0)
      ease(loudness.gain, 0)
      for (const voice of voices) voice.stop(context.currentTime + 0.2)
    }
  }

  return {
    output,
    playMusic,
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

    // A knock, or the picture that has rolled by once. `strength` goes from 0 to 1.
    thump(strength) {
      const from = random(90, 160)
      strike(layers.glitch, { level: 0.6 * strength, decay: random(0.1, 0.22), from, to: 45 })
      burst(layers.glitch, {
        level: 0.5 * strength,
        decay: random(0.02, 0.08),
        frequency: random(500, 1600),
        Q: 1,
      })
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

  function start() {
    if (context) return
    context = new AudioContext()
    graph = createGraph(context)
    switchLayers()
  }

  return {
    // Whether the browser lets it play before a click
    async isAllowed() {
      start()
      const wait = new Promise((resolve) => setTimeout(resolve, 200))
      await Promise.race([context.resume(), wait])
      return context.state === 'running'
    },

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

    // Resolves once it plays
    toggle() {
      isOn = !isOn
      start()
      fadeTo(isOn ? volume : 0, isOn ? 0.1 : 0.05)
      return context.resume()
    },

    setVolume(value) {
      volume = value
      if (isOn) fadeTo(volume, 0.05)
    },

    playMusic: play('playMusic'),
    update: play('update'),
    thump: play('thump'),
  }
}
