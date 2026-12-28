// The world: endless rows of platforms and feeds, made while the agent goes forward.

import { NETWORKS } from './level.js'

export const CENTER = -0.5
export const HALF_WIDTH = 6.5 // of a row, between the machines
const AHEAD = 26 // rows
const BEHIND = 11
const SAFE_ROWS = 3 // at the start
const HARDEST = 120 // the row from which it doesn't get harder

const SLAT = 0.5 // between two slats of a belt
const POST_LIMIT = 7.3 // from the middle, inside the machines
const REELS = { chance: 0.06, moreChance: 0.14, speed: 5.5, gap: 6, moreGap: 5 } // a few feeds are much faster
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

  function addPost(lane, x) {
    lane.posts.push({ type: Math.floor(Math.random() * NETWORKS.length), x, z: lane.z })
    lane.gap = random(lane.gaps[0], lane.gaps[1])
  }

  function createFeed(z, difficulty) {
    const isReels = Math.random() < REELS.chance + REELS.moreChance * difficulty
    const speed = isReels ? REELS.speed : random(0.9, 1.9) + random(0, 2.2) * difficulty
    const least = 3 - 0.7 * difficulty
    const lane = {
      z,
      velocity: speed * (Math.random() > 0.5 ? 1 : -1), // per second
      gaps: isReels ? [REELS.gap, REELS.gap + REELS.moreGap] : [least, least + 3.5 - 1.2 * difficulty],
      gap: 0, // before the next post
      offset: 0,
      posts: [],
      popups: [],
      likes: [],
    }
    // Posts are already on their way
    const direction = Math.sign(lane.velocity)
    for (let at = POST_LIMIT - random(0, 3); at > -POST_LIMIT; at -= lane.gap) addPost(lane, CENTER + at * direction)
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
