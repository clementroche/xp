// What the room sounds like: neon tubes humming, and the broken one that buzzes and ticks.
// Everything is synthesized, there is nothing to load.

const MAINS = 100 // Hz, tubes hum at twice the frequency of the grid

// How loud each layer is
const HUM = 0.05
const BUZZ = 0.4
const TICK = 2.2
const REVERB = 0.5

function createNoise(context) {
  const buffer = context.createBuffer(1, 2 * context.sampleRate, context.sampleRate)
  const channel = buffer.getChannelData(0)
  for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1
  return buffer
}

// The echo of a long tiled corridor, different in each ear.
function createEcho(context) {
  const length = Math.round(2.2 * context.sampleRate)
  const buffer = context.createBuffer(2, length, context.sampleRate)
  for (const side of [0, 1]) {
    const channel = buffer.getChannelData(side)
    let dull = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      // high frequencies die first
      dull += (Math.random() * 2 - 1 - dull) * (0.7 - 0.6 * t)
      channel[i] = dull * (1 - t) ** 5
    }
  }
  return new ConvolverNode(context, { buffer })
}

export function createSound(context) {
  const gain = (value, ...outputs) => {
    const node = new GainNode(context, { gain: value })
    for (const output of outputs) node.connect(output)
    return node
  }
  const filter = (type, frequency, Q, output) => {
    const node = new BiquadFilterNode(context, { type, frequency, Q })
    node.connect(output)
    return node
  }
  const tone = (frequency, output, type = 'sine') => {
    const node = new OscillatorNode(context, { type, frequency })
    node.connect(output)
    node.start()
  }

  const master = gain(0, context.destination)
  const echo = createEcho(context)
  echo.connect(gain(REVERB, master))

  // every tube that works. In tune with each other: they would swell like waves otherwise
  const hum = gain(0, master, echo)
  tone(MAINS, gain(1, hum))
  tone(MAINS * 2, gain(0.6, hum))
  tone(MAINS * 3, gain(0.2, hum))
  tone(MAINS * 4, gain(0.12, hum))
  tone(MAINS * 6, gain(0.07, hum))

  // the broken one, where it is in the corridor
  const place = new StereoPannerNode(context)
  place.connect(master)
  place.connect(echo)
  const buzz = gain(0, place)
  tone(MAINS, filter('bandpass', 1900, 1.2, gain(1, buzz)), 'sawtooth')
  tone(MAINS * 1.5, filter('bandpass', 3200, 2, gain(0.5, buzz)), 'square')

  const noise = createNoise(context)

  function burst(output, { level, decay, frequency, Q, at = context.currentTime }) {
    const node = new AudioBufferSourceNode(context, { buffer: noise })
    const envelope = gain(0, output)
    envelope.gain.setValueAtTime(level, at)
    envelope.gain.exponentialRampToValueAtTime(1e-4, at + decay)
    node.connect(filter('bandpass', frequency, Q, envelope))
    node.start(at, Math.random(), decay)
  }

  // the glass tube and its starter, never twice the same
  function tick(strength) {
    const level = TICK * strength
    burst(place, { level, decay: 0.035, frequency: 3400 + Math.random() * 1800, Q: 5 })
    burst(place, { level: level * 1.4, decay: 0.09, frequency: 900 + Math.random() * 300, Q: 9 })
  }

  // the main breaker, when all lights go off or on at once
  function clunk() {
    const at = context.currentTime
    const thump = new OscillatorNode(context, { frequency: 95 })
    thump.frequency.exponentialRampToValueAtTime(38, at + 0.16)
    const envelope = gain(0, master, echo)
    envelope.gain.setValueAtTime(0.5, at)
    envelope.gain.exponentialRampToValueAtTime(1e-4, at + 0.4)
    thump.connect(envelope)
    thump.start(at)
    thump.stop(at + 0.4)
    const box = gain(1, master, echo)
    burst(box, { level: 0.7, decay: 0.07, frequency: 1300, Q: 1.5 })
    burst(box, { level: 0.35, decay: 0.05, frequency: 2200, Q: 3, at: at + 0.055 })
  }

  let lamp = 1
  let ticked = -1
  let off = false
  const ease = (param, value, seconds) => param.setTargetAtTime(value, context.currentTime, seconds)

  return {
    // From 0 to 1. Ears are more sensitive to quiet changes, hence the square.
    setVolume(value, seconds = 0.05) {
      ease(master.gain, value * value, seconds)
    },

    // Called on each frame with what is on screen: power of the broken lamp, whether the lights are
    // off, and which side of the corridor the camera looks from.
    update(power, dark, side) {
      const now = context.currentTime
      if (dark !== off) {
        off = dark
        clunk()
      }
      const change = Math.abs(power - lamp)
      lamp = power
      if (!off && change > 0.12 && now - ticked > 0.09) {
        ticked = now
        tick(Math.min(0.35 + change, 1))
      }
      ease(hum.gain, off ? 0 : HUM, off ? 0.03 : 0.4)
      // it strains the most when it is neither on nor off
      const strain = 4 * power * (1 - power)
      ease(buzz.gain, off ? 0 : BUZZ * (0.12 + 0.25 * power + strain), 0.012)
      ease(place.pan, side * 0.8, 0.1)
    },
  }
}
