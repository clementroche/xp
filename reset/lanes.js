// The world: endless rows of platforms and feeds, made while the agent goes forward.

import { SLAT } from './level.js'
import { POSTS, VARIANTS } from './posts.js'

export const CENTER = -0.5
export const HALF_WIDTH = 6.5 // of a row, between the machines
const AHEAD = 26 // rows
const BEHIND = 11
const SAFE_ROWS = 3 // at the start
const HARDEST = 120 // the row from which it doesn't get harder

const POST_LIMIT = 7.9 // from the middle, where all of a post is hidden in a machine
const KINDS = POSTS.map(({ format, size }, type) => ({ format, type, half: size[0] / 2 }))
// Most feeds mix everything. The others have a habit, more and more often. Gaps are between two posts.
const FEEDS = {
  mixed: { formats: ['post', 'video', 'live', 'group', 'message', 'clip'] },
  clips: { formats: ['clip'], chance: 0.07, moreChance: 0.13, speed: 5.5, gaps: [5.2, 10] }, // short videos, much faster
  messages: { formats: ['message'], chance: 0.12, moreChance: 0.05, gaps: [2.8, 5], burst: [2, 4], inBurst: 0.2 },
  groups: { formats: ['group'], chance: 0.08, moreChance: 0.04, gaps: [2.6, 4.5] },
}
const POPUP_CHANCE = 0.13
const LIKE_CHANCE = 0.28

export const getZ = (row) => 0.5 - row
export const getRow = (z) => Math.round(0.5 - z)
const random = (from, to) => from + (to - from) * Math.random()
const getColumn = () => CENTER + Math.floor(random(-6, 7))

export function createLanes() {
  let lanes = new Map() // by row
  let next // row
  let left // rows before the next change between platforms and feeds
  let isFeed

  const pickKind = ({ kinds }) => kinds[Math.floor(Math.random() * kinds.length)]

  function addPost(lane, x) {
    const { type, half } = lane.next
    lane.posts.push({ type, variant: Math.floor(Math.random() * VARIANTS), x, z: lane.z })
    lane.next = pickKind(lane)
    lane.burst--
    const isInBurst = lane.burst > 0
    if (lane.burst <= 0 && lane.feed.burst) lane.burst = Math.floor(random(...lane.feed.burst))
    lane.gap = half + lane.next.half + (isInBurst ? lane.feed.inBurst : random(...lane.gaps))
  }

  function pickFeed(difficulty) {
    let left = Math.random()
    for (const feed of Object.values(FEEDS)) {
      left -= feed.chance === undefined ? 0 : feed.chance + feed.moreChance * difficulty
      if (left < 0) return feed
    }
    return FEEDS.mixed
  }

  function createFeed(z, difficulty) {
    const feed = pickFeed(difficulty)
    const speed = feed.speed ?? random(0.9, 1.9) + random(0, 2.2) * difficulty
    const least = 2.1 - 0.6 * difficulty
    const lane = {
      z,
      feed,
      kinds: KINDS.filter(({ format }) => feed.formats.includes(format)),
      velocity: speed * (Math.random() > 0.5 ? 1 : -1), // per second
      gaps: feed.gaps ?? [least, least + 3.4 - 1.2 * difficulty],
      gap: 0, // before the next post
      burst: 0, // posts left in it
      offset: 0,
      posts: [],
      popups: [],
      likes: [],
    }
    lane.next = pickKind(lane)
    // Posts are already on their way
    const direction = Math.sign(lane.velocity)
    let at = POST_LIMIT - random(0, 3)
    for (; at > -POST_LIMIT; at -= lane.gap) addPost(lane, CENTER + at * direction)
    lane.gap = -POST_LIMIT - at
    return lane
  }

  function createPlatform(row) {
    const lane = { z: getZ(row), velocity: 0, posts: [], popups: [], likes: [] }
    if (row < SAFE_ROWS) return lane
    for (let x = CENTER - 6; x <= CENTER + 6; x++) {
      if (Math.random() < POPUP_CHANCE) lane.popups.push(x)
    }
    return lane
  }

  function addRow() {
    const difficulty = Math.min(Math.max(next, 0) / HARDEST, 1)
    if (left === 0) {
      isFeed = !isFeed
      left = Math.floor(isFeed ? random(1, 3 + 4 * difficulty) : random(1, 2.6))
    }
    const lane = isFeed ? createFeed(getZ(next), difficulty) : createPlatform(next)
    if (next >= SAFE_ROWS && Math.random() < LIKE_CHANCE) {
      const x = getColumn()
      if (!lane.popups.includes(x)) lane.likes.push({ x, z: lane.z })
    }
    lanes.set(next, lane)
    next++
    left--
  }

  function reset() {
    lanes = new Map()
    next = -BEHIND
    left = BEHIND + SAFE_ROWS
    isFeed = false
    while (next < AHEAD) addRow()
  }
  reset()

  return {
    reset,
    getAll: () => [...lanes.values()],
    get: (row) => lanes.get(row),

    // `row` is the one of the agent
    update(delta, row) {
      while (next < row + AHEAD) addRow()
      for (const [key, lane] of lanes) {
        if (key < row - BEHIND) lanes.delete(key)
        if (!lane.velocity) continue
        const step = lane.velocity * delta
        lane.offset = (lane.offset + step) % SLAT
        for (const post of lane.posts) post.x += step
        for (const like of lane.likes) like.x += step
        const isInside = ({ x }) => Math.abs(x - CENTER) < POST_LIMIT
        lane.posts = lane.posts.filter(isInside)
        lane.likes = lane.likes.filter(isInside)
        lane.gap -= Math.abs(step)
        if (lane.gap <= 0) addPost(lane, CENTER - Math.sign(lane.velocity) * (POST_LIMIT - 0.01))
      }
    },
  }
}
