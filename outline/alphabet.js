// Draws the letters of a text in a texture, and says where each one goes on a straight line.
// Lengths are in ems.

import { settings } from './settings.js'

const SIZE = 2048
const CELL = 224 // pixels
const EM = 160
const COLUMNS = Math.floor(SIZE / CELL)
const LEVELS = 6

export const CELL_SIZE = CELL / EM

export function createAlphabet(device) {
  const canvas = new OffscreenCanvas(SIZE, SIZE)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  const texture = device.createTexture({
    size: [SIZE, SIZE],
    format: 'rgba8unorm',
    mipLevelCount: LEVELS,
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.RENDER_ATTACHMENT,
  })

  function style() {
    context.font = `${settings.weight} ${EM}px Archivo`
    context.fontStretch = settings.width
    context.fontKerning = 'normal'
    context.textAlign = 'center'
    context.fillStyle = '#fff'
  }

  function upload() {
    let source = canvas
    for (let level = 0; level < LEVELS; level++) {
      const size = SIZE >> level
      if (level > 0) {
        const smaller = new OffscreenCanvas(size, size)
        const smallerContext = smaller.getContext('2d')
        smallerContext.imageSmoothingQuality = 'high'
        smallerContext.drawImage(source, 0, 0, size, size)
        source = smaller
      }
      device.queue.copyExternalImageToTexture(
        { source },
        { texture, mipLevel: level, premultipliedAlpha: true },
        [size, size],
      )
    }
  }

  function write(text) {
    const characters = [...`${text.trim().toLocaleUpperCase()} `]
    const cells = new Map()
    context.clearRect(0, 0, SIZE, SIZE)
    style()
    const { actualBoundingBoxAscent: capital } = context.measureText('H')

    const letters = []
    let length = 0
    characters.forEach((character, i) => {
      const width = context.measureText(character).width
      const following = characters[(i + 1) % characters.length]
      const kerning =
        context.measureText(character + following).width -
        width -
        context.measureText(following).width
      if (character.trim() && !cells.has(character) && cells.size < COLUMNS ** 2) {
        const column = cells.size % COLUMNS
        const row = Math.floor(cells.size / COLUMNS)
        context.fillText(character, (column + 0.5) * CELL, (row + 0.5) * CELL + capital / 2)
        cells.set(character, [(column * CELL) / SIZE, (row * CELL) / SIZE])
      }
      if (cells.has(character))
        letters.push({ start: length, width: width / EM, cell: cells.get(character) })
      length += (width + kerning) / EM + settings.spacing
    })
    upload()
    return { letters, length }
  }

  return { texture, write, cell: CELL / SIZE }
}
