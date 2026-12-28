// Finds the face and the silhouette of the person in front of the camera, with MediaPipe

import { FaceDetector, ImageSegmenter } from './vendor/vision_bundle.mjs'

const getPath = (name) => new URL(`./vendor/${name}`, import.meta.url).href

const WASM = {
  wasmLoaderPath: getPath('vision_wasm_internal.js'),
  wasmBinaryPath: getPath('vision_wasm_internal.wasm'),
}

// The models shrink their picture anyway: a small one is faster to hand over
const INPUT_HEIGHT = 128
const INTERVAL = 100 // milliseconds. The framing is eased, and a silhouette moves little in that time.
const MAX_BLANKS = 5

const createSegmenter = (isWide, delegate) =>
  ImageSegmenter.createFromOptions(WASM, {
    baseOptions: {
      modelAssetPath: getPath(isWide ? 'selfie_segmenter_landscape.tflite' : 'selfie_segmenter.tflite'),
      delegate,
    },
    runningMode: 'VIDEO',
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  })

// `onFace` gets { x, y, height }, its middle and its height from 0 to 1. `onMask` gets { data, width,
// height }, how sure it is that each pixel is a person, from 0 to 255.
export async function createPersonFinder(video, { onFace, onMask }) {
  const isWide = video.videoWidth > video.videoHeight
  // One after the other: they load through the same global
  const detector = await FaceDetector.createFromOptions(WASM, {
    baseOptions: { modelAssetPath: getPath('blaze_face_short_range.tflite'), delegate: 'GPU' },
    runningMode: 'VIDEO',
    minDetectionConfidence: 0.5,
  })
  let segmenter = await createSegmenter(isWide, 'GPU')
  const input = document.createElement('canvas')
  const context = input.getContext('2d')
  let last = -INTERVAL
  let blanks = 0
  let isProcessor = false
  let face

  // With several people, the largest face, unless another is closer to the last one: two people of the
  // same size would make the framing jump from one to the other
  function findFace() {
    const faces = detector.detectForVideo(input, last).detections.map(({ boundingBox: box }) => ({
      x: (box.originX + box.width / 2) / input.width,
      y: (box.originY + box.height / 2) / input.height,
      height: box.height / input.height,
    }))
    const score = ({ x, y, height }) => height - (face ? Math.hypot(x - face.x, y - face.y) : 0)
    return faces.sort((a, b) => score(b) - score(a))[0]
  }

  // On some graphics cards the mask comes back empty. The processor is slower, but always right.
  async function useProcessor() {
    isProcessor = true
    segmenter.close()
    segmenter = null
    segmenter = await createSegmenter(isWide, 'CPU')
  }

  return {
    // Call it on each frame
    update(now) {
      if (now - last < INTERVAL || !video.videoWidth) return
      last = now
      input.height = INPUT_HEIGHT
      input.width = Math.round((video.videoWidth * INPUT_HEIGHT) / video.videoHeight)
      context.drawImage(video, 0, 0, input.width, input.height)

      const found = findFace()
      if (found) onFace((face = found))

      if (!segmenter) return
      const result = segmenter.segmentForVideo(input, now)
      const mask = result.confidenceMasks.at(-1) // the person comes after the background, if it is there
      const data = mask.getAsUint8Array()
      const isBlank = !isProcessor && Boolean(found) && data.every((value) => value === 0)
      blanks = isBlank ? blanks + 1 : 0
      if (!isBlank) onMask({ data, width: mask.width, height: mask.height })
      result.close()
      if (blanks === MAX_BLANKS) useProcessor().catch(console.error)
    },
  }
}
