// The tool that scratches the metal. Everything is synthesized, there is nothing to load.

const VOLUME = 0.5
const FULL_SPEED = 220 // mm per second

export class Scratch {
  constructor() {
    const context = (this.context = new AudioContext())
    const buffer = context.createBuffer(1, 2 * context.sampleRate, context.sampleRate)
    const channel = buffer.getChannelData(0)
    // Grains, not a hiss: the tip skips on the metal
    let grain = 0
    for (let i = 0; i < channel.length; i++) {
      if (Math.random() < 0.02) grain = Math.random() ** 3
      channel[i] = (Math.random() * 2 - 1) * (0.15 + grain)
    }
    this.source = new AudioBufferSourceNode(context, { buffer, loop: true })
    this.gain = new GainNode(context, { gain: 0 })
    this.gain.connect(context.destination)
    this.tone = new BiquadFilterNode(context, { type: 'bandpass', frequency: 3000, Q: 0.8 })
    this.source
      .connect(this.tone)
      .connect(new GainNode(context, { gain: 0.5 }))
      .connect(this.gain)
    // The plaque rings, like any thin plate
    for (const [frequency, gain] of [
      [870, 0.5],
      [2310, 0.7],
      [4480, 0.5],
    ]) {
      const ring = new BiquadFilterNode(context, { type: 'bandpass', frequency, Q: 30 })
      this.source.connect(ring).connect(new GainNode(context, { gain })).connect(this.gain)
    }
    this.source.start()
  }

  // Called on each frame, with the speed of the tool in mm per second.
  update(speed) {
    const amount = Math.min(speed / FULL_SPEED, 1)
    const { currentTime } = this.context
    this.gain.gain.setTargetAtTime(VOLUME * Math.sqrt(amount), currentTime, 0.02)
    this.tone.frequency.setTargetAtTime(1800 + 2600 * amount, currentTime, 0.04)
  }
}
