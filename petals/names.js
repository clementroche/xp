// The list of names, that rolls like the credits of a film.

const SPEED = 18 // pixels per second
const EASING = 6 // per second, how fast it catches up with the wheel
const CHUNK = 90 // names added or removed at once
const MARGIN = 0.5 // of the height of the window, kept ready below it

export const toText = ([name, age]) => `${name}, ${age}`

export function createList(element, names) {
  const chunks = []
  let next = 0
  let position = 0 // of the first chunk
  let ahead = 0 // what the wheel asked for, and is still to come

  function addChunk() {
    const chunk = document.createElement('div')
    for (let i = 0; i < CHUNK; i++) {
      const line = document.createElement('p')
      line.textContent = toText(names[next])
      chunk.append(line)
      next = (next + 1) % names.length
    }
    element.append(chunk)
    chunks.push(chunk)
  }

  return {
    clear() {
      element.replaceChildren()
      chunks.length = next = position = ahead = 0
    },
    push(distance) {
      ahead += distance
    },
    update(delta) {
      const step = ahead * (1 - Math.exp(-EASING * delta))
      ahead -= step
      position = Math.min(position - SPEED * delta - step, 0)

      if (!chunks.length) addChunk()
      const height = chunks[0].offsetHeight
      while (chunks.length * height + position < window.innerHeight * (1 + MARGIN)) addChunk()
      if (-position > height) {
        chunks.shift().remove()
        position += height
      }
      element.style.transform = `translateY(${position}px)`
    },
  }
}
