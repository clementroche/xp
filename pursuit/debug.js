// A panel that takes apart what moves the statue and its shards. Each signal has a switch, a graph of
// what is heard, and a solo that keeps only its movement and its part of the sound. #debug in the
// address opens it. It only exists on a local address, so never in production.
import { BANDS } from './sound.js'

const SECONDS = 4 // shown by the graphs
const HERTZ = [25, 12000] // shown by the spectrum
const DECIBELS = [-100, -20]
const SIGNALS = {
  zoom: {
    name: 'Statue zoom',
    color: '#ffc83d',
    source: 'Same clap as the main beat',
    effect: 'jumps close',
  },
  beat: {
    name: 'Main beat',
    color: '#fff',
    effect: 'whole cloud bursts',
  },
  bass: { name: 'Bass', color: '#ff7a59', effect: 'cloud swells' },
  synths: { name: 'Synths', color: '#5cc2ff', effect: 'cloud whirls' },
  hats: { name: 'Hi-hats', color: '#b9e35c', effect: 'a few pieces pop out' },
}

const STYLE = `
  * { box-sizing: border-box; }
  button { border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  :focus-visible { outline: 1px solid #fff; outline-offset: 2px; }
  .toggle { position: absolute; right: 12px; bottom: 12px; height: 48px; padding: 0 12px; opacity: 0.6; }
  .toggle:is(:hover, [aria-expanded='true']) { opacity: 1; }
  .panel {
    position: absolute; top: 12px; right: 12px; width: 320px; max-width: calc(100% - 24px);
    max-height: calc(100% - 84px); overflow: auto; padding: 12px 16px 16px;
    background: rgb(12 12 12 / 0.85); font-size: 13px;
  }
  .panel[hidden] { display: none; }
  canvas { display: block; width: 100%; height: 32px; }
  .spectrum { height: 56px; }
  .shots { display: flex; gap: 4px; margin: 4px 0 12px; }
  .shots button { flex: 1; min-height: 28px; padding: 0; background: rgb(255 255 255 / 0.1); }
  .shots [aria-current='true'] { background: #fff; color: #000; }
  .row { padding-top: 12px; }
  .head { display: flex; align-items: center; gap: 8px; }
  label { display: flex; flex: 1; align-items: center; gap: 8px; min-height: 28px; cursor: pointer; }
  [type='checkbox'] { width: 16px; height: 16px; margin: 0; accent-color: var(--color); }
  .solo { min-height: 28px; padding: 0 10px; border: 1px solid rgb(255 255 255 / 0.3); }
  .solo[aria-pressed='true'] { background: var(--color); color: #000; }
  .detail { margin: 0 0 4px; color: rgb(255 255 255 / 0.65); }
  .off canvas { opacity: 0.25; }
  .seek { display: flex; align-items: center; gap: 12px; font-variant-numeric: tabular-nums; }
  [type='range'] { flex: 1; min-width: 0; height: 28px; margin: 0; accent-color: #fff; cursor: pointer; }
  [type='range']:disabled { opacity: 0.3; cursor: default; }
`

const IS_LOCAL = /(^|\.)local(host)?$|^127\.0\.0\.1$/.test(location.hostname)

const formatTime = (time) =>
  `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`

// As sharp as the screen, and empty
function clear(canvas) {
  const { clientWidth: width, clientHeight: height } = canvas
  const ratio = window.devicePixelRatio
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const context = canvas.getContext('2d')
  context.scale(ratio, ratio)
  return { context, width, height }
}

export class Debugger {
  // `onSolo` gets the name of a signal, or null. `onSeek` gets seconds.
  constructor({ onSolo, onSeek }) {
    this.onSeek = onSeek
    this.solo = null
    this.history = []

    const host = document.createElement('div')
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = `
      <style>${STYLE}</style>
      <button type="button" class="toggle">Debug</button>
      <div class="panel">
        <div class="seek">
          <input type="range" min="0" step="0.1" value="0" aria-label="Position in the track" disabled />
          <span>0:00</span>
        </div>
        <div class="shots"></div>
        <canvas class="spectrum"></canvas>
        ${Object.entries(SIGNALS)
          .map(([key, { name, color, source, effect }]) => {
            const from = source ?? `${BANDS[key].join(' to ')} Hz`
            return `<div class="row" data-signal="${key}" style="--color: ${color}">
              <div class="head">
                <label><input type="checkbox" checked />${name}</label>
                <button type="button" class="solo" aria-label="Solo ${name}" aria-pressed="false">Solo</button>
              </div>
              <p class="detail">${from}: ${effect}</p>
              <canvas></canvas>
            </div>`
          })
          .join('')}
      </div>`
    if (IS_LOCAL) document.body.append(host)

    this.panel = root.querySelector('.panel')
    this.position = root.querySelector('[type=range]')
    this.clock = root.querySelector('.seek span')
    this.shots = root.querySelector('.shots')
    this.spectrum = root.querySelector('.spectrum')
    this.rows = [...root.querySelectorAll('.row')].map((element) => ({
      element,
      key: element.dataset.signal,
      checkbox: element.querySelector('input'),
      button: element.querySelector('.solo'),
      canvas: element.querySelector('canvas'),
    }))

    const toggle = root.querySelector('.toggle')
    const open = (isOpen) => {
      this.panel.hidden = !isOpen
      toggle.setAttribute('aria-expanded', isOpen)
    }
    open(IS_LOCAL && location.hash === '#debug')
    toggle.addEventListener('click', () => open(this.panel.hidden))
    this.position.addEventListener('input', () => onSeek(this.position.valueAsNumber))
    for (const { key, checkbox, button } of this.rows) {
      checkbox.addEventListener('change', () => this.updateRows())
      button.addEventListener('click', () => {
        this.solo = this.solo === key ? null : key
        this.updateRows()
        onSolo(this.solo)
      })
    }
  }

