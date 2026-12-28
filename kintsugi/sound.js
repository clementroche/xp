// Every sound is made here. Porcelain rings with a few high notes that do not go together, and die fast.

const PARTIALS = [1, 2.32, 4.25, 6.63, 9.38]
const SCALE = [0, 2, 3, 7, 8, 12, 14, 15, 19, 20, 24] // hirajoshi, in semitones
const LOW = 220 // hertz

export function createSound() {
  const context = new AudioContext()
  const output = new GainNode(context, { gain: 0.7 })
  const limiter = new DynamicsCompressorNode(context, { threshold: -10, ratio: 12, attack: 0.002 })
  const room = new ConvolverNode(context, { buffer: createRoom() })
  const far = new GainNode(context, { gain: 0.35 })
  output.connect(limiter).connect(context.destination)
  output.connect(room).connect(far).connect(limiter)
  let isOn = true

  document.addEventListener('visibilitychange', () => (document.hidden ? context.suspend() : context.resume()))

  // A quiet room, from noise that fades
  function createRoom() {
    const length = context.sampleRate * 1.8
    const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: context.sampleRate })
    for (const channel of [0, 1]) {
      const data = buffer.getChannelData(channel)
      let last = 0
      for (let i = 0; i < length; i++) {
        last += (Math.random() * 2 - 1 - last) * (0.6 - (0.5 * i) / length)
        data[i] = last * Math.exp((-5.5 * i) / length) * 0.12
      }
    }
    return buffer
  }

  const noise = new AudioBuffer({ length: context.sampleRate, sampleRate: context.sampleRate })
  noise.getChannelData(0).forEach((_, i, data) => (data[i] = Math.random() * 2 - 1))

  function ring(frequency, volume, duration, start, attack = 0.001) {
    const oscillator = new OscillatorNode(context, { frequency })
    const gain = new GainNode(context, { gain: 0 })
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume, start + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + duration)
    oscillator.connect(gain).connect(output)
    oscillator.start(start)
    oscillator.stop(start + attack + duration)
  }

  function tick(volume, start, frequency = 5000) {
    const source = new AudioBufferSourceNode(context, { buffer: noise })
    const filter = new BiquadFilterNode(context, { type: 'bandpass', frequency, Q: 0.8 })
    const gain = new GainNode(context, { gain: volume })
    gain.gain.setValueAtTime(volume, start)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.03)
    source.connect(filter).connect(gain).connect(output)
    source.start(start, Math.random() * 0.9, 0.04)
  }

  // The bigger the piece, the lower and the longer it rings
  function clink(volume, frequency = 2300, length = 0.25, delay = 0) {
    const start = context.currentTime + delay
    const pitch = frequency * (0.97 + Math.random() * 0.06)
    PARTIALS.forEach((partial, i) => {
      if (pitch * partial < 16000) ring(pitch * partial, (volume * 0.3) / (1 + i * 0.7), length / (1 + i * 0.8), start)
    })
    tick(volume * 0.5, start)
  }

  return {
    clink,

    start: () => context.resume(),

    toggle() {
      isOn = !isOn
      output.gain.setTargetAtTime(isOn ? 0.7 : 0, context.currentTime, 0.03)
      return isOn
    },

    // A piece meets the bowl, that rings. The small ones are higher
    join(pitch) {
      clink(0.5, 1750 * pitch ** 0.4, 0.5)
      clink(0.25, 2600 * pitch, 0.2, 0.07)
    },

    crack() {
      clink(0.9, 1500, 0.35)
      tick(1, context.currentTime, 2500)
      for (const delay of [0.03, 0.06, 0.1, 0.17]) clink(0.25 * Math.random() + 0.1, 2400 + Math.random() * 1800, 0.15, delay)
    },

    // A string for each step of gold, up the scale and back
    pluck(step) {
      const top = SCALE.length - 1
      const place = step % (top * 2)
      const frequency = LOW * 2 ** (SCALE[place > top ? top * 2 - place : place] / 12)
      const start = context.currentTime
      for (const [i, volume] of [0.16, 0.08, 0.045, 0.02].entries()) ring(frequency * (i + 1) * (1 + i * 0.0008), volume, 1.8 / (i + 1), start, 0.004)
      tick(0.03, start, 2000)
    },

    // A bell, once it is repaired
    finish() {
      const start = context.currentTime + 0.15
      for (const [ratio, volume, duration] of [
        [0.5, 0.12, 7],
        [1, 0.16, 6],
        [1.003, 0.1, 6],
        [2.76, 0.06, 3.5],
        [5.4, 0.03, 1.6],
      ])
        ring(LOW * 2 * ratio, volume, duration, start, 0.01)
    },
  }
}
