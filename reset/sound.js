import { load } from './models.js'

const DASHES = ['dash-1', 'dash-2', 'dash-3', 'dash-4']
// What plays in the background of each stage, and how loud
const LOOPS = {
  intro: { intro: 0.65 },
  level: { music: 0.65, factory: 1 },
}
const SOUNDS = [
  ...Object.values(LOOPS).flatMap(Object.keys),
  ...DASHES,
  ...['post', 'click', 'hover', 'enter', 'level'],
]
const FADE = 0.4 // seconds

// The ad has its own tune, which is as annoying as it gets
const NOTE = 0.11 // seconds
const TUNE = [
  72, 76, 79, 84, 79, 76, 72, 76, 74, 77, 81, 86, 81, 77, 74, 77, 71, 74, 79, 83, 79, 74, 71, 74, 72, 76, 79, 84, 88,
  84, 79, 84,
]
const FAIL = [67, 66, 65, 64, 64, 64]

function createTune(context, notes) {
  const { sampleRate } = context
  const length = Math.round(NOTE * sampleRate)
  const buffer = new AudioBuffer({ length: length * notes.length, sampleRate })
  const samples = buffer.getChannelData(0)
  notes.forEach((note, i) => {
    const frequency = 440 * 2 ** ((note - 69) / 12)
    for (let j = 0; j < length; j++) {
      const time = j / sampleRate
      const wave = Math.sign(Math.sin(2 * Math.PI * frequency * time))
      samples[i * length + j] = wave * Math.exp(-time * 14) * Math.min(j / 60, 1)
    }
  })
  return buffer
}

// `volume` goes from 0 to 1
export function createSound(volume) {
  const files = SOUNDS.map(async (name) => [name, await (await load(`sounds/${name}.mp3`)).arrayBuffer()])
  for (const file of files) file.catch(() => {}) // handled when the sound starts
  const buffers = {}
  let context
  let output
  let background // the loops of the stage
  let stage
  let loops = [] // that are playing
  let ad // its tune, while it plays
  let isAd = false

  const getGain = () => volume ** 2

  function play(name, { gain = 1, loop = false, to = output } = {}) {
    if (!buffers[name]) return
    const source = new AudioBufferSourceNode(context, { buffer: buffers[name], loop })
    const level = new GainNode(context, { gain })
    source.connect(level).connect(to)
    source.start()
    return { source, level }
  }

  function playLoop(name) {
    const gain = LOOPS[stage]?.[name]
    const loop = gain && play(name, { gain, loop: true, to: background })
    if (loop) loops.push(loop)
  }

  function updateAd() {
    if (!context) return
    background.gain.setTargetAtTime(isAd ? 0 : 1, context.currentTime, 0.1)
    ad?.source.stop()
    ad = isAd ? play('tune', { gain: 0.12, loop: true }) : undefined
  }

  // Quiet while the page is hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) context?.suspend()
    else context?.resume()
  })

  return {
    // Browsers only allow sound after a click, a tap or a key
    async start() {
      if (context) {
        // The first key may not have been enough, like Escape
        if (context.state !== 'running' && !document.hidden) context.resume()
        return
      }
      context = new AudioContext()
      output = new GainNode(context, { gain: getGain() })
      output.connect(context.destination)
      background = new GainNode(context)
      background.connect(output)
      buffers.tune = createTune(context, TUNE)
      buffers.fail = createTune(context, FAIL)
      updateAd()
      const loaded = files.map(async (file) => {
        const [name, data] = await file
        buffers[name] = await context.decodeAudioData(data)
        playLoop(name)
      })
      for (const result of await Promise.allSettled(loaded)) {
        if (result.status === 'rejected') console.error(result.reason)
      }
    },

    play,

    setStage(name) {
      stage = name
      for (const { source, level } of loops) {
        level.gain.setTargetAtTime(0, context.currentTime, FADE)
        source.stop(context.currentTime + FADE * 6)
      }
      loops = []
      for (const loop in LOOPS[stage]) playLoop(loop)
    },

    // The ad replaces the background of the stage, which goes on afterwards
    setAd(value) {
      isAd = value
      updateAd()
    },

    dash() {
      play(DASHES[Math.floor(Math.random() * DASHES.length)])
    },

    setVolume(value) {
      volume = value
      output?.gain.setTargetAtTime(getGain(), context.currentTime, 0.05)
    },
  }
}
