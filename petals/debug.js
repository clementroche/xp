// A panel that takes apart the sound of the valley. Each layer has a switch, a graph of how loud it is,
// and a solo that keeps only that layer. #debug in the address opens it. Only on a local address.
import { RIVER } from './sound.js'

const SECONDS = 4 // shown by the graphs
const DECIBELS = [-70, -20]

// A row can hold several layers
const ROWS = [
  { name: 'Breeze', detail: 'Low wind, always there', color: '#b9e35c', keys: ['breeze'] },
  { name: 'Gusts', detail: 'Wind of the pointer and the scroll', color: '#fff', keys: ['gust'] },
  { name: 'Birds', detail: 'A few calls every 2 to 9 seconds', color: '#ffc83d', keys: ['birds'] },
  { name: 'River', detail: 'All of its layers', color: '#5cc2ff', keys: Object.keys(RIVER) },
  ...Object.entries(RIVER).map(([key, { name, frequency }]) => ({
    name,
    detail: `Noise around ${frequency} Hz`,
    color: '#5cc2ff',
    keys: [key],
    isPart: true,
  })),
]

const STYLE = `
  * { box-sizing: border-box; }
  button { border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  :focus-visible { outline: 1px solid #fff; outline-offset: 2px; }
  .toggle, .panel { position: fixed; right: 12px; background: rgb(12 12 12 / 0.85); color: #fff; }
  .toggle { bottom: 12px; height: 40px; padding: 0 12px; font-size: 14px; }
  .panel {
    top: 64px; width: 300px; max-width: calc(100% - 24px); max-height: calc(100% - 128px);
    overflow: auto; overscroll-behavior: contain; padding: 4px 16px 16px; font-size: 13px;
  }
  .panel[hidden] { display: none; }
  .row { padding-top: 12px; }
  .part { margin-left: 24px; }
  .head { display: flex; align-items: center; gap: 8px; }
  label { display: flex; flex: 1; align-items: center; gap: 8px; min-height: 28px; cursor: pointer; }
  input { width: 16px; height: 16px; margin: 0; accent-color: var(--color); }
  .solo { min-height: 28px; padding: 0 10px; border: 1px solid rgb(255 255 255 / 0.3); }
  .solo[aria-pressed='true'] { background: var(--color); color: #000; }
  .detail { margin: 0 0 4px; color: rgb(255 255 255 / 0.65); }
  .off { opacity: 0.5; }
  canvas { display: block; width: 100%; height: 24px; }
`

export function createDebugger(sound) {
  const host = document.createElement('div')
  host.dataset.lenisPrevent = ''
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `
    <style>${STYLE}</style>
    <button type="button" class="toggle">Debug</button>
    <div class="panel">
      ${ROWS.map(
        ({ name, detail, color, isPart }) => `
        <div class="row ${isPart ? 'part' : ''}" style="--color: ${color}">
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
  const keys = new Set(ROWS.flatMap((row) => row.keys))
  const on = new Set(keys)
  let solo = null

  function update() {
    const isHeard = (key) => (solo ? solo.keys.includes(key) : on.has(key))
    for (const key of keys) sound.setLayer(key, isHeard(key))
    for (const row of rows) {
      const count = row.keys.filter((key) => on.has(key)).length
      row.checkbox.checked = count === row.keys.length
      row.checkbox.indeterminate = count > 0 && count < row.keys.length
      row.button.setAttribute('aria-pressed', solo === row)
      row.element.classList.toggle('off', !row.keys.some(isHeard))
    }
  }

  for (const row of rows) {
    row.checkbox.addEventListener('change', () => {
      for (const key of row.keys) {
        if (row.checkbox.checked) on.add(key)
        else on.delete(key)
      }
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
      const { context } = sound.layers.breeze
      row.analyser = new AnalyserNode(context, { fftSize: 2048 })
      row.samples = new Float32Array(row.analyser.fftSize)
      for (const key of row.keys) sound.layers[key].connect(row.analyser)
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
    if (panel.hidden) return
    for (const row of rows) {
      row.history.push({ time: now, level: getLevel(row) })
      while (row.history[0].time < now - SECONDS * 1000) row.history.shift()
      draw(row, now)
    }
    requestAnimationFrame(frame)
  }

  function open(isOpen) {
    panel.hidden = !isOpen
    toggle.setAttribute('aria-expanded', isOpen)
    if (isOpen) requestAnimationFrame(frame)
  }

  toggle.addEventListener('click', () => open(panel.hidden))
  update()
  open(location.hash === '#debug')
}
