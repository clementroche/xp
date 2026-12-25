// Where the pointer tears the picture: 1 when just torn, then fades to 0 as it heals.
// r is the hole down to the grey print, g the slightly larger one down to the paper.
// Needs noise.wgsl.

struct Params {
  pointer: vec2f,
  previous: vec2f,
  velocity: vec2f, // CSS pixels per millisecond
  aspect: f32,
  dissipation: f32,
  moving: f32, // 1 while the pointer moves
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var previousTear: texture_2d<f32>;

const PRINT_RADIUS = 0.1; // of the height of the picture
const PAPER_RADIUS = 0.125;
const SOFT_RADIUS = 0.15;
const ROUGHNESS = 0.2; // of the edges
const NOISE_SCALE = 15.0;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let uv = vec2f(f32((index << 1) & 2), f32(index & 2));
  return vec4f(uv * 2 - 1, 0, 1);
}

// To the path of the pointer since the last frame, so that a fast move leaves no gap
fn distanceToPath(uv: vec2f) -> f32 {
  let scale = vec2f(params.aspect, 1);
  let start = params.previous * scale;
  let path = params.pointer * scale - start;
  let offset = uv * scale - start;
  let t = saturate(dot(offset, path) / max(dot(path, path), 1e-8));
  return length(offset - path * t);
}

@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let tear = textureLoad(previousTear, vec2u(position.xy), 0).rg * params.dissipation;
  if (params.moving == 0) {
    return vec4f(tear, 0, 1);
  }

  let uv = position.xy / vec2f(textureDimensions(previousTear));
  // The faster the pointer, the larger the hole
  let speed = length(params.velocity * params.velocity * 0.005);
  let distance = distanceToPath(uv) - min(0.1, speed);
  let rough = distance * (1 + ROUGHNESS * vec2f(
    fbm(vec3f(uv * NOISE_SCALE, 1)),
    fbm(vec3f(uv * NOISE_SCALE, 0)),
  ));
  let inside = rough < vec2f(PRINT_RADIUS, PAPER_RADIUS);
  let strength = 1 - smoothstep(PRINT_RADIUS, SOFT_RADIUS, distance);
  return vec4f(select(tear, mix(tear, vec2f(1), strength), inside), 0, 1);
}
