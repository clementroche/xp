// The treadmills, and the posts that they carry.

import { POSTS } from './level.js'
import { Tween } from './tween.js'

// Speeds are per frame at 60 frames per second, intervals between two posts are in seconds
const ZONES = {
  zone_A: { scale: 0.04, speed: 0.5, randomSpeed: 0.5, interval: 1, randomInterval: 3 },
  zone_B: { scale: 0.06, speed: 0.5, randomSpeed: 0.5, interval: 0.5, randomInterval: 2.5 },
  zone_C: { scale: 0.05, speed: 2, randomSpeed: 0.5, interval: 0.17, randomInterval: 0.56 },
}
// Zone C, once the terminal has slowed it down
const SLOW = { scale: 0.06, speed: 0.6, randomSpeed: 0.5, interval: 0.5, randomInterval: 2 }
const SLOW_DURATION = 5

const START = 6.8 // where posts appear, from the middle
const END = 7
const STEP = 0.5 // between two slats of a belt
const VISIBLE = 20 // from the camera, the others stand still
const WARM_UP = 10 // seconds of posts already on the belts

const expoOut = (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t))
const mix = (a, b, t) => a + (b - a) * t

export function createTreadmills(places) {
  const slowness = new Tween(0)

  const get = (zone, key) =>
    zone === 'zone_C' ? mix(ZONES.zone_C[key], SLOW[key], slowness.value) : ZONES[zone][key]

  const treadmills = places.map(({ x, z, zone }) => ({
    x,
    z,
    zone,
    direction: Math.random() > 0.5 ? 1 : -1,
    random: Math.random(),
    offset: 0,
    velocity: 0, // per second
    untilPost: 0,
    posts: [],
  }))

  function move(treadmill, delta) {
    const { zone, direction, random, posts } = treadmill
    const speed = (get(zone, 'speed') + get(zone, 'randomSpeed') * random) * get(zone, 'scale') * 60
    treadmill.velocity = direction * speed
    treadmill.offset = (treadmill.offset + treadmill.velocity * delta) % STEP
    for (const post of posts) post.x += treadmill.velocity * delta
    treadmill.posts = posts.filter((post) => Math.abs(post.x - treadmill.x) < END)
    treadmill.untilPost -= delta
    if (treadmill.untilPost > 0) return
    treadmill.untilPost = get(zone, 'interval') + get(zone, 'randomInterval') * Math.random()
    treadmill.posts.push({
      type: Math.floor(Math.random() * POSTS.length),
      x: treadmill.x - direction * START,
      z: treadmill.z,
    })
  }

  function warmUp() {
    for (const treadmill of treadmills) {
      treadmill.posts = []
      for (let time = 0; time < WARM_UP; time += 1 / 30) move(treadmill, 1 / 30)
    }
  }
  warmUp()

  return {
    all: treadmills,

    find: (z) => treadmills.find((treadmill) => Math.abs(treadmill.z - z) < 0.5),

    slowDown() {
      slowness.to(1, SLOW_DURATION, expoOut)
    },

    reset() {
      slowness.to(0, 0)
      warmUp()
    },

    update(delta, eye) {
      slowness.update(delta)
      for (const treadmill of treadmills) {
        const distance = Math.hypot(eye[0] - treadmill.x, eye[1], eye[2] - treadmill.z)
        if (distance < VISIBLE) move(treadmill, delta)
      }
    },
  }
}
