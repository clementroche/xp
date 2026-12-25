// A panel that looks at the valley from other cameras, and takes apart its sound. Its button shows the
// frame rate. The plants stay the ones that the camera of the valley draws, so it shows where they stop.
// Each layer of the sound has a switch, a graph of how loud it is, and a solo that keeps only that layer.
// #debug in the address opens it. Only on a local address.

const SECONDS = 4 // shown by the graphs
const DECIBELS = [-70, -20]

// Places from the camera of the valley, that looks towards -z
const VIEWS = {
  Valley: undefined,
  Above: { eye: [0, 260, 70], target: [0, 0, -135] },
  Side: { eye: [270, 90, -60], target: [0, 0, -150] },
  Edge: { eye: [0, 45, -190], target: [0, 5, -290] },
}

const ROWS = [
  { key: 'breeze', name: 'Breeze', detail: 'Low wind, always there', color: '#b9e35c' },
  { key: 'gust', name: 'Gusts', detail: 'Wind of the pointer and the scroll', color: '#fff' },
  { key: 'birds', name: 'Birds', detail: 'A few calls every 2 to 9 seconds', color: '#ffc83d' },
]

const STYLE = `
  * { box-sizing: border-box; }
  button { border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  :focus-visible { outline: 1px solid #fff; outline-offset: 2px; }
  .toggle, .panel { position: fixed; right: 12px; background: rgb(12 12 12 / 0.85); color: #fff; }
  .toggle { bottom: 12px; height: 40px; padding: 0 12px; font-size: 14px; font-variant-numeric: tabular-nums; }
  .panel {
    top: 64px; width: 300px; max-width: calc(100% - 24px); max-height: calc(100% - 128px);
    overflow: auto; overscroll-behavior: contain; padding: 4px 16px 16px; font-size: 13px;
  }
  .panel[hidden] { display: none; }
  .row { padding-top: 12px; }
  .head { display: flex; align-items: center; gap: 8px; }
  label { display: flex; flex: 1; align-items: center; gap: 8px; min-height: 28px; cursor: pointer; }
  input { width: 16px; height: 16px; margin: 0; accent-color: var(--color); }
  .solo { min-height: 28px; padding: 0 10px; border: 1px solid rgb(255 255 255 / 0.3); }
  .solo[aria-pressed='true'] { background: var(--color); color: #000; }
  .detail { margin: 0 0 4px; color: rgb(255 255 255 / 0.65); }
  .views { display: flex; margin: 12px 0 4px; border: 1px solid rgb(255 255 255 / 0.3); }
  .views button { flex: 1; min-height: 32px; padding: 0; }
  .views [aria-pressed='true'] { background: #fff; color: #000; }
  .stats { margin: 4px 0 0; font-variant-numeric: tabular-nums; }
  .off { opacity: 0.5; }
  canvas { display: block; width: 100%; height: 24px; }
`

export function createDebugger(sound, count) {
  const host = document.createElement('div')
  host.dataset.lenisPrevent = ''
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `
    <style>${STYLE}</style>
    <button type="button" class="toggle" aria-label="Debug">Debug</button>
    <div class="panel">
      <div class="views" role="group" aria-label="Camera">
        ${Object.keys(VIEWS)
          .map((name) => `<button type="button">${name}</button>`)
          .join('')}
      </div>
      <label style="--color: #fff"><input type="checkbox" class="fog" />Fog in the other cameras</label>
      <p class="stats"></p>
      ${ROWS.map(
        ({ name, detail, color }) => `
        <div class="row" style="--color: ${color}">
          <div class="head">
            <label><input type="checkbox" />${name}</label>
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
  const views = [...root.querySelectorAll('.views button')]
  const fog = root.querySelector('.fog')
  const stats = root.querySelector('.stats')
  let view = 'Valley'
  let frames = 0
  let counted = performance.now()

  function setView(name) {
    view = name
    for (const button of views) button.setAttribute('aria-pressed', button.textContent === name)
  }
  for (const button of views) button.addEventListener('click', () => setView(button.textContent))
  setView(view)

  // Twice a second
  async function updateStats(now) {
    frames++
    if (now - counted < 500) return
    const rate = Math.round((frames * 1000) / (now - counted))
    frames = 0
    counted = now
    toggle.textContent = `${rate} fps`
    if (panel.hidden) return
    const { flowers, blades, drawCalls } = await count()
    const format = (number) => number.toLocaleString('en')
    stats.textContent = `${drawCalls} draw calls, ${format(blades)} blades, ${format(flowers)} flowers`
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
    for (const { time, level } of history) context.lineTo(x(time), height - 1 - level * (height - 1))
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

  return {
    // Where to look from, or nothing for the camera of the valley
    getView: () => VIEWS[view] && { ...VIEWS[view], hasFog: fog.checked },
  }
}
