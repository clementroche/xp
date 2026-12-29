// Motion blur, after McGuire et al., "A Reconstruction Filter for Plausible Motion Blur", 2012.
// The velocity of a pixel is the path of its grains while the shutter is open, in pixels. Its angle is
// doubled: a path and its opposite are then the same, so the front and the back of the sphere, that
// turn opposite ways, don't cancel out.

const TILE = 48; // in pixels, at least half of MAX_TRAIL in draw.wgsl
const TAPS = 24.0; // on each side of a pixel

@group(0) @binding(0) var velocities: texture_2d<f32>;
@group(0) @binding(1) var tiles: texture_storage_2d<rgba16float, write>;

// xy is a sum, w is how many grains are in it
fn getVelocity(texel: vec4f) -> vec2f {
  return texel.xy / max(texel.w, 1e-3);
}

fn longest(a: vec2f, b: vec2f) -> vec2f {
  return select(a, b, dot(b, b) > dot(a, a));
}

// The longest velocity of each tile
@compute @workgroup_size(1)
fn reduce(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(velocities));
  let origin = vec2i(id.xy) * TILE;
  let end = min(origin + TILE, size);
  var result = vec2f(0.0);
  for (var y = origin.y; y < end.y; y++) {
    for (var x = origin.x; x < end.x; x++) {
      result = longest(result, getVelocity(textureLoad(velocities, vec2i(x, y), 0)));
    }
  }
  textureStore(tiles, id.xy, vec4f(result, 0.0, 0.0));
}

// Then of its neighbors, as their grains can reach it
@compute @workgroup_size(8, 8)
fn spread(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(velocities));
  if (any(vec2i(id.xy) >= size)) { return; }
  var result = vec2f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let tile = clamp(vec2i(id.xy) + vec2i(x, y), vec2i(0), size - 1);
      result = longest(result, textureLoad(velocities, tile, 0).xy);
    }
  }
  textureStore(tiles, id.xy, vec4f(result, 0.0, 0.0));
}

@group(0) @binding(2) var colors: texture_2d<f32>;
@group(0) @binding(3) var reach: texture_2d<f32>;
@group(0) @binding(4) var<uniform> background: vec4f;

@vertex
fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32(i & 1u), f32(i >> 1u)) * 4.0 - 1.0, 0.0, 1.0);
}

// What the grains of a pixel leave at a distance along the blur, as a difference with the background
fn gather(pixel: vec2i, direction: vec2f, distance: f32) -> vec3f {
  let velocity = getVelocity(textureLoad(velocities, pixel, 0));
  // cos(a) from cos(2a), where a is the angle between the path and the blur
  let length = length(velocity);
  let doubled = vec2f(direction.x * direction.x - direction.y * direction.y, 2.0 * direction.x * direction.y);
  let aligned = sqrt(saturate(0.5 + 0.5 * dot(velocity, doubled) / max(length, 1e-3)));
  let trail = max(length * aligned, 1.0);
  let reached = saturate(trail * 0.5 + 0.5 - distance);
  // A path spreads the color of its grain, so it gets fainter. The square root keeps fast grains in
  // sight, a real shutter would make them fade more.
  let exposure = sqrt(1.0 + 0.8 * (trail - 1.0)) / trail;
  return (textureLoad(colors, pixel, 0).rgb - background.rgb) * reached * exposure;
}

@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let pixel = vec2i(position.xy);
  let size = vec2i(textureDimensions(colors));
  let velocity = textureLoad(reach, pixel / TILE, 0).xy;
  let trail = length(velocity);
  if (trail < 1.0) { return vec4f(textureLoad(colors, pixel, 0).rgb, 1.0); }

  let angle = atan2(velocity.y, velocity.x) * 0.5;
  let direction = vec2f(cos(angle), sin(angle));
  var color = gather(pixel, direction, 0.0);
  let side = trail * 0.5 + 0.5;
  let stride = max(1.0, side / TAPS);
  for (var distance = stride; distance < side; distance += stride) {
    for (var way = -1.0; way <= 1.0; way += 2.0) {
      let tap = vec2i(floor(position.xy + direction * distance * way));
      if (any(tap < vec2i(0)) || any(tap >= size)) { continue; }
      color += gather(tap, direction, distance) * stride;
    }
  }
  return vec4f(background.rgb + color, 1.0);
}
