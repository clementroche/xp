// Plays the track, and listens to it.

const BAR = (60 / 109) * 4 // seconds, at the 109 bpm of the track

// When the camera cuts to the face, when it pulls back, and when the statue explodes
export const CUES = { closeUp: BAR * 8, pullBack: BAR * 16 - 0.5, explosion: BAR * 16 }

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
    return this.time >= (this.buffer.duration - this.start) / this.rate
  }

  // `start` crops the beginning, times are counted from there. `rate` is the speed.
  setTrack(buffer, { start = 0, rate = 1 }) {
    this.pause()
    this.buffer = buffer
    this.start = start
    this.rate = rate
    this.position = 0
  }

  play() {
    this.context.resume()
    this.source = this.context.createBufferSource()
    this.source.buffer = this.buffer
    this.source.playbackRate.value = this.rate
    this.source.connect(this.analyser)
    this.source.start(0, this.start + this.position * this.rate)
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
