// More than the models need, but the edges read real detail, and only the part around the face is kept.
// `ideal`, so that a camera without this size still answers with its nearest one.
const SIZE = 1024

// Asks for the front camera, and returns its video once it plays
export async function openCamera() {
  const size = { ideal: SIZE }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: size, height: size },
  })
  const video = document.createElement('video')
  video.playsInline = true
  video.muted = true
  video.srcObject = stream
  try {
    await video.play()
  } catch (error) {
    // Or the camera stays on, and busy for the next try
    for (const track of stream.getTracks()) track.stop()
    throw error
  }
  return video
}

// Whether it can open without asking
export async function isCameraAllowed() {
  try {
    const { state } = await navigator.permissions.query({ name: 'camera' })
    return state === 'granted'
  } catch {
    return false // some browsers don't tell
  }
}
