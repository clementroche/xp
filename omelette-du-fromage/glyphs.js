// From the least ink to the most: the place of a character is the light it stands for. Without a space, as
// only the background is empty.
export const CHARSETS = {
  blocks: '░▒▓█',
  standard: '.:-=+*#%@',
  minimal: '.+#',
  binary: '01',
  detailed: '.:;+=xX$&@',
}

// One for each direction of an edge, in the order of the angles that `votes` finds
const EDGES = '|/—\\'

// A row of cells, one for each character of the ramp and then of the edges. Drawn at the size it has on
// the screen, so the shader only copies its pixels.
export function drawGlyphs(ramp, size) {
  const characters = [...ramp, ...EDGES]
  const canvas = new OffscreenCanvas(characters.length * size, size)
  const context = canvas.getContext('2d')
  context.fillRect(0, 0, canvas.width, size)
  context.fillStyle = '#fff'
  context.font = `${size * 0.9}px monospace`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  characters.forEach((character, i) => {
    context.save()
    context.beginPath()
    context.rect(i * size, 0, size, size)
    context.clip()
    context.fillText(character, (i + 0.5) * size, size / 2)
    context.restore()
  })
  return canvas
}
