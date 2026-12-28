// A panel that changes the characters, the grade and the edges, and shows each step of the shader under
// the portrait. Its button shows the frame rate. #debug in the address opens it. Only on a local address.

const RANGES = [
  ['opacity', 'Show the step', 0, 1],
  ['brightness', 'Brightness', 0, 3],
  ['contrast', 'Contrast', 0, 3],
  ['saturation', 'Saturation', 0, 2],
  ['gamma', 'Gamma', 0.25, 3],
  ['sigma', 'Edge blur', 0.3, 3],
  ['spread', 'Second blur', 1, 3],
  ['amount', 'Blur difference', 0, 2],
  ['threshold', 'Edge threshold', 0, 0.5],
  ['coverage', 'Edge coverage', 0, 1],
]

const STYLE = `
  * { box-sizing: border-box; }
  :focus-visible { outline: 1px solid #fff; outline-offset: 2px; }
  .toggle, .panel { position: fixed; right: 12px; background: rgb(12 12 12 / 0.85); color: #fff; font-family: system-ui, sans-serif; }
  .toggle { bottom: 12px; height: 40px; padding: 0 12px; border: 0; font-size: 14px; font-variant-numeric: tabular-nums; cursor: pointer; }
  .panel {
    bottom: 64px; width: 300px; max-width: calc(100% - 24px); max-height: calc(100% - 76px);
    overflow: auto; overscroll-behavior: contain; padding: 12px 16px; font-size: 13px;
  }
  .panel[hidden] { display: none; }
  label { display: grid; grid-template-columns: 104px 1fr 40px; align-items: center; gap: 8px; min-height: 28px; }
  select { grid-column: 2 / -1; background: #222; color: inherit; border: 0; padding: 4px; font: inherit; }
  input { width: 100%; margin: 0; accent-color: #fff; }
  output { text-align: right; font-variant-numeric: tabular-nums; }
`

// `lists` has the choices of `charset` and `view`
export function createDebugger(settings, lists) {
  const host = document.createElement('div')
  const root = host.attachShadow({ mode: 'open' })
  const createSelect = (key, name) => `
    <label>${name}<select name="${key}">
      ${lists[key].map((value) => `<option>${value}</option>`).join('')}
    </select></label>`
  root.innerHTML = `
    <style>${STYLE}</style>
    <button type="button" class="toggle">Debug</button>
    <div class="panel">
      ${createSelect('charset', 'Characters')}
      ${createSelect('view', 'Step')}
      ${RANGES.map(
        ([key, name, min, max]) => `
        <label>${name}<input type="range" name="${key}" min="${min}" max="${max}" step="0.01" /><output></output></label>`,
      ).join('')}
    </div>`
  document.body.append(host)

  for (const field of root.querySelectorAll('select, input')) {
    const output = field.parentElement.querySelector('output')
    const show = () => output && (output.textContent = settings[field.name].toFixed(2))
    field.value = settings[field.name]
    show()
    field.addEventListener('input', () => {
      settings[field.name] = field.type === 'range' ? field.valueAsNumber : field.value
      show()
      // Choosing a step shows it
      if (field.name !== 'view' || settings.opacity) return
      const opacity = root.querySelector('[name=opacity]')
      opacity.value = 1
      opacity.dispatchEvent(new Event('input'))
    })
  }

  const panel = root.querySelector('.panel')
  const toggle = root.querySelector('.toggle')
  function open(isOpen) {
    panel.hidden = !isOpen
    toggle.setAttribute('aria-expanded', isOpen)
  }
  toggle.addEventListener('click', () => open(panel.hidden))
  open(location.hash === '#debug')

  let frames = 0
  let counted = performance.now()
  requestAnimationFrame(function frame(now) {
    requestAnimationFrame(frame)
    frames++
    if (now - counted < 500) return
    toggle.textContent = `${Math.round((frames * 1000) / (now - counted))} fps`
    frames = 0
    counted = now
  })
}
