const NAMES = [
  'music',
  'crash',
  'ready',
  'activated',
  'slide',
  'count-3',
  'count-2',
  'count-1',
  'momo-1',
  'momo-2',
  'momo-3',
  'romo',
  'repaired',
]

// A sound that can't be loaded is silent, so the rest goes on without it
async function load(context, name) {
  try {
    const response = await fetch(new URL(`./sounds/${name}.mp3`, import.meta.url))
    if (!response.ok) throw new Error(`${name}.mp3 is missing`)
    return await context.decodeAudioData(await response.arrayBuffer())
  } catch (error) {
    console.warn(error)
    return new AudioBuffer({ length: 1, sampleRate: context.sampleRate })
  }
}

// Suspended until `start`, that browsers only allow after a click, a tap or a key
export function createSound() {
  const context = new AudioContext()
  const output = new GainNode(context)
  output.connect(context.destination)
  const buffers = Object.fromEntries(NAMES.map((name) => [name, load(context, name)]))
  let isOn = true
  let isStarted = false

  const resume = () => {
    if (isStarted && context.state !== 'running') context.resume().catch(() => {})
  }

  // Quiet while the page is hidden. The mini-game follows this clock, so it waits too.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) context.suspend()
    else resume()
  })
  // Phones also stop it for a call, and only start it again after a touch
  for (const type of ['pointerup', 'keydown']) window.addEventListener(type, resume)

  return {
    get isOn() {
      return isOn
    },

    // Seconds, stopped while the page is hidden
    get time() {
      return context.currentTime
    },

    start() {
      isStarted = true
      resume()
    },

    load: (names) => Promise.all(names.map((name) => buffers[name])),

    toggle() {
      isOn = !isOn
      output.gain.setTargetAtTime(isOn ? 1 : 0, context.currentTime, 0.05)
    },

    async play(name, { volume = 1, loop = false, fadeIn = 0 } = {}) {
      const source = new AudioBufferSourceNode(context, { buffer: await buffers[name], loop })
      const gain = new GainNode(context, { gain: fadeIn ? 0 : volume })
      source.connect(gain).connect(output)
      const startedAt = context.currentTime
      if (fadeIn) gain.gain.setValueAtTime(0, startedAt).linearRampToValueAtTime(volume, startedAt + fadeIn)
      source.start(startedAt)
      // What is heard is late, up to a quarter of a second with Bluetooth
      const latency = context.outputLatency || 0
      return {
        // Of what is heard now
        get time() {
          return context.currentTime - startedAt - latency
        },
        stop(fade = 0.05) {
          // From where it is, even in the middle of the fade in
          const { value } = gain.gain
          gain.gain.cancelScheduledValues(context.currentTime)
          gain.gain.setValueAtTime(value, context.currentTime)
          gain.gain.setTargetAtTime(0, context.currentTime, fade / 3)
          source.stop(context.currentTime + fade * 2)
        },
      }
    },
  }
}
