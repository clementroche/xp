// Plays the track, and listens to it.

const BAR = (60 / 109) * 4 // seconds, at the 109 bpm of the track

// When the camera cuts to the face, and when the statue explodes
export const CUES = { closeUp: BAR * 8, explosion: BAR * 16 }

// What is heard in the track, in hertz
export const BANDS = { bass: [30, 100], synths: [400, 5000], hats: [6500, 11000] }
const MAKEUP = { bass: 1.5, synths: 1.5, hats: 4 } // of the volume, when heard alone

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

    // Sharper, to tell the bands apart
    this.bands = this.context.createAnalyser()
    this.bands.smoothingTimeConstant = 0
    this.bands.fftSize = 2048
    this.bands.connect(this.analyser)
    this.decibels = new Float32Array(this.bands.frequencyBinCount)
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
  setTrack(buffer, parts) {
    this.pause()
    this.buffer = parts ? this.edit(buffer, parts) : buffer
    this.position = 0
    this.loudest = { bass: 0, synths: 0, hats: 0 }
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
    this.source.connect(this.bands)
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

  getLevel(hertz) {
    this.analyser.getByteFrequencyData(this.spectrum)
    return this.spectrum[Math.round((hertz * this.analyser.fftSize) / this.context.sampleRate)]
  }

  // How loud each band is now, from 0 to 1, the loudest it has been in this track
  getBands() {
    this.bands.getFloatFrequencyData(this.decibels)
    const levels = {}
    for (const [name, range] of Object.entries(BANDS)) {
      const [from, to] = range.map((hertz) =>
        Math.round((hertz * this.bands.fftSize) / this.context.sampleRate),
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
