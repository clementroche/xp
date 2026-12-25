// Fluid simulation in render passes, after the one of OGL:
// https://oframe.github.io/ogl/examples/?src=post-fluid-distortion.html
// The velocity is in texels per second. What it carries, the density, is how the pointer moved in rg
// and how far it went in b.

struct Params {
  pointer: vec2f,
  previous: vec2f,
  force: vec2f, // of the whole move since the last frame
  aspect: f32,
  splats: f32, // along the move, 0 when the pointer is still
  dt: f32,
  velocityDissipation: f32,
  densityDissipation: f32,
  pressureDissipation: f32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var linear: sampler;
@group(0) @binding(2) var source: texture_2d<f32>;
@group(0) @binding(3) var other: texture_2d<f32>;

const RADIUS = 0.002;
const CURL = 20.0;

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

struct Neighbours {
  left: vec2f,
  right: vec2f,
  top: vec2f,
  bottom: vec2f,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Varyings {
  let uv = vec2f(f32((index << 1) & 2), f32(index & 2));
  return Varyings(vec4f(uv.x * 2 - 1, 1 - uv.y * 2, 0, 1), uv);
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

// Several splats along the move, so that a fast one leaves no gap
@fragment
fn splat(in: Varyings) -> @location(0) vec4f {
  var amount = 0.0;
  for (var i = 1.0; i <= params.splats; i += 1) {
    let point = mix(params.previous, params.pointer, i / params.splats);
    let offset = (in.uv - point) * vec2f(params.aspect, 1);
    amount += exp(-dot(offset, offset) / RADIUS) / params.splats;
  }
  let color = vec3f(params.force, length(params.force));
  let base = textureLoad(source, vec2i(in.position.xy), 0).rgb;
  return vec4f(base + color * amount, 1);
}

@fragment
fn curl(in: Varyings) -> @location(0) vec4f {
  let velocity = loadNeighbours(source, vec2i(in.position.xy));
  let vorticity = velocity.right.y - velocity.left.y - velocity.bottom.x + velocity.top.x;
  return vec4f(0.5 * vorticity, 0, 0, 1);
}

// Gives back to the swirls the energy that the grid loses. source: velocity, other: curl.
@fragment
fn vorticity(in: Varyings) -> @location(0) vec4f {
  let texel = vec2i(in.position.xy);
  let curl = loadNeighbours(other, texel);
  let gradient = 0.5 * vec2f(
    abs(curl.bottom.x) - abs(curl.top.x),
    abs(curl.left.x) - abs(curl.right.x),
  );
  let force = gradient / (length(gradient) + 0.0001) * CURL * load(other, texel).x;
  return vec4f(load(source, texel) + force * params.dt, 0, 1);
}

// The fluid bounces on the edges of the picture
@fragment
fn divergence(in: Varyings) -> @location(0) vec4f {
  let texel = vec2i(in.position.xy);
  let last = vec2i(textureDimensions(source)) - 1;
  let velocity = load(source, texel);
  let near = loadNeighbours(source, texel);
  let left = select(near.left.x, -velocity.x, texel.x == 0);
  let right = select(near.right.x, -velocity.x, texel.x == last.x);
  let top = select(near.top.y, -velocity.y, texel.y == 0);
  let bottom = select(near.bottom.y, -velocity.y, texel.y == last.y);
  return vec4f(0.5 * (right - left + bottom - top), 0, 0, 1);
}

@fragment
fn fadePressure(in: Varyings) -> @location(0) vec4f {
  return vec4f(load(source, vec2i(in.position.xy)) * params.pressureDissipation, 0, 1);
}

// source: pressure, other: divergence
@fragment
fn pressure(in: Varyings) -> @location(0) vec4f {
  let texel = vec2i(in.position.xy);
  let near = loadNeighbours(source, texel);
  let sum = near.left.x + near.right.x + near.top.x + near.bottom.x;
  return vec4f((sum - load(other, texel).x) * 0.25, 0, 0, 1);
}

// source: velocity, other: pressure
@fragment
fn subtractGradient(in: Varyings) -> @location(0) vec4f {
  let texel = vec2i(in.position.xy);
  let pressure = loadNeighbours(other, texel);
  let gradient = vec2f(pressure.right.x - pressure.left.x, pressure.bottom.x - pressure.top.x);
  return vec4f(load(source, texel) - gradient, 0, 1);
}

// source: what is carried, other: velocity
fn advect(uv: vec2f) -> vec3f {
  let velocity = textureSampleLevel(other, linear, uv, 0).xy;
  let origin = uv - params.dt * velocity / vec2f(textureDimensions(other));
  return textureSampleLevel(source, linear, origin, 0).rgb;
}

@fragment
fn advectVelocity(in: Varyings) -> @location(0) vec4f {
  return vec4f(advect(in.uv) * params.velocityDissipation, 1);
}

@fragment
fn advectDensity(in: Varyings) -> @location(0) vec4f {
  return vec4f(advect(in.uv) * params.densityDissipation, 1);
}
