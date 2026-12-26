// The wall of light that the agent leaves behind, like the bikes of Tron: a line of places, each with its age.

const DURATION = 2 // seconds, before a part of it is gone
const STEP = 0.05 // between two places
const THICKNESS = 0.07
const FLOATS_PER_PLACE = 8

export const MAX_PLACES = 512

export function createWall() {
  const data = new Float32Array(MAX_PLACES * FLOATS_PER_PLACE)
  let places = []
  let time = 0

  // The side of the wall between two places, or nothing if they are the same
  function getSide(a, b) {
    if (!a || !b) return
    const [x, z] = [b.x - a.x, b.z - a.z]
    const length = Math.hypot(x, z)
    return length > 1e-4 ? [-z / length, x / length] : undefined
  }

  return {
    clear() {
      places = []
    },

    // The agent leaves: the wall is new from here, however long it stood still
    start({ x, y, z }) {
      const last = places.at(-1)
      if (last && Math.hypot(x - last.x, y - last.y, z - last.z) < STEP) last.time = time
      else places.push({ x, y, z, time })
    },

    update(delta) {
      time += delta
      while (places.length > 1 && (time - places[1].time > DURATION || places.length > MAX_PLACES - 2)) places.shift()
    },

    follow({ x, y, z }) {
      const last = places.at(-1)
      if (last && Math.hypot(x - last.x, y - last.y, z - last.z) > STEP) places.push({ x, y, z, time })
    },

    // For each place: where, what is left of its life, its side, and how far it is from the end. `head` is the agent.
    getData(head) {
      const last = places.at(-1)
      if (!last || time - last.time > DURATION) return data.subarray(0, 0)
      const line = head ? [...places, { ...head, time: last.time }] : places
      let distance = 0
      for (let i = line.length - 1; i >= 0; i--) {
        const { x, y, z, time: since } = line[i]
        const before = getSide(line[i - 1], line[i]) ?? getSide(line[i], line[i + 1]) ?? [0, 0]
        const after = getSide(line[i], line[i + 1]) ?? before
        // Halfway between both sides, further in the corners so that the thickness stays the same
        const sum = [before[0] + after[0], before[1] + after[1]]
        const length = Math.hypot(...sum)
        const scale = length > 0.5 ? THICKNESS / length ** 2 : 0
        const side = scale ? sum.map((v) => v * scale) : after.map((v) => (v * THICKNESS) / 2)
        if (line[i + 1]) distance += Math.hypot(line[i + 1].x - x, line[i + 1].z - z)
        data.set([x, y, z, 1 - (time - since) / DURATION, ...side, distance, 0], i * FLOATS_PER_PLACE)
      }
      return data.subarray(0, line.length * FLOATS_PER_PLACE)
    },
  }
}
