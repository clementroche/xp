struct Scene {
  rotation: mat3x3f, // from the sphere's own space, where grains live, to the world
  eye: vec3f, // everything about the pointer is in the sphere's own space too
  time: f32,
  ray: vec3f,
  delta: f32,
  wind: vec3f, // how fast the pointer moves
  touching: f32, // from 0 when it is away, to how hard it pushes
  blast: vec3f,
  blastForce: f32,
  scale: vec2f, // from the world to clip space, at a distance of 1
  distance: f32,
  pixel: f32, // size of a pixel, at a distance of 1
  radius: f32, // of a grain
  additive: f32, // 0 for inks on paper, 1 for lights in the dark
  light: f32, // how much the light hides grains, from 0 to 1
  sizeRandom: f32,
  sizeNoise: f32,
  noiseScale: f32,
  ripple: f32, // how far the surface moves
  dust: f32, // how far loose grains hover
  wander: f32, // how far a grain strays from its place on the surface
  wanderTime: f32,
  back: f32, // how much of the far side shows through the globe, from 0 to 1
  shape: f32, // of the grains, see getEdge in draw.wgsl
}

struct Grain {
  position: vec3f,
  velocity: vec3f,
}

@group(0) @binding(0) var<uniform> scene: Scene;

// A smooth field that swirls and never settles
fn swirl(p: vec3f, t: f32) -> vec3f {
  let a = sin(p.yzx * 3.1 + vec3f(0.0, 2.1, 4.2) + t * 0.6);
  let b = cos(p.zxy * 5.3 + a * 1.7 - t * 0.4);
  return a * b.yzx + 0.5 * b;
}
