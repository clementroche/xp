// A dark techno track made from scratch, 32 bars at 109 bpm, and the kick detector that listens to
// it. Any other track can take its place.

const BPM = 109
const BEAT = 60 / BPM
const STEP = BEAT / 4
const BAR = BEAT * 4
const BARS = 32
const RATE = 44100

const midi = (note) => 440 * 2 ** ((note - 69) / 12)

// When the camera moves in on the face, and when the statue explodes
export const CUES = { closeUp: BAR * 8, explosion: BAR * 16 }

function createNoise(context) {
  const buffer = context.createBuffer(1, RATE * 2, RATE)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

function createCurve(drive) {
  return Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * drive))
}

// Rendered once ahead of time, so playing it costs nothing and pausing is exact.
export function renderTrack() {
  const context = new OfflineAudioContext(2, Math.ceil(BAR * BARS * RATE), RATE)
  const noise = createNoise(context)

  const master = context.createDynamicsCompressor()
  master.threshold.value = -10
  master.ratio.value = 6
  master.attack.value = 0.004
  master.release.value = 0.12
  master.connect(context.destination)

  const gain = (value, output) => {
    const node = context.createGain()
    node.gain.value = value
    node.connect(output)
    return node
  }
  const filter = (type, frequency, q, output) => {
    const node = context.createBiquadFilter()
    node.type = type
    node.frequency.value = frequency
    node.Q.value = q
    node.connect(output)
    return node
  }
  const drive = (amount, output) => {
    const node = context.createWaveShaper()
    node.curve = createCurve(amount)
    node.oversample = '2x'
    node.connect(output)
    return node
  }
  const oscillator = (type, frequency, time, duration, output) => {
    const node = context.createOscillator()
    node.type = type
    node.frequency.value = frequency
    node.connect(output)
    node.start(time)
    node.stop(time + duration)
    return node
  }
  const burst = (time, duration, level, output) => {
    const envelope = gain(0, output)
    envelope.gain.setValueAtTime(level, time)
    envelope.gain.exponentialRampToValueAtTime(level / 1000, time + duration)
    const source = context.createBufferSource()
    source.buffer = noise
    source.loop = true
    source.connect(envelope)
    source.start(time, (time * 7) % 1)
    source.stop(time + duration)
  }

  const kickBus = drive(3, gain(0.6, master))
  const clapBus = filter('highpass', 900, 0.7, gain(1, master))
  const hatBus = filter('bandpass', 5200, 3, gain(0.12, master)) // under what the detector hears
  // The bass and the siren duck under every kick
  const duck = gain(1, master)
  const bassFilter = filter('lowpass', 300, 9, drive(4, filter('lowpass', 2600, 0.7, gain(0.3, duck))))
  const sirenBus = filter('bandpass', 1100, 1.5, drive(5, gain(0.1, duck)))
  const droneBus = filter('lowpass', 420, 4, drive(2, gain(0.22, duck)))

  function kick(time) {
    const envelope = gain(0, kickBus)
    envelope.gain.setValueAtTime(1, time)
    envelope.gain.exponentialRampToValueAtTime(0.001, time + 0.34)
    const body = oscillator('sine', 48, time, 0.35, envelope)
    body.frequency.setValueAtTime(210, time)
    body.frequency.exponentialRampToValueAtTime(48, time + 0.07)
    duck.gain.setValueAtTime(0.25, time)
    duck.gain.linearRampToValueAtTime(1, time + BEAT * 0.6)
  }

  function clap(time, level) {
    burst(time, 0.02, level, clapBus)
    burst(time + 0.012, 0.02, level, clapBus)
    burst(time + 0.024, 0.22, level, clapBus)
  }

  function bass(time, note, length) {
    const envelope = gain(0, bassFilter)
    envelope.gain.setValueAtTime(0.5, time)
    envelope.gain.setTargetAtTime(0, time + length * 0.7, 0.02)
    oscillator('sawtooth', midi(note), time, length + 0.1, envelope)
    oscillator('square', midi(note - 12) * 1.004, time, length + 0.1, envelope)
  }

  // null is a rest, the numbers are semitones above a low E
  const riff = [0, null, 0, 0, null, 0, null, 3, 0, null, 0, 0, null, 6, 5, null]
  const turn = [0, null, 0, 0, null, 0, null, 3, -2, null, -2, -2, null, 1, 1, null]

  for (let bar = 0; bar < BARS; bar++) {
    const start = bar * BAR
    const breath = bar === 7 || bar === 15 // the beat drops out right before each change
    const full = bar >= 16

    for (let step = 0; step < 16; step++) {
      const time = start + step * STEP
      const silent = breath && step >= 8
      if (step % 4 === 0 && !silent) kick(time)
      if ((step === 4 || step === 12) && !silent) clap(time, 0.5)
      if (full && bar % 2 === 1 && (step === 7 || step === 15)) clap(time, 0.36)
      if (breath && step >= 12) clap(time, 0.3 + (step - 12) * 0.07)
      if (bar >= 4 && step % 4 === 2 && !silent) burst(time, 0.07, 1, hatBus)
      if (full && step % 2 === 1) burst(time, 0.03, 0.5, hatBus)

      const note = (bar % 4 === 3 ? turn : riff)[step]
      if (note !== null && !silent) bass(time, 40 + note, STEP * 0.85)
    }

    // The bass opens over each part, then closes again
    const part = (bar % 8) / 8
    bassFilter.frequency.setValueAtTime(260 + part * (full ? 1500 : 700), start)
    bassFilter.frequency.linearRampToValueAtTime(260 + (part + 1 / 8) * (full ? 1500 : 700), start + BAR * 0.98)

    if (bar % 4 === 0) {
      for (const [note, detune] of [[28, 1], [28, 1.006], [35, 0.997]]) {
        oscillator('sawtooth', midi(note) * detune, start, BAR * 4, droneBus)
      }
    }

    // Two long notes that slide down, like an alarm slowing
    if (full && bar % 2 === 0) {
      const envelope = gain(0, sirenBus)
      envelope.gain.setValueAtTime(0, start)
      envelope.gain.linearRampToValueAtTime(0.5, start + 0.05)
      envelope.gain.setValueAtTime(0.5, start + BAR * 1.4)
      envelope.gain.linearRampToValueAtTime(0, start + BAR * 1.9)
      for (const detune of [1, 1.011]) {
        const siren = oscillator('sawtooth', midi(76) * detune, start, BAR * 2, envelope)
        siren.frequency.setValueAtTime(midi(76) * detune, start + BAR * 0.5)
        siren.frequency.exponentialRampToValueAtTime(midi(75) * detune, start + BAR * 0.6)
        siren.frequency.setValueAtTime(midi(75) * detune, start + BAR)
        siren.frequency.exponentialRampToValueAtTime(midi(70) * detune, start + BAR * 1.8)
      }
    }
  }

  return context.startRendering()
}

