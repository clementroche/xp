// How the shoe is presented: three-quarter view, slightly tilted to show the opening.
const SCALE = 1.12
const YAW = -0.55
const PITCH = 0.22

// Returns where each vertex of the sphere lands on the shoe, and the normals of the shoe there.
// The fourth component of a position is when it leaves the blob: the heel goes first.
export async function loadShoe(sphere, spread) {
  const response = await fetch(new URL('./shoe.bin', import.meta.url))
  if (!response.ok) throw new Error('Could not load the shoe')
  const points = new Float32Array(await response.arrayBuffer())

  const [cosYaw, sinYaw] = [Math.cos(YAW), Math.sin(YAW)]
  const [cosPitch, sinPitch] = [Math.cos(PITCH), Math.sin(PITCH)]
  const positions = new Float32Array(sphere.count * 4)
  for (let i = 0; i < sphere.count; i++) {
    const [px, py, pz] = points.subarray(i * 3, i * 3 + 3)
    const x = cosYaw * px + sinYaw * pz
    const z = cosYaw * pz - sinYaw * px
    const delay = Math.min(Math.max((px + 1.6) / 3.2, 0), 1) * spread
    positions.set(
      [x * SCALE, (cosPitch * py - sinPitch * z) * SCALE, (sinPitch * py + cosPitch * z) * SCALE, delay],
      i * 4,
    )
  }

  const normals = new Float32Array(sphere.count * 4)
  for (let t = 0; t < sphere.indices.length; t += 3) {
    const [a, b, c] = [sphere.indices[t] * 4, sphere.indices[t + 1] * 4, sphere.indices[t + 2] * 4]
    const [ux, uy, uz] = [0, 1, 2].map((k) => positions[b + k] - positions[a + k])
    const [vx, vy, vz] = [0, 1, 2].map((k) => positions[c + k] - positions[a + k])
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    for (const vertex of [a, b, c]) for (let k = 0; k < 3; k++) normals[vertex + k] += normal[k]
  }
  for (let i = 0; i < normals.length; i += 4) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2])
    for (let k = 0; k < 3; k++) normals[i + k] /= length
  }

  return { positions, normals }
}
