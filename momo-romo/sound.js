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

const load = async (context, name) => {
  const response = await fetch(new URL(`./sounds/${name}.mp3`, import.meta.url))
  return context.decodeAudioData(await response.arrayBuffer())
}

// Suspended until `start`, that browsers only allow after a click, a tap or a key
export function createSound() {
  const context = new AudioContext()
  const output = new GainNode(context)
  output.connect(context.destination)
  const buffers = Object.fromEntries(NAMES.map((name) => [name, load(context, name)]))
  for (const buffer of Object.values(buffers)) buffer.catch(() => {})
  let isOn = true

  // Quiet while the page is hidden. The mini-game follows this clock, so it waits too.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) context.suspend()
    else context.resume()
  })

  return {
    get isOn() {
      return isOn
    },

    // Seconds, stopped while the page is hidden
    get time() {
      return context.currentTime
    },

    start: () => context.resume(),
    load: () => Promise.all(Object.values(buffers)),

    toggle() {
      isOn = !isOn
      output.gain.setTargetAtTime(isOn ? 1 : 0, context.currentTime, 0.05)
    },

    async play(name, { volume = 1, loop = false, fadeIn = 0 } = {}) {
      const source = new AudioBufferSourceNode(context, { buffer: await buffers[name], loop })
      const gain = new GainNode(context, { gain: fadeIn ? 0 : volume })
      source.connect(gain).connect(output)
      const startedAt = context.currentTime
      if (fadeIn) gain.gain.linearRampToValueAtTime(volume, startedAt + fadeIn)
      source.start(startedAt)
      return {
        get time() {
          return context.currentTime - startedAt
        },
        stop(fade = 0.05) {
          gain.gain.cancelScheduledValues(context.currentTime)
          gain.gain.setTargetAtTime(0, context.currentTime, fade / 3)
          source.stop(context.currentTime + fade * 2)
        },
      }
    },
  }
}
