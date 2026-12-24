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
    return this.time >= this.buffer.duration
  }

  // `parts` are the [from, to] seconds of the track to play, one after the other.
  setTrack(buffer, parts) {
    this.pause()
    this.buffer = parts ? this.edit(buffer, parts) : buffer
    this.position = 0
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
