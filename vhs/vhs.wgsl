// A worn VHS tape, on the screen of an old TV.
//
// The tape works by whole lines: each one slides on its own, with its own noise. It keeps the
// brightness rather sharp, but smears the colour to the right, and mistakes fine details for colour.

struct Tape {
  resolution: vec2f, // in CSS pixels
  time: f32,
  pitch: f32, // height of a line, in pixels of the screen
  wave: f32, // slow bends that go down the picture
  jitter: f32, // of each line
  speed: f32,
  roll: f32, // how many pictures it has rolled by
  impact: vec2f, // how far down the screen, how strong
  wear: f32, // snow, dropouts and torn lines
  scanlines: f32,
  color: f32,
  noise: f32,
  glow: f32,
  band: f32, // how far down the screen the tracking is lost
  shove: f32, // to the side, in widths of the screen
  stopped: f32, // 1 before the tape plays
}

@group(0) @binding(0) var<uniform> tape: Tape;
@group(0) @binding(1) var repeated: sampler;
@group(0) @binding(2) var source: texture_2d<f32>;
@group(0) @binding(3) var blurred: texture_2d<f32>;
@group(0) @binding(4) var player: texture_2d<f32>;

override HORIZONTAL = true;

const BLUE = vec3f(0.03, 0.08, 0.72); // what the player shows without a tape
const COLUMN = 2.0; // width of a pixel of the display, in CSS pixels
const TAU = 6.283185;
const RADIUS = 6; // of the glow
const RATE = 30.0; // pictures per second on the tape, for all that flickers
const CARRIER = 4.3; // width of a detail that turns into colour, in CSS pixels
const SMEAR = 28; // of the colour, in CSS pixels
const REACH = 14.0; // of a line towards the next one, in CSS pixels
const REACH_STEPS = 10.0;
const TORN = 0.03; // height of the strip at the bottom, where the video heads switch
const BAND = 0.05; // height of the lines where the tracking is lost
const IMPACT = 0.07; // height of the lines that a hit shakes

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

// From 0 to 1, stretched along a line and different on the next one
fn streaks(x: f32, seed: f32) -> f32 {
  let cell = floor(x);
  return mix(hash(vec2f(cell, seed)), hash(vec2f(cell + 1.0, seed)), smoothstep(0.0, 1.0, fract(x)));
}

fn bump(distance: f32, size: f32) -> f32 {
  return exp(-distance * distance / (size * size));
}

// How badly the tape is read at this height, from 0 to 1
fn tracking(y: f32) -> f32 {
  return bump(y - tape.band, BAND);
}

fn read(place: vec2f) -> vec3f {
  // Past the sides there is no picture, it doesn't come back on the other one
  let inside = step(0.0, place.x) * step(place.x, 1.0);
  return textureSampleLevel(source, repeated, place, 0.0).rgb * inside;
}

const LUMA = vec3f(0.299, 0.587, 0.114);

fn brightness(place: vec2f) -> f32 {
  return dot(read(place), LUMA);
}

fn toRgb(y: f32, iq: vec2f) -> vec3f {
  return y + vec3f(
    dot(iq, vec2f(0.956, 0.621)),
    dot(iq, vec2f(-0.272, -0.647)),
    dot(iq, vec2f(-1.106, 1.703)),
  );
}

struct Line {
  y: f32, // of its middle
  seed: f32, // changes with each picture
  torn: f32,
  band: f32,
  hit: f32,
  slide: f32,
}

fn getLine(index: f32) -> Line {
  var line: Line;
  let y = (index + 0.5) * tape.pitch / f32(textureDimensions(source).y);
  let picture = floor(tape.time * RATE);
  line.y = y;
  line.seed = index + fract(picture * 0.6180339) * 4096.0;
  line.torn = smoothstep(1.0 - TORN, 1.0, y);
  line.band = tracking(y) * min(tape.wear, 1.0);
  line.hit = tape.impact.y * bump(y - tape.impact.x, IMPACT);

  // To the power of 3, for bends that are rare but large
  let own = hash(vec2f(line.seed, 1.0)) - 0.5;
  let flow = y + tape.time * tape.speed;
  let bend = noise(flow * 4.5) * 0.2;
  // The top of the picture takes longer to line up again
  let shove = tape.shove * (0.25 + 1.6 * exp(-y * 5.0));
  line.slide = shove + bend * bend * bend * tape.wave * tape.wave
    + (noise(flow * 75.0) + own * 0.2) * tape.jitter * 0.001
    + line.torn * line.torn * 0.12 + line.torn * own * 0.05
    + line.band * (own * 0.015 + 0.012)
    + line.hit * (own * 0.02 + noise(y * 40.0 + picture) * 0.09);
  return line;
}

