struct Scene {
  rotation: mat3x3f, // from the sphere's own space, where grains live, to the world
  eye: vec3f, // everything about the pointer is in the sphere's own space too
  time: f32,
  ray: vec3f,
  delta: f32,
  wind: vec3f, // how fast the pointer moves
  touching: f32,
  blast: vec3f,
  blastForce: f32,
  scale: vec2f, // from the world to clip space, at a distance of 1
  distance: f32,
  pixel: f32, // size of a pixel, at a distance of 1
  radius: f32, // of a grain
  additive: f32, // 0 for inks on paper, 1 for lights in the dark
}

struct Grain {
  position: vec3f,
  velocity: vec3f,
}

@group(0) @binding(0) var<uniform> scene: Scene;
