// The camera becomes light, the light becomes edges, and each cell of the grid picks a character.
// Each step is a texture that the next one reads.

const CELLS = 48;
const SAMPLES = 8; // of each cell, on a side
const SIZE = CELLS * SAMPLES; // of the light and the edges, on a side
const BLUR = 4; // pixels on each side
const PI = 3.14159265;

struct Settings {
  // The part of the camera that shows, from 0 to 1
  center: vec2f,
  frame: vec2f,
  brightness: f32,
  contrast: f32,
  saturation: f32,
  gamma: f32,
  // Of the edges
  sigma: f32,
  spread: f32,
  amount: f32,
  threshold: f32,
  coverage: f32,
  // Of the characters: how many in the ramp, and how wide in pixels
  ramp: f32,
  cell: f32,
  // Of the step that shows under the characters
  view: f32,
  opacity: f32,
  // Over time: how much of the new frame to take, and how much better another character has to be
  blend: f32,
  hold: f32,
}

@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var linear: sampler;
@group(0) @binding(2) var camera: texture_2d<f32>;
@group(0) @binding(3) var mask: texture_2d<f32>;
@group(0) @binding(4) var light: texture_2d<f32>;
@group(0) @binding(5) var detail: texture_2d<f32>;
@group(0) @binding(6) var edges: texture_2d<f32>;
// Of each cell: its character, its light, how sure it is a person, and the direction of its edge
@group(0) @binding(7) var characters: texture_2d<f32>;
@group(0) @binding(8) var glyphs: texture_2d<f32>;
@group(0) @binding(9) var last_votes: texture_2d<f32>;
@group(0) @binding(10) var last_characters: texture_2d<f32>;

@vertex
fn fullscreen(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1) * 4 - 1, f32(i >> 1) * 4 - 1, 0, 1);
}

// From the square on the screen to the camera, as in a mirror
fn crop(uv: vec2f) -> vec2f {
  return (vec2f(1 - uv.x, uv.y) - 0.5) * settings.frame + settings.center;
}

fn luminance(color: vec3f) -> f32 {
  return dot(color, vec3f(0.2126, 0.7152, 0.0722));
}

fn grade(uv: vec2f) -> vec3f {
  let color = textureSampleLevel(camera, linear, uv, 0).rgb * settings.brightness;
  let contrasted = (color - 0.5) * settings.contrast + 0.5;
  let saturated = mix(vec3f(luminance(contrasted)), contrasted, settings.saturation);
  return pow(saturate(saturated), vec3f(settings.gamma));
}

@fragment
fn find_light(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return vec4f(luminance(grade(crop(position.xy / SIZE))));
}

// Difference of two blurs. It keeps the fine detail, for cleaner edges than those of the raw picture.
@fragment
fn find_detail(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let wide_sigma = settings.sigma * settings.spread;
  let falloff = -0.5 / vec2f(settings.sigma * settings.sigma, wide_sigma * wide_sigma);
  var sum = vec2f(0);
  var total = vec2f(0);
  for (var y = -BLUR; y <= BLUR; y++) {
    for (var x = -BLUR; x <= BLUR; x++) {
      let at = clamp(vec2i(position.xy) + vec2i(x, y), vec2i(0), vec2i(SIZE - 1));
      let weights = exp(f32(x * x + y * y) * falloff);
      sum += textureLoad(light, at, 0).r * weights;
      total += weights;
    }
  }
  let blurs = sum / total;
  return vec4f(blurs.x - blurs.y * settings.amount);
}

// From the angle of an edge to the character that draws it: | / — \
fn get_direction(angle: f32) -> u32 {
  return u32(angle * 4 + 0.5) % 4;
}

fn get_detail(position: vec4f, x: i32, y: i32) -> f32 {
  let at = clamp(vec2i(position.xy) + vec2i(x, y), vec2i(0), vec2i(SIZE - 1));
  return textureLoad(detail, at, 0).r;
}

// Sobel: how strong the edge is, and its angle from 0 to 1. Both ways along a line are the same angle.
@fragment
fn find_edges(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let top_left = get_detail(p, -1, -1);
  let top_right = get_detail(p, 1, -1);
  let bottom_left = get_detail(p, -1, 1);
  let bottom_right = get_detail(p, 1, 1);
  let gradient = vec2f(
    top_right + 2 * get_detail(p, 1, 0) + bottom_right - top_left - 2 * get_detail(p, -1, 0) - bottom_left,
    bottom_left + 2 * get_detail(p, 0, 1) + bottom_right - top_left - 2 * get_detail(p, 0, -1) - top_right,
  );
  // atan2 has no answer for a flat place
  let angle = select(atan2(gradient.y, gradient.x), 0, all(gradient == vec2f(0)));
  return vec4f(length(gradient), fract(angle / PI + 1), 0, 0);
}