  // The cuts of the camera, as { name, from, seek }. `seek` is where a click goes.
  setShots(shots) {
    this.shots.replaceChildren(
      ...shots.map(({ name, from, seek }) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = `${name} ${formatTime(from)}`
        button.dataset.from = from
        button.addEventListener('click', () => this.onSeek(seek))
        return button
      }),
    )
  }

  // Whether a signal may move anything
  isOn(key) {
    if (this.solo) return this.solo === key
    return this.rows.find((row) => row.key === key).checkbox.checked
  }

  updateRows() {
    for (const { element, key, button } of this.rows) {
      element.classList.toggle('off', !this.isOn(key))
      button.setAttribute('aria-pressed', this.solo === key)
    }
  }

  // `signals` has the level of each one from 0 to 1, `hits` the names of those that hit just now
  update(sound, signals, hits) {
    const { time } = sound
    const isBack = this.history.length && time < this.history.at(-1).time
    if (isBack) this.history = []
    this.history.push({ time, signals: { ...signals }, hits: [...hits] })
    while (this.history[0].time < time - SECONDS) this.history.shift()
    if (this.panel.hidden) return

    this.position.disabled = false
    this.position.max = sound.buffer.duration
    this.position.value = time
    this.clock.textContent = formatTime(time)
    const shots = [...this.shots.children]
    const current = shots.findLast((shot) => time >= shot.dataset.from)
    for (const shot of shots) shot.setAttribute('aria-current', shot === current)
    this.drawSpectrum(sound)
    for (const row of this.rows) this.drawSignal(row, time)
  }

  drawSignal({ key, canvas }, now) {
    const { context, width, height } = clear(canvas)
    const x = (time) => width * (1 - (now - time) / SECONDS)
    context.fillStyle = context.strokeStyle = SIGNALS[key].color
    context.globalAlpha = 0.35
    context.beginPath()
    context.moveTo(x(this.history[0].time), height)
    for (const { time, signals } of this.history) {
      context.lineTo(x(time), height * (1 - signals[key] * 0.8))
    }
    context.lineTo(width, height)
    context.fill()
    context.globalAlpha = 1
    for (const { time, hits } of this.history) {
      if (hits.includes(key)) context.fillRect(x(time) - 1, 0, 2, height)
    }
    context.fillRect(0, height - 1, width, 1)
  }

  // The whole sound, from low to high, with the band that each signal listens to
  drawSpectrum({ decibels, analyser, context: { sampleRate } }) {
    const { context, width, height } = clear(this.spectrum)
    const [low, high] = HERTZ.map(Math.log)
    const x = (hertz) => (width * (Math.log(hertz) - low)) / (high - low)
    const [quiet, loud] = DECIBELS
    const curve = new Path2D()
    curve.moveTo(0, height)
    for (let i = 1; i < decibels.length; i++) {
      const level = Math.min(Math.max((decibels[i] - quiet) / (loud - quiet), 0), 1)
      curve.lineTo(x((i * sampleRate) / analyser.fftSize), height * (1 - level))
    }
    curve.lineTo(width, height)
    context.fillStyle = 'rgb(255 255 255 / 0.25)'
    context.fill(curve)
    context.save()
    context.clip(curve)
    for (const [key, [from, to]] of Object.entries(BANDS)) {
      context.globalAlpha = this.isOn(key) ? 1 : 0.25
      context.fillStyle = SIGNALS[key].color
      context.fillRect(x(from), 0, x(to) - x(from), height)
    }
    context.restore()
  }
}
