// What the pointer leaves on the picture, which fades with time. Needs noise.wgsl.

struct Params {
  pointer: vec2f,
  previous: vec2f,
  velocity: vec2f, // CSS pixels per millisecond
  aspect: f32,
  dissipation: f32,
  moving: f32, // 1 while the pointer moves
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var previousMap: texture_2d<f32>;

const PRINT_RADIUS = 0.1; // of the height of the picture
const PAPER_RADIUS = 0.125;
const SOFT_RADIUS = 0.15;
const FLOW_RADIUS = 0.2;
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

// Where the picture is torn: 1 when just torn, 0 when healed.
// r is the hole down to the grey print, g the slightly larger one down to the paper.
@fragment
fn cursormap(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let tear = textureLoad(previousMap, vec2u(position.xy), 0).rg * params.dissipation;
  if (params.moving == 0) {
    return vec4f(tear, 0, 1);
  }

  let uv = position.xy / vec2f(textureDimensions(previousMap));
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

// How the pointer moved: its velocity in rg, and in b how strong it was, from 0 to 1.
// After the flowmap of OGL, https://oframe.github.io/ogl/examples/?src=mouse-flowmap.html
@fragment
fn flowmap(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let flow = textureLoad(previousMap, vec2u(position.xy), 0).rgb * params.dissipation;
  if (params.moving == 0) {
    return vec4f(flow, 1);
  }

  let uv = position.xy / vec2f(textureDimensions(previousMap));
  let speed = length(params.velocity);
  let stamp = vec3f(params.velocity / max(speed, 1), 1 - pow(1 - min(speed, 1), 3));
  let falloff = 1 - smoothstep(0, FLOW_RADIUS, distanceToPath(uv));
  return vec4f(mix(flow, stamp, falloff), 1);
}
