// A panel that takes apart the sound of the tape. Each layer has a switch, a graph of how loud it is,
// and a solo that keeps only that layer. Those that wait for something to happen can be tried at once.
// Its button shows the frame rate. #debug in the address opens it. Only on a local address.

const SECONDS = 4 // shown by the graphs
const DECIBELS = [-70, -20]

const ROWS = [
  { key: 'hiss', name: 'Hiss', detail: 'Tape noise, always there', color: '#fff' },
  { key: 'hum', name: 'Hum', detail: 'The TV, always there', color: '#ffc83d' },
  {
    key: 'tracking',
    name: 'Tracking',
    detail: 'The band that goes up the screen',
    color: '#5cc2ff',
  },
  {
    key: 'dropouts',
    name: 'Dropouts',
    detail: 'Small ticks, more when it skips',
    color: '#b9e35c',
  },
  { key: 'glitch', name: 'Glitch', detail: 'The start and each click', color: '#ff5c8a' },
  { key: 'hits', name: 'Hits', detail: 'Solids, each with its own note', color: '#c59bff' },
]

const STYLE = `
  * { box-sizing: border-box; }
  button { border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  :focus-visible { outline: 1px solid #fff; outline-offset: 2px; }
  .toggle, .panel { position: fixed; right: 12px; background: rgb(12 12 12 / 0.85); color: #fff; }
  .toggle { bottom: 12px; height: 40px; padding: 0 12px; font-size: 14px; font-variant-numeric: tabular-nums; }
  .panel {
    top: 136px; width: 320px; max-width: calc(100% - 24px); max-height: calc(100% - 200px);
    overflow: auto; overscroll-behavior: contain; padding: 4px 16px 16px; font-size: 13px;
  }
  .panel[hidden] { display: none; }
  .row { padding-top: 12px; }
  .head { display: flex; align-items: center; gap: 8px; }
  label { display: flex; flex: 1; align-items: center; gap: 8px; min-height: 28px; cursor: pointer; }
  input { width: 16px; height: 16px; margin: 0; accent-color: var(--color); }
  .solo, .try { min-height: 28px; padding: 0 10px; border: 1px solid rgb(255 255 255 / 0.3); }
  .solo[aria-pressed='true'] { background: var(--color); color: #000; }
  .detail { margin: 0 0 4px; color: rgb(255 255 255 / 0.65); }
  .off { opacity: 0.5; }
  canvas { display: block; width: 100%; height: 24px; }
`

// `tries` has what makes some layers play, by key
export function createDebugger(sound, tries) {
  const host = document.createElement('div')
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `
    <style>${STYLE}</style>
    <button type="button" class="toggle" aria-label="Debug">Debug</button>
    <div class="panel">
      ${ROWS.map(
        ({ key, name, detail, color }) => `
        <div class="row" style="--color: ${color}">
          <div class="head">
            <label><input type="checkbox" />${name}</label>
            ${key in tries ? `<button type="button" class="try" aria-label="Try ${name}">Try</button>` : ''}
            <button type="button" class="solo" aria-label="Solo ${name}">Solo</button>
          </div>
          <p class="detail">${detail}</p>
          <canvas></canvas>
        </div>`,
      ).join('')}
    </div>`
  document.body.append(host)

  const panel = root.querySelector('.panel')
  const toggle = root.querySelector('.toggle')
  const elements = root.querySelectorAll('.row')
  const rows = ROWS.map((row, i) => ({
    ...row,
    element: elements[i],
    checkbox: elements[i].querySelector('input'),
    button: elements[i].querySelector('.solo'),
    canvas: elements[i].querySelector('canvas'),
    history: [],
  }))
  let frames = 0
  let counted = performance.now()

  // Twice a second
  function updateStats(now) {
    frames++
    if (now - counted < 500) return
    const rate = Math.round((frames * 1000) / (now - counted))
    frames = 0
    counted = now
    toggle.textContent = `${rate} fps`
  }

  const on = new Set(rows)
  let solo = null

  function update() {
    for (const row of rows) {
      const isHeard = solo ? solo === row : on.has(row)
      sound.setLayer(row.key, isHeard)
      row.checkbox.checked = on.has(row)
      row.button.setAttribute('aria-pressed', solo === row)
      row.element.classList.toggle('off', !isHeard)
    }
  }

  for (const row of rows) {
    row.checkbox.addEventListener('change', () => {
      if (row.checkbox.checked) on.add(row)
      else on.delete(row)
      update()
    })
    row.element.querySelector('.try')?.addEventListener('click', tries[row.key])
    row.button.addEventListener('click', () => {
      solo = solo === row ? null : row
      update()
    })
  }

  // How loud a row is now, from 0 to 1. It listens after the switches.
  function getLevel(row) {
    if (!sound.isOn) return 0
    if (!row.analyser) {
      const layer = sound.layers[row.key]
      row.analyser = new AnalyserNode(layer.context, { fftSize: 2048 })
      row.samples = new Float32Array(row.analyser.fftSize)
      layer.connect(row.analyser)
    }
    row.analyser.getFloatTimeDomainData(row.samples)
    const power = row.samples.reduce((sum, sample) => sum + sample * sample, 0) / row.samples.length
    const [quiet, loud] = DECIBELS
    return Math.min(Math.max((10 * Math.log10(power + 1e-12) - quiet) / (loud - quiet), 0), 1)
  }

  function draw({ canvas, history, color }, now) {
    const { clientWidth: width, clientHeight: height } = canvas
    const ratio = window.devicePixelRatio
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    const context = canvas.getContext('2d')
    context.scale(ratio, ratio)
    context.fillStyle = color
    context.beginPath()
    const x = (time) => width * (1 - (now - time) / 1000 / SECONDS)
    context.moveTo(x(history[0].time), height)
    for (const { time, level } of history)
      context.lineTo(x(time), height - 1 - level * (height - 1))
    context.lineTo(width, height)
    context.fill()
    context.fillRect(0, height - 1, width, 1)
  }

  function frame(now) {
    requestAnimationFrame(frame)
    updateStats(now)
    if (panel.hidden) return
    for (const row of rows) {
      row.history.push({ time: now, level: getLevel(row) })
      while (row.history[0].time < now - SECONDS * 1000) row.history.shift()
      draw(row, now)
    }
  }

  function open(isOpen) {
    panel.hidden = !isOpen
    toggle.setAttribute('aria-expanded', isOpen)
  }

  toggle.addEventListener('click', () => open(panel.hidden))
  update()
  open(location.hash === '#debug')
  requestAnimationFrame(frame)
}
