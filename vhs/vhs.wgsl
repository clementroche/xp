// A worn tape on an old TV: lines that slide sideways, colours that don't line up, scanlines, a glow
// and grain.

struct Tape {
  resolution: vec2f, // in CSS pixels
  time: f32,
  wave: f32, // slow bends that go down the picture
  jitter: f32, // of each line
  speed: f32,
  roll: f32, // how many pictures it has rolled by
  scanlines: f32,
  shift: vec2f, // of the red and of the blue, in opposite directions
  grain: f32,
  glow: f32,
}

@group(0) @binding(0) var<uniform> tape: Tape;
@group(0) @binding(1) var repeated: sampler;
@group(0) @binding(2) var source: texture_2d<f32>;
@group(0) @binding(3) var blurred: texture_2d<f32>;

override HORIZONTAL = true;

const RADIUS = 6;
const SCANLINES = 2000.0; // radians from the top to the bottom

struct Varyings {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn fullscreen(@builtin(vertex_index) index: u32) -> Varyings {
  let uv = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return Varyings(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), uv);
}

fn hash(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// From -1 to 1, smooth along x
fn noise(x: f32) -> f32 {
  let cell = floor(x);
  let t = fract(x);
  let slopes = vec2f(hash(vec2f(cell, 7.0)), hash(vec2f(cell + 1.0, 7.0))) * 2.0 - 1.0;
  let ease = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  return 2.0 * mix(slopes.x * t, slopes.y * (t - 1.0), ease);
}

fn play(uv: vec2f) -> vec3f {
  let y = uv.y + tape.time * tape.speed;
  // To the power of 3, for bends that are rare but large
  let bend = pow(abs(noise(y * 4.5) * 0.2), 3.0) * sign(noise(y * 4.5)) * tape.wave * tape.wave;
  let slide = bend + noise(y * 75.0) * tape.jitter * 0.001;
  let place = vec2f(uv.x + slide, uv.y + tape.roll);

  let color = vec3f(
    textureSampleLevel(source, repeated, place + tape.shift, 0.0).r,
    textureSampleLevel(source, repeated, place, 0.0).g,
    textureSampleLevel(source, repeated, place - tape.shift, 0.0).b,
  );
  // Green lines between pink ones
  let line = fract(place.y) * SCANLINES;
  return color * (1.0 + 0.1 * tape.scanlines + vec3f(sin(line), cos(line), sin(line)) * 0.4 * tape.scanlines);
}

@fragment
fn blur(in: Varyings) -> @location(0) vec4f {
  let texel = fwidth(in.uv) * select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), HORIZONTAL);
  var sum = vec3f(0.0);
  var weights = 0.0;
  for (var i = -RADIUS; i <= RADIUS; i++) {
    let offset = f32(i);
    let weight = exp(-0.5 * offset * offset / 9.0);
    sum += textureSampleLevel(source, repeated, in.uv + texel * offset, 0.0).rgb * weight;
    weights += weight;
  }
  return vec4f(sum / weights, 1.0);
}

@fragment
fn tapeFragment(in: Varyings) -> @location(0) vec4f {
  return vec4f(play(in.uv), 1.0);
}

@fragment
fn screenFragment(in: Varyings) -> @location(0) vec4f {
  let picture = textureSampleLevel(source, repeated, in.uv, 0.0).rgb;
  let glow = textureSampleLevel(blurred, repeated, in.uv, 0.0).rgb * tape.glow;
  let grain = hash(floor(in.uv * tape.resolution) + fract(tape.time * 7.13) * 911.0) - 0.5;
  return vec4f(1.0 - (1.0 - min(picture, vec3f(1.0))) * (1.0 - glow) - grain * tape.grain, 1.0);
}
