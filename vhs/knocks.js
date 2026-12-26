// Someone hits the video player. The tape jolts, then a few times again as things settle, never twice
// the same way: each shock damages the picture in its own proportions, and shoves it out of place.

const AFTERSHOCKS = [1, 5]
const PAUSE = [0.04, 0.45] // seconds between two
const RELAPSE = { chance: 0.35, pause: [0.6, 1.4] } // when all looks fine again
const WEAKER = [0.35, 0.85] // than the one before
const FADE = [3, 13] // per second
const STUTTER = [0.02, 0.13] // seconds that a shock stays at a level

const STEP = 1 / 240
// How fast they go back into place, how much they are slowed down, and what a shock gives them
const ROLL = { pull: 380, drag: 5, kick: [1, 8] } // in pictures: from 6.5 or so it goes round
const SHOVE = { pull: 1500, drag: 8, kick: [0.6, 3] } // in widths of the screen

const random = ([min, max]) => min + Math.random() * (max - min)
const either = () => (Math.random() < 0.5 ? -1 : 1)

// `names` are the kinds of damage. `onShock` gets how strong it is, from 0 to 1.
export function createKnocks(names, onShock) {
  let time = 0
  let waiting = []
  let shocks = []
  const roll = { value: 0, speed: 0 }
  const shove = { value: 0, speed: 0 }

  function start(strength) {
    // Squared, for one or two kinds to stand out
    const shares = Object.fromEntries(names.map((name) => [name, 1.7 * Math.random() ** 2]))
    shocks.push({ strength, shares, fade: random(FADE), level: 1, until: 0, now: 0 })
    roll.speed += either() * random(ROLL.kick) * strength
    shove.speed += either() * random(SHOVE.kick) * strength
    onShock(strength)
  }

  function settle() {
    // Like a pendulum: it stops at any whole number of pictures
    const pull = (ROLL.pull * Math.sin(roll.value * 2 * Math.PI)) / (2 * Math.PI)
    roll.speed += (-pull - ROLL.drag * roll.speed) * STEP
    roll.value += roll.speed * STEP
    shove.speed += (-SHOVE.pull * shove.value - SHOVE.drag * shove.speed) * STEP
    shove.value += shove.speed * STEP
  }

  return {
    hit() {
      let strength = random([0.6, 1])
      let at = time
      waiting = [{ at, strength }]
      for (let i = Math.floor(random(AFTERSHOCKS)); i > 0; i--) {
        at += random(PAUSE)
        strength *= random(WEAKER)
        waiting.push({ at, strength })
      }
      if (Math.random() < RELAPSE.chance) {
        waiting.push({ at: at + random(RELAPSE.pause), strength: random([0.2, 0.6]) })
      }
    },

    update(delta) {
      time += delta
      for (const { strength } of waiting.filter(({ at }) => at <= time)) start(strength)
      waiting = waiting.filter(({ at }) => at > time)
      for (const shock of shocks) {
        shock.strength *= Math.exp(-delta * shock.fade)
        if (time < shock.until) continue
        shock.until = time + random(STUTTER)
        shock.level = random([0.2, 1.2])
      }
      shocks = shocks.filter(({ strength }) => strength > 0.01)
      for (let left = delta; left > 0; left -= STEP) settle()
    },

    // How much there is of a kind of damage
    get: (name) =>
      shocks.reduce((sum, { strength, level, shares }) => sum + strength * level * shares[name], 0),

    // How bad it is overall
    get level() {
      return Math.min(
        shocks.reduce((sum, { strength, level }) => sum + strength * level, 0),
        1,
      )
    },

    get roll() {
      return roll.value
    },

    get shove() {
      return shove.value
    },
  }
}
