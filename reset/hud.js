// The header, the captions, the notifications and the mission report.

const MINUTES_PER_SECOND = 1 // the clock of the game runs 60 times too fast
const NOTIFICATION_DURATION = 5000
const PENALTY_DURATION = 2000

const NOTIFICATIONS = [
  { network: 'Facebook', title: 'HybridPanda uploaded a video.', picture: 'posts/plague.png' },
  { network: 'Instagram', title: '@paolalct just liked your photo.' },
  { network: 'Instagram', title: '@buzzfeedtasty just shared a post.' },
  { network: 'Snapchat', title: 'Harvey Weinstein took a screenshot!' },
  { network: 'Twitter', title: 'Despite the constant negative press covfefe @realDonaldTrump' },
  { network: 'Twitter', title: '(Mom) : Hey sweety, diner is ready ! (Mom) : I made lasagna, love mom' },
]

const pad = (number, length = 2) => String(number).padStart(length, '0')

function formatTime(seconds) {
  const milliseconds = Math.floor(seconds * 1000)
  return [
    pad(Math.floor(milliseconds / 60000)),
    pad(Math.floor(milliseconds / 1000) % 60),
    pad(milliseconds % 1000, 3),
  ].join(':')
}

function createElement(tag, className, text = '') {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  return element
}

export function createHud() {
  const find = (selector) => document.querySelector(selector)
  const timer = find('.timer')
  const clock = find('.clock')
  const penalty = find('.penalty')
  const list = find('.notifications')
  const captions = [...document.querySelectorAll('.caption')]
  const report = find('.report')
  const start = Date.now()
  let lost = 0 // minutes
  let penaltyTimeout

  const getClock = () => {
    const now = Date.now()
    const minutes = Math.floor((now - start) / 1000) * MINUTES_PER_SECOND + lost
    const date = new Date(start + minutes * 60000)
    return [pad(date.getHours()), pad(date.getMinutes())]
  }

  return {
    update(elapsed) {
      timer.textContent = formatTime(elapsed)
      const text = getClock().join(' : ')
      if (clock.textContent !== text) clock.textContent = text
    },

    // One of the captions, or none
    setCaption(name) {
      for (const caption of captions) caption.classList.toggle('visible', caption.dataset.name === name)
    },

    notify() {
      const { network, title, picture } = NOTIFICATIONS[Math.floor(Math.random() * NOTIFICATIONS.length)]
      const notification = createElement('li', 'notification')
      notification.style.setProperty('--color', `var(--${network.toLowerCase()})`)
      const top = createElement('div', 'notification-top')
      top.append(createElement('span', '', network), createElement('span', '', getClock().join(':')))
      notification.append(top, createElement('p', '', title))
      if (picture) {
        const image = createElement('img', '')
        image.src = new URL(`./assets/${picture}`, import.meta.url)
        image.alt = ''
        notification.append(image)
      }
      list.append(notification)
      setTimeout(() => {
        notification.classList.add('leaving')
        setTimeout(() => notification.remove(), 500)
      }, NOTIFICATION_DURATION)
    },

    loseTime(minutes) {
      lost += minutes
      penalty.querySelector('span').textContent = minutes
      penalty.classList.add('active')
      clearTimeout(penaltyTimeout)
      penaltyTimeout = setTimeout(() => penalty.classList.remove('active'), PENALTY_DURATION)
    },

    openReport({ elapsed, dodged, hit }) {
      find('.report-time').textContent = formatTime(elapsed)
      find('.report-dodged').textContent = dodged
      find('.report-hit').textContent = pad(hit)
      report.show()
    },

    closeReport() {
      report.close()
      lost = 0
    },
  }
}
