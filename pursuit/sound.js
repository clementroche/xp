// Plays the track, and listens to it.

const BAR = (60 / 109) * 4 // seconds, at the 109 bpm of the track

// When the camera cuts to the face, and when the statue explodes
export const CUES = { closeUp: BAR * 8, explosion: BAR * 16 }

// What is heard in the track, in hertz. The beat is the clap, where it is the only loud sound.
export const BANDS = {
  bass: [30, 100],
  synths: [400, 5000],
  hats: [6500, 11000],
  beat: [8000, 10000],
}
const MAKEUP = { bass: 1.5, synths: 1.5, hats: 4, beat: 4 } // of the volume, when heard alone

export class Sound {
  constructor(volume) {
    this.context = new AudioContext()
    this.output = this.context.createGain()
    this.output.gain.value = volume
    this.output.connect(this.context.destination)

    this.analyser = this.context.createAnalyser()
    this.analyser.smoothingTimeConstant = 0
    this.analyser.fftSize = 2048
    this.analyser.connect(this.output)
    this.decibels = new Float32Array(this.analyser.frequencyBinCount)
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

  // `parts` are the [from, to] seconds of the track to play, one after the other.
  async setTrack(buffer, parts) {
    const edited = parts ? this.edit(buffer, parts) : buffer
    const beats = await findBeats(edited)
    this.pause()
    this.buffer = edited
    this.beats = beats
    this.position = 0
    this.loudest = { bass: 0, synths: 0, hats: 0, beat: 0 }
  }

  edit(buffer, parts) {
    const { numberOfChannels, sampleRate, length } = buffer
    const ranges = parts.map((part) =>
      part.map((t) => Math.min(Math.round(t * sampleRate), length)),
    )
    const total = ranges.reduce((sum, [from, to]) => sum + to - from, 0)
    const edited = this.context.createBuffer(numberOfChannels, total, sampleRate)
    for (let channel = 0; channel < numberOfChannels; channel++) {
      let at = 0
      for (const [from, to] of ranges) {
        edited.copyToChannel(buffer.getChannelData(channel).subarray(from, to), channel, at)
        at += to - from
      }
    }
    return edited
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

  stop() {
    this.pause()
    this.position = 0
  }

  seek(time) {
    this.pause()
    this.position = time
    this.play()
  }

  // Lets only one band be heard, or everything again without a name. The analysers still get it all.
  solo(name) {
    this.analyser.disconnect()
    this.filters?.at(-1).disconnect()
    this.filters = null
    if (!name) {
      this.analyser.connect(this.output)
      return
    }
    const [from, to] = BANDS[name]
    // Twice each, for a clean cut
    this.filters = ['highpass', 'highpass', 'lowpass', 'lowpass'].map((type) => {
      const filter = this.context.createBiquadFilter()
      filter.type = type
      filter.frequency.value = type === 'highpass' ? from : to
      return filter
    })
    const makeup = this.context.createGain()
    makeup.gain.value = MAKEUP[name]
    this.filters.push(makeup)
    this.filters.reduce((previous, node) => previous.connect(node), this.analyser)
    makeup.connect(this.output)
  }

  // How loud each band is now, from 0 to 1, the loudest it has been in this track
  getBands() {
    this.analyser.getFloatFrequencyData(this.decibels)
    const levels = {}
    for (const [name, range] of Object.entries(BANDS)) {
      const [from, to] = range.map((hertz) =>
        Math.round((hertz * this.analyser.fftSize) / this.context.sampleRate),
      )
      let power = 0
      for (let i = from; i <= to; i++) power += 10 ** (this.decibels[i] / 10)
      const level = Math.sqrt(power)
      this.loudest[name] = Math.max(this.loudest[name], level)
      levels[name] = level && level / this.loudest[name]
    }
    return levels
  }
}

// A hit is a level that rises well above the previous ones, which fade away over time.
export class HitDetector {
  constructor({ rise, fade }) {
    this.rise = rise
    this.fade = fade // per second
    this.recent = 0
    this.isRising = false
  }

  update(level, delta) {
    this.recent *= Math.exp(-delta * this.fade)
    const wasRising = this.isRising
    this.isRising = level > this.recent + this.rise
    this.recent = Math.max(this.recent, level)
    return this.isRising && !wasRising
  }
}

const BEAT_RATE = 24000 // samples per second, enough for the band of the beat
const BEAT_STEP = 0.005 // seconds
const BEAT = { range: 13, rise: 3, fade: 10, gap: 0.09 } // decibels, fade per second, gap in seconds

// The sharp cut of a Butterworth filter of the 8th order, as biquads. Their Q is in decibels.
const SHARP = [0.51, 0.601, 0.9, 2.563].map((q) => 20 * Math.log10(q))

// The times of the beats in a track, in seconds. It listens to the whole track at once, so they are the
// same on every screen, slow or fast. A beat is almost as loud as the loudest one, and louder than the
// memory of the previous one, which fades away over time.
export async function findBeats(buffer) {
  const context = new OfflineAudioContext(1, Math.ceil(buffer.duration * BEAT_RATE), BEAT_RATE)
  const source = context.createBufferSource()
  source.buffer = buffer
  let node = source
  for (const [i, type] of ['highpass', 'lowpass'].entries()) {
    for (const q of SHARP) {
      const filter = context.createBiquadFilter()
      filter.type = type
      filter.frequency.value = BANDS.beat[i]
      filter.Q.value = q
      node = node.connect(filter)
    }
  }
  node.connect(context.destination)
  source.start()
  const samples = (await context.startRendering()).getChannelData(0)

  const size = BEAT_STEP * BEAT_RATE
  const powers = Array.from({ length: Math.floor(samples.length / size) }, (_, i) => {
    let power = 0
    for (let j = i * size; j < (i + 1) * size; j++) power += samples[j] ** 2
    return power / size
  })
  // Smoothed over the last 4 steps
  const levels = powers.map((power, i) => {
    const [a = 0, b = 0, c = 0] = [powers[i - 1], powers[i - 2], powers[i - 3]]
    return 10 * Math.log10((power + c) * 0.138 + (a + b) * 0.362)
  })
  const loudest = levels.reduce((max, level) => Math.max(max, level), -Infinity)

  const beats = []
  let recent = -Infinity
  let wasRising = false
  levels.forEach((level, i) => {
    const time = i * BEAT_STEP
    recent -= BEAT.fade * BEAT_STEP
    const isRising = level > recent + BEAT.rise && level > loudest - BEAT.range
    if (isRising && !wasRising && !(time - beats.at(-1) < BEAT.gap)) beats.push(time)
    wasRising = isRising
    recent = Math.max(recent, level)
  })
  return beats
}
