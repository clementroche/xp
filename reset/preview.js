// What is in a post, for those who click on it. The game doesn't wait.

import { drawScreen, POSTS } from './posts.js'

const WIDTH = 520 // pixels, twice what is seen
const TALLEST = 620

// Two for each kind of post, like the screens
const CONTENTS = {
  'an Instagram post': [
    ['@out_of_office', 'No filter. (4 filters.)', ['@coworker: must be nice', '@bot_7731: Great content! DM me']],
    [
      '@brunch.forever',
      'It was cold by the time I posted it.',
      ['@mom: did you eat it at least?', '@brunch.forever: no'],
    ],
  ],
  'an Instagram reel': [
    [
      '@day.one.guy',
      'Day 1 of changing my life. There is no day 2.',
      ['@you: saved for later', '@you, in 2 years: ???'],
    ],
    ['@5am.club', 'I wake up at 5 to film myself waking up at 5.', ['@neighbour: we know', '@bed: come back']],
  ],
  'a YouTube video': [
    [
      'Digital Detox Daily',
      'Why I quit social media (part 12, link to my socials below)',
      ['Pinned: use code DETOX', 'Me: watches at 2x'],
    ],
    ['Cat', '10 hours of cat, 4K, no ads (6 ads)', ['Best part is at 7:42:10', 'Who is here at 3 AM?']],
  ],
  'a YouTube Short': [
    ['Easy Hacks', 'You have been eating eggs wrong your whole life.', ['I am allergic', 'Works on nothing']],
    ['wait4it', 'Wait for it. Wait for it. Follow for part 2.', ['I waited for it', 'There was no it']],
  ],
  'a TikTok': [
    [
      '@storytime.97',
      'So basically, before I tell you what happened...',
      ['where is part 3', 'part 3 is a sponsored toothbrush'],
    ],
    [
      '@pov.lunch',
      'POV: you are watching somebody else have lunch.',
      ['ate and left no crumbs', 'I forgot to have lunch'],
    ],
  ],
  'a TikTok live': [
    [
      '@npc.energy',
      'Saying thank you for roses since 9 AM.',
      ['user8812 sent a rose', 'thank you for the rose', 'user8812 sent a rose'],
    ],
    ['@cat.is.live', 'The cat left an hour ago.', ['is it coming back?', '1,204 people are waiting']],
  ],
  'a YouTube live': [
    ['24/7 Kitchen', '84,000 people watch an egg.', ['EGG', 'EGG', 'mods, ban the spoon guy']],
    ['Sunset Cam', '2 watching. One of them is the camera.', ['hi', 'hi']],
  ],
  'an opinion on X': [
    ['A Thinker', 'Nobody asked, so here is a thread. 1/84', ['Did you even read it?', 'No. Wrong, though.']],
    [
      'Unpopular Opinions',
      'Water is fine. I will not be taking questions.',
      ['So you hate soup?', 'Deleted by its author'],
    ],
  ],
  'the family group': [
    ['Family', '143 unread messages, 141 of them are stickers.', ['Dad is typing...', 'Dad is typing...', 'Dad: ok']],
    ['Family (no uncle)', 'Uncle was added to the group.', ['Uncle: what is this group', 'Mom left the group']],
  ],
  'a Facebook group': [
    [
      'Neighbours',
      'Did anybody else hear that? Was it a firework?',
      ['It was a door', 'I have called the police', 'It was MY door'],
    ],
    [
      'Used sofas',
      'Sofa, like new, only one cat. 40.',
      ['Would you take 5?', 'Can you deliver it?', 'Is the cat included?'],
    ],
  ],
  'a Facebook post': [
    [
      'A memory from 14 years ago',
      'You had soup. 3 people liked it.',
      ['Tag 5 friends who like soup', 'Hello dear how are you'],
    ],
    ['Your aunt', 'Share this cat or have 7 years of bad luck.', ['Shared', 'Shared', 'My luck was already bad']],
  ],
  'a DM': [
    ['Somebody', 'They have been typing for 11 minutes.', ['Seen', 'They stopped typing']],
    ['unknown_number', 'u up?', ['You: who is this', 'Seen, 03:12']],
  ],
  'a WhatsApp message': [
    ['Mom', 'hello?? I can see the two blue ticks', ['Mom: I am not angry', 'Missed call (4)']],
    ['Your best friend', 'call me', ['You: what is it?', 'You: just write it', 'nothing, forget it']],
  ],
  'a snap': [
    ['You blinked', 'It was funny. It is gone now.', ['Replay for only 0.99', 'They took a screenshot']],
    ['412 day streak', 'You have not talked since day 3.', ['[a photo of a ceiling]', '[a photo of another ceiling]']],
  ],
}

function createElement(tag, text) {
  const element = document.createElement(tag)
  element.textContent = text
  return element
}

export function createPreview() {
  const element = document.querySelector('.preview')
  const canvas = element.querySelector('canvas')
  const context = canvas.getContext('2d')
  let opened // name of the post

  function close() {
    opened = undefined
    element.classList.remove('visible')
  }

  element.querySelector('.preview-close').addEventListener('click', close)
  window.addEventListener('keydown', ({ code }) => code === 'Escape' && close())

  return {
    close,
    getName: () => opened,

    open({ type, variant }) {
      const { name, size, color, format } = POSTS[type]
      const [author, text, comments] = CONTENTS[name][variant]
      opened = name
      const scale = Math.min(WIDTH / size[0], TALLEST / size[1])
      canvas.width = Math.round(size[0] * scale)
      canvas.height = Math.round(size[1] * scale)
      drawScreen(context, type, variant)
      element.style.setProperty('--color', color)
      element.classList.toggle('message', format === 'message')
      element.querySelector('.preview-author').textContent = author
      element.querySelector('.preview-text').textContent = text
      element.querySelector('ul').replaceChildren(...comments.map((comment) => createElement('li', comment)))
      element.classList.add('visible')
    },
  }
}
