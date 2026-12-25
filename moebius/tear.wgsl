// Where the pointer tears the picture: how deep each point is inside the tear, 0 far from it.
// It is LIMIT minus the distance to the path of the pointer, which grows with time: the tear closes.

struct Params {
  pointer: vec2f,
  previous: vec2f,
  velocity: vec2f, // CSS pixels per millisecond
  aspect: f32,
  closing: f32, // since the last frame, of the height of the picture like all distances
  moving: f32, // 1 while the pointer moves
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var previousTear: texture_2d<f32>;

const LIMIT = 0.2; // the same as in picture.wgsl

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
  let depth = max(textureLoad(previousTear, vec2u(position.xy), 0).r - params.closing, 0);
  if (params.moving == 0) {
    return vec4f(depth, 0, 0, 1);
  }

  let uv = position.xy / vec2f(textureDimensions(previousTear));
  // The faster the pointer, the larger the hole
  let speed = length(params.velocity * params.velocity * 0.005);
  let distance = distanceToPath(uv) - min(0.1, speed);
  return vec4f(max(depth, LIMIT - distance), 0, 0, 1);
}
