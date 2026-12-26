// The terminal that slows the posts down, if its form lets you.

const INTERESTS = 3

export function createTerminal({ onComplete, onRestart, onClose }) {
  const terminal = document.querySelector('.terminal')
  const pages = [...terminal.querySelectorAll('.page')]
  const steps = [...terminal.querySelectorAll('.steps li')]
  const refusal = terminal.querySelector('[name=refuse]')
  const interests = [...terminal.querySelectorAll('[name=interest]')]
  const sliders = [...terminal.querySelectorAll('.slider')]
  let index = 0

  function showPage(value) {
    index = value
    pages.forEach((page, i) => (page.hidden = i !== index))
    steps.forEach((step, i) => step.classList.toggle('active', i === index))
    terminal.querySelector('.terminal-inner').scrollTop = 0
    showError(false)
  }

  function showError(isShown) {
    const error = pages[index].querySelector('.error')
    if (error) error.hidden = !isShown
  }

  const isDone = (slider) => slider.classList.contains('done')

  // What each page asks for
  const checks = [
    () => !refusal.checked,
    () => interests.filter(({ checked }) => checked).length === INTERESTS,
    () => sliders.every(isDone),
    () => true,
  ]

  function next() {
    if (!checks[index]()) return showError(true)
    if (index < pages.length - 1) return showPage(index + 1)
    onComplete()
  }

  function setSlider(slider, value) {
    slider.value = Math.min(Math.max(value, 0), 1)
    slider.style.setProperty('--value', slider.value)
    const thumb = slider.querySelector('button')
    thumb.setAttribute('aria-valuenow', Math.round(slider.value * 100))
    if (slider.value === 1) slider.classList.add('done')
  }

  for (const slider of sliders) {
    const thumb = slider.querySelector('button')
    // The last letters are slower than the finger
    const speed = Number(slider.dataset.speed)
    let last
    thumb.addEventListener('pointerdown', (event) => {
      thumb.setPointerCapture(event.pointerId)
      last = event.clientX
    })
    thumb.addEventListener('pointermove', ({ clientX }) => {
      if (last === undefined || isDone(slider)) return
      setSlider(slider, slider.value + ((clientX - last) * speed) / (slider.clientWidth - thumb.offsetWidth))
      last = clientX
    })
    for (const type of ['pointerup', 'pointercancel']) thumb.addEventListener(type, () => (last = undefined))
    thumb.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1 }[event.key]
      if (!step) return
      event.preventDefault()
      event.stopPropagation() // the agent stays there
      if (!isDone(slider)) setSlider(slider, slider.value + step * speed)
    })
  }

  terminal.addEventListener('click', ({ target }) => {
    const action = target.closest('[data-action]')?.dataset.action
    if (action === 'next') next()
    else if (action === 'close') onClose()
    else if (action === 'restart') onRestart()
  })

  // "Select all" is always checked, "deselect all" never is
  terminal.addEventListener('change', ({ target }) => {
    if (target.name === 'all' || target.name === 'none') {
      target.checked = target.name === 'all'
      for (const interest of interests) interest.checked = target.checked
    }
    showError(false)
  })

  return {
    open() {
      refusal.checked = true
      for (const interest of interests) interest.checked = true
      for (const slider of sliders) {
        slider.classList.remove('done')
        setSlider(slider, 0)
      }
      showPage(0)
      terminal.show()
    },

    close() {
      terminal.close()
    },

    get isOpen() {
      return terminal.open
    },
  }
}
