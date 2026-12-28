// The header, the title, the notifications and the end screen.

const MINUTES_PER_SECOND = 1 // the clock of the game runs 60 times too fast
const NOTIFICATION_DURATION = 5000
const PENALTY_DURATION = 2000

const NOTIFICATIONS = [
  { network: 'Facebook', title: 'Someone you met once in 2009 has a birthday today.' },
  { network: 'Facebook', title: 'You have 1 new memory. You were on your phone.' },
  { network: 'Instagram', title: '@nobody_you_know just liked a photo of a salad.' },
  { network: 'Instagram', title: '@your_ex started a live video.' },
  { network: 'Snapchat', title: 'Your 412 day streak is about to die!' },
  { network: 'TikTok', title: 'You have been here for 4 hours. Here is a video about sleep.' },
  { network: 'TikTok', title: 'Part 38 is out. You never saw part 1.' },
  { network: 'X', title: 'People are angry. Find out why in 280 characters.' },
  { network: 'X', title: 'In case you missed it: everything.' },
  { network: 'WhatsApp', title: 'Mom: dinner is ready. Mom: I can see that you are online.' },
  { network: 'YouTube', title: 'You watched 1 video about bread. Here are 4,000 more.' },
]

const REMARKS = [
  (posts) => `That's ${posts} you won't remember tomorrow.`,
  (posts) => `${posts}, and not one of them was about you.`,
  () => 'Your thumb has never been stronger.',
  () => 'People who scrolled this also scrolled more.',
  () => 'You were going to do something. What was it?',
  () => 'Five more minutes, right?',
]

const pad = (number) => String(number).padStart(2, '0')
const count = (number, name) => `${number} ${name}${number === 1 ? '' : 's'}`
const pick = (list) => list[Math.floor(Math.random() * list.length)]

function createElement(tag, className, text = '') {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  return element
}

export function createHud() {
  const find = (selector) => document.querySelector(selector)
  const clock = find('.clock')
  const penalty = find('.penalty')
  const list = find('.notifications')
  const title = find('.title')
  const end = find('.end')
  const start = Date.now()
  let lost = 0 // minutes
  let penaltyTimeout

  const setText = (element, text) => {
    if (element.textContent !== text) element.textContent = text
  }
  const getClock = () => {
    const minutes = Math.floor((Date.now() - start) / 1000) * MINUTES_PER_SECOND + lost
    const date = new Date(start + minutes * 60000)
    return [pad(date.getHours()), pad(date.getMinutes())]
  }

  return {
    update({ score, best, likes }) {
      setText(find('.score'), String(score))
      setText(find('.best'), String(best))
      setText(find('.likes'), String(likes))
      setText(clock, getClock().join(' : '))
    },

    setTitle(isVisible) {
      title.classList.toggle('visible', isVisible)
    },

    notify() {
      const { network, title: text } = pick(NOTIFICATIONS)
      const notification = createElement('li', 'notification')
      notification.style.setProperty('--color', `var(--${network.toLowerCase()})`)
      const top = createElement('div', 'notification-top')
      top.append(createElement('span', '', network), createElement('span', '', getClock().join(':')))
      notification.append(top, createElement('p', '', text))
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

    openEnd({ cause, score, isBest, likes, opened, elapsed }) {
      find('.end h2').textContent = cause
      find('.end-score').textContent = score
      find('.end-unit').textContent = `post${score === 1 ? '' : 's'} scrolled${isBest ? ', your new record' : ''}`
      find('.end-remark').textContent = pick(REMARKS)(count(score, 'post'))
      find('.end-time').textContent = `${Math.floor(elapsed / 60)} min ${pad(Math.floor(elapsed % 60))} s`
      find('.end-likes').textContent = `${count(likes, 'like')}, worth nothing`
      find('.end-opened').textContent = opened ? `${count(opened, 'post')}, why?` : 'none, impressive'
      end.show()
    },

    closeEnd() {
      if (end.open) end.close()
    },
  }
}