struct Choice {
  @location(0) votes: vec4f,
  @location(1) character: vec4f,
}

// Picks the character of each cell. Noise and small moves would change it on each frame, so the votes, the
// light and the silhouette are blended with those of the frames before, and the last choice stays until
// another one clearly wins.
@fragment
fn choose(@builtin(position) position: vec4f) -> Choice {
  let cell = vec2i(position.xy);
  let last = textureLoad(last_characters, cell, 0);
  let hold = settings.hold;

  // The samples of the cell vote for the direction of its edge. A single one would miss the edges that
  // don't cross the middle.
  var now = vec4f(0);
  for (var y = 0; y < SAMPLES; y++) {
    for (var x = 0; x < SAMPLES; x++) {
      let edge = textureLoad(edges, cell * SAMPLES + vec2i(x, y), 0).rg;
      now[get_direction(edge.y)] += step(settings.threshold, edge.x);
    }
  }
  let votes = mix(textureLoad(last_votes, cell, 0), now / (SAMPLES * SAMPLES), settings.blend);
  let last_direction = u32(last.w);
  var direction = last_direction;
  for (var i = 0u; i < 4; i++) {
    let handicap = select(1.0, 1 + hold, direction == last_direction);
    if (votes[i] > votes[direction] * handicap) { direction = i; }
  }

  let uv = (vec2f(cell) + 0.5) / CELLS;
  let light_now = textureLoad(light, vec2i(uv * SIZE), 0).r;
  let person_now = textureSampleLevel(mask, linear, crop(uv), 0).r;
  let smooth_values = mix(last.yz, vec2f(light_now, person_now), settings.blend);

  // The ramp, then the edges. -1 is the background.
  var character = -1.0;
  let was_person = last.x >= 0;
  if (smooth_values.y >= 0.5 + select(0.5, -0.5, was_person) * hold) {
    let was_edge = last.x >= settings.ramp;
    let coverage = settings.coverage * (1 + select(hold, -hold, was_edge));
    let level = smooth_values.x * (settings.ramp - 1);
    if (dot(votes, vec4f(1)) >= coverage) {
      character = settings.ramp + f32(direction);
    } else if (was_person && !was_edge && level > last.x - hold && level < last.x + 1 + hold) {
      character = last.x;
    } else {
      character = clamp(floor(level), 0, settings.ramp - 1);
    }
  }
  return Choice(votes, vec4f(character, smooth_values, f32(direction)));
}

fn get_glyph(index: f32, pixel: vec2f) -> f32 {
  return textureLoad(glyphs, vec2i(vec2f(index * settings.cell, 0) + pixel), 0).r;
}

fn get_direction_color(direction: u32) -> vec3f {
  let colors = array(vec3f(0.3, 0.5, 1), vec3f(1, 0.9, 0.2), vec3f(1, 0.2, 0.2), vec3f(0.2, 1, 0.2));
  return colors[direction];
}

// In the order of VIEWS, in main.js
fn get_view(uv: vec2f, cell_uv: vec2f, direction: u32, is_edge: bool) -> vec3f {
  let at = vec2i(uv * SIZE);
  let edge = textureLoad(edges, at, 0).rg;
  switch u32(settings.view) {
    case 0: { return grade(crop(uv)); }
    case 1: { return grade(crop(cell_uv)); }
    case 2: { return vec3f(abs(textureLoad(detail, at, 0).r) * 12); }
    case 3: { return vec3f(edge.x * 6); }
    case 4: { return get_direction_color(get_direction(edge.y)) * step(settings.threshold, edge.x); }
    default: { return get_direction_color(direction) * select(0.25, 1, is_edge); }
  }
}

@fragment
fn draw(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let cell = floor(position.xy / settings.cell);
  let pixel = floor(position.xy) - cell * settings.cell;
  let cell_uv = (cell + 0.5) / CELLS;

  let choice = textureLoad(characters, vec2i(cell), 0);
  let is_edge = choice.x >= settings.ramp;
  let glyph = select(0, get_glyph(choice.x, pixel), choice.x >= 0);

  if (settings.opacity == 0) { return vec4f(vec3f(glyph), 1); }
  // The views are linear, the screen is not
  let view = pow(saturate(get_view(position.xy / (settings.cell * CELLS), cell_uv, u32(choice.w), is_edge)), vec3f(1 / 2.2));
  return vec4f(mix(vec3f(glyph), view, settings.opacity), 1);
}
