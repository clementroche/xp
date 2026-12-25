// A fluid on the river, that the pointer stirs. In render passes, after the one of OGL:
// https://oframe.github.io/ogl/examples/?src=post-fluid-distortion.html
// Its maps are a window on the river that moves with the camera. The velocity is in texels per second.
// What it carries, the flow, is how the pointer moved, from 0 to about 1.

struct Params {
  origin: vec2f, // x and s of the first corner
  shift: vec2f, // how far the window moved since the last time, in texels of the velocity
  dt: f32,
  gust: f32, // the new one, negative when there is none
  velocityDissipation: f32,
  flowDissipation: f32,
  pressureDissipation: f32,
}

// Keep in sync with scene.wgsl
struct Gust {
  origin: vec2f, // x and s
  end: vec2f,
  strength: f32,
  radius: f32,
  time: f32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var bilinear: sampler;
@group(0) @binding(2) var source: texture_2d<f32>;
@group(0) @binding(3) var other: texture_2d<f32>;
@group(0) @binding(4) var<storage, read> gusts: array<Gust>;

const SIZE = vec2f(40.0, 64.0); // of the window. Keep in sync with fluid.js and scene.wgsl
const SPEED = 26.0; // of the water under a full gust, in texels per second
const CURL = 20.0;

struct Neighbours {
  left: vec2f,
  right: vec2f,
  before: vec2f,
  after: vec2f,
}

@vertex
fn fullscreen(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(f32((index << 1u) & 2u) * 2.0 - 1.0, 1.0 - f32(index & 2u) * 2.0, 0.0, 1.0);
}

fn load(map: texture_2d<f32>, texel: vec2i) -> vec2f {
  return textureLoad(map, clamp(texel, vec2i(0), vec2i(textureDimensions(map)) - 1), 0).xy;
}

fn loadNeighbours(map: texture_2d<f32>, texel: vec2i) -> Neighbours {
  return Neighbours(
    load(map, texel - vec2i(1, 0)),
    load(map, texel + vec2i(1, 0)),
    load(map, texel - vec2i(0, 1)),
    load(map, texel + vec2i(0, 1)),
  );
}

// What was at this place before the window moved. Nothing, when it was out of the window.
fn loadMoved(texel: vec2i, scale: f32) -> vec2f {
  let before = texel + vec2i(params.shift * scale);
  let isIn = all(before >= vec2i(0)) && all(before < vec2i(textureDimensions(source)));
  return select(vec2f(0.0), load(source, before), isIn);
}

// Pulls what is under the gust along with it
fn stir(position: vec4f, scale: f32, full: f32) -> vec4f {
  let base = loadMoved(vec2i(position.xy), scale);
  let gust = gusts[u32(max(params.gust, 0.0))];
  // A gust in the sky has no strength, and no place
  if (params.gust < 0.0 || gust.strength == 0.0) {
    return vec4f(base, 0.0, 1.0);
  }
  let path = gust.end - gust.origin;
  let p = params.origin + position.xy / vec2f(textureDimensions(source)) * SIZE - gust.origin;
  let near = p - path * saturate(dot(p, path) / max(dot(path, path), 0.0001));
  let radius = gust.radius * 0.45;
  let amount = exp(-dot(near, near) / (radius * radius)) * smoothstep(0.0, 0.1, gust.strength);
  let pull = path / max(length(path), 0.0001) * sqrt(gust.strength) * full;
  return vec4f(mix(base, pull, amount * 0.6), 0.0, 1.0);
}

@fragment
fn stirVelocity(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return stir(position, 1.0, SPEED);
}

@fragment
fn stirFlow(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return stir(position, 2.0, 1.0);
}

@fragment
fn curl(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let velocity = loadNeighbours(source, vec2i(position.xy));
  let turn = velocity.right.y - velocity.left.y - velocity.after.x + velocity.before.x;
  return vec4f(0.5 * turn, 0.0, 0.0, 1.0);
}

// Gives back to the swirls the energy that the grid loses. source: velocity, other: curl.
@fragment
fn swirl(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let texel = vec2i(position.xy);
  let near = loadNeighbours(other, texel);
  let gradient = 0.5 * vec2f(abs(near.after.x) - abs(near.before.x), abs(near.left.x) - abs(near.right.x));
  let force = gradient / (length(gradient) + 0.0001) * CURL * load(other, texel).x;
  return vec4f(load(source, texel) + force * params.dt, 0.0, 1.0);
}

@fragment
fn divergence(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let near = loadNeighbours(source, vec2i(position.xy));
  return vec4f(0.5 * (near.right.x - near.left.x + near.after.y - near.before.y), 0.0, 0.0, 1.0);
}

@fragment
fn fadePressure(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return vec4f(loadMoved(vec2i(position.xy), 1.0) * params.pressureDissipation, 0.0, 1.0);
}

// source: pressure, other: divergence
@fragment
fn pressure(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let texel = vec2i(position.xy);
  let near = loadNeighbours(source, texel);
  let sum = near.left.x + near.right.x + near.before.x + near.after.x;
  return vec4f((sum - load(other, texel).x) * 0.25, 0.0, 0.0, 1.0);
}

// source: velocity, other: pressure
@fragment
fn subtractGradient(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let texel = vec2i(position.xy);
  let near = loadNeighbours(other, texel);
  let gradient = vec2f(near.right.x - near.left.x, near.after.x - near.before.x);
  return vec4f(load(source, texel) - gradient, 0.0, 1.0);
}

// source: what is carried, other: velocity
fn advect(position: vec4f) -> vec2f {
  let uv = position.xy / vec2f(textureDimensions(source));
  let velocity = textureSampleLevel(other, bilinear, uv, 0.0).xy;
  return textureSampleLevel(source, bilinear, uv - params.dt * velocity / vec2f(textureDimensions(other)), 0.0).xy;
}

@fragment
fn advectVelocity(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return vec4f(advect(position) * params.velocityDissipation, 0.0, 1.0);
}

@fragment
fn advectFlow(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return vec4f(advect(position) * params.flowDissipation, 0.0, 1.0);
}