@fragment
fn tapeFragment(in: Varyings) -> @location(0) vec4f {
  let index = floor(in.clip.y / tape.pitch);
  let line = getLine(index);
  let seed = line.seed;
  let pixel = 1.0 / tape.resolution;

  // Lines that slide a lot are read at their middle only, to be as sharp as each other
  let height = mix(in.uv.y, line.y, smoothstep(0.5, 3.0, abs(line.slide) * tape.resolution.x));
  let place = vec2f(in.uv.x + line.slide, height + tape.roll);

  // Rather sharp, but it reaches to where the next line has gone: a thin edge doesn't break into dots
  let gap = clamp(getLine(index + 1.0).slide - line.slide, -REACH * pixel.x, REACH * pixel.x);
  var luma = brightness(place) * 0.6
    + (brightness(place - vec2f(pixel.x * 0.7, 0.0)) + brightness(place + vec2f(pixel.x * 0.7, 0.0))) * 0.2;
  for (var i = 1.0; i <= REACH_STEPS; i += 1.0) {
    luma = max(luma, brightness(place + vec2f(gap * i / REACH_STEPS, 0.0)) * 0.8);
  }

  // Colour is stored as a fast wave on top of the brightness, so details as thin as the wave are read
  // as colour, late and blurred. The hue turns slowly from line to line.
  let phase = index * 0.11 + floor(tape.time * RATE) * 0.05;
  var iq = vec2f(0.0);
  var own = vec2f(0.0); // of the picture itself
  var weights = 0.0;
  for (var i = 0; i < SMEAR; i++) {
    let offset = f32(i);
    let weight = (offset + 1.0) * exp(-offset / 5.0);
    let x = place.x - offset * pixel.x;
    let angle = x * tape.resolution.x / CARRIER * TAU + phase;
    let color = read(vec2f(x, place.y));
    iq += vec2f(cos(angle), sin(angle)) * dot(color, LUMA) * weight;
    own += vec2f(dot(color, vec3f(0.596, -0.274, -0.322)), dot(color, vec3f(0.211, -0.523, 0.312))) * weight;
    weights += weight;
  }
  iq = (iq * 2.0 * tape.color + own) / weights;

  // Noise
  let x = in.uv.x * tape.resolution.x;
  let grain = streaks(x / 5.0, seed) * 0.6 + streaks(x / 1.3, seed + 0.5) * 0.4 - 0.5;
  luma += grain * tape.noise * (1.0 + 0.15 * tape.wear);
  iq += (vec2f(streaks(x / 40.0, seed + 0.2), streaks(x / 40.0, seed + 0.7)) - 0.5) * tape.noise * 0.35;

  // Snow, where the tape is hardly read
  let lost = clamp(line.torn * 0.8 * min(tape.wear, 1.0) + line.band * 0.55 + line.hit * 0.5, 0.0, 1.0);
  let snow = streaks(x / 9.0, seed + 0.3) * streaks(x / 2.0, seed + 0.9);
  luma = mix(luma, luma * 0.7, lost) + smoothstep(0.75 - lost * 0.4, 1.0, snow) * lost;

  // Dropouts: where the tape has lost its coating, a line starts white then fades
  let chance = 0.0009 * tape.wear + lost * 0.03;
  let edge = hash(vec2f(seed, 5.0)) * tape.resolution.x;
  let size = 12.0 + 90.0 * pow(hash(vec2f(seed, 6.0)), 3.0);
  let dropout = step(hash(vec2f(seed, 4.0)), chance) * step(edge, x) * exp(-max(x - edge, 0.0) / size);
  luma = mix(luma, 0.9, dropout * step(0.05, dropout));

  // The player and the TV write over the picture, out of reach of the tape. Its alpha is already
  // multiplied.
  let column = in.uv.x * tape.resolution.x / COLUMN;
  let spot = vec2f(column, index + 0.5) / vec2f(textureDimensions(player));
  let display = textureSampleLevel(player, repeated, spot, 0.0);
  let picture = mix(toRgb(luma, iq), BLUE, tape.stopped);
  return vec4f(picture * (1.0 - display.a) + display.rgb, 1.0);
}

@fragment
fn blur(in: Varyings) -> @location(0) vec4f {
  let texel = fwidth(in.uv) * select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), HORIZONTAL);
  var sum = vec3f(0.0);
  var weights = 0.0;
  for (var i = -RADIUS; i <= RADIUS; i++) {
    let offset = f32(i);
    let weight = exp(-0.5 * offset * offset / 9.0);
    let color = textureSampleLevel(source, repeated, in.uv + texel * offset, 0.0).rgb;
    sum += clamp(color, vec3f(0.0), vec3f(1.0)) * weight;
    weights += weight;
  }
  return vec4f(sum / weights, 1.0);
}

@fragment
fn screenFragment(in: Varyings) -> @location(0) vec4f {
  let picture = clamp(textureSampleLevel(source, repeated, in.uv, 0.0).rgb, vec3f(0.0), vec3f(1.0));
  let glow = textureSampleLevel(blurred, repeated, in.uv, 0.0).rgb * tape.glow;
  let color = 1.0 - (1.0 - picture) * (1.0 - glow);
  // They belong to the screen, so they don't move, and are as many pixels high as each other. Green
  // is a little lower than red and blue.
  let angle = floor(in.clip.y % tape.pitch) / tape.pitch * TAU;
  let light = 0.5 + 0.5 * cos(vec3f(angle, angle - 0.7, angle));
  // Brighter between them, to make up for the darker lines
  return vec4f(color * mix(vec3f(1.0), light, tape.scanlines) * (1.0 + 0.5 * tape.scanlines), 1.0);
}