export class Sound {
  constructor(volume) {
    this.context = new AudioContext()
    this.output = this.context.createGain()
    this.output.gain.value = volume
    this.output.connect(this.context.destination)

    this.analyser = this.context.createAnalyser()
    this.analyser.smoothingTimeConstant = 0.75
    this.analyser.fftSize = 1024
    this.analyser.connect(this.output)
    this.spectrum = new Uint8Array(this.analyser.frequencyBinCount)
    this.position = 0
  }

  set volume(value) {
    this.output.gain.value = value
  }

  get playing() {
    return Boolean(this.source)
  }

  get time() {
    return this.source ? this.context.currentTime - this.startedAt : this.position
  }

  get ended() {
    return this.time >= this.buffer.duration
  }

  setTrack(buffer) {
    this.pause()
    this.buffer = buffer
    this.position = 0
  }

  play() {
    this.context.resume()
    this.source = this.context.createBufferSource()
    this.source.buffer = this.buffer
    this.source.connect(this.analyser)
    this.source.start(0, this.position)
    this.startedAt = this.context.currentTime - this.position
  }

  pause() {
    if (!this.source) return
    this.position = this.time
    this.source.stop()
    this.source.disconnect()
    this.source = null
  }

  getLevel(hertz) {
    this.analyser.getByteFrequencyData(this.spectrum)
    return this.spectrum[Math.round((hertz * this.analyser.fftSize) / this.context.sampleRate)]
  }
}

// A kick is a level above the threshold and above the last kick, which fades away over time.
export class KickDetector {
  constructor({ threshold, decay }) {
    this.threshold = this.current = threshold
    this.decay = decay
  }

  update(level) {
    if (level >= this.current && level >= this.threshold) {
      this.current = level
      return true
    }
    this.current -= this.decay
    return false
  }
}
