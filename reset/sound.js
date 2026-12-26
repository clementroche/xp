import { load } from './models.js'

const DASHES = ['dash-1', 'dash-2', 'dash-3', 'dash-4']
const LOOPS = { music: 0.65, factory: 1 }
const SOUNDS = [...Object.keys(LOOPS), ...DASHES, 'post', 'click', 'hover']

// `volume` goes from 0 to 1
export function createSound(volume) {
  const files = SOUNDS.map(async (name) => [name, await (await load(`sounds/${name}.mp3`)).arrayBuffer()])
  for (const file of files) file.catch(() => {}) // handled when the sound starts
  const buffers = {}
  let context
  let output

  const getGain = () => volume ** 2

  function play(name, { gain = 1, loop = false } = {}) {
    if (!buffers[name]) return
    const source = new AudioBufferSourceNode(context, { buffer: buffers[name], loop })
    source.connect(new GainNode(context, { gain })).connect(output)
    source.start()
  }

  // Quiet while the page is hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) context?.suspend()
    else context?.resume()
  })

  return {
    // Browsers only allow sound after a click, a tap or a key
    async start() {
      if (context) return
      context = new AudioContext()
      output = new GainNode(context, { gain: getGain() })
      output.connect(context.destination)
      const loaded = files.map(async (file) => {
        const [name, data] = await file
        buffers[name] = await context.decodeAudioData(data)
        if (name in LOOPS) play(name, { gain: LOOPS[name], loop: true })
      })
      for (const result of await Promise.allSettled(loaded)) {
        if (result.status === 'rejected') console.error(result.reason)
      }
    },

    play,

    dash() {
      play(DASHES[Math.floor(Math.random() * DASHES.length)])
    },

    setVolume(value) {
      volume = value
      output?.gain.setTargetAtTime(getGain(), context.currentTime, 0.05)
    },
  }
}
