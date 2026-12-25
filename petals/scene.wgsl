// A valley without end. Places are given by x, across the valley, and s, how far along it they are.
// Everything follows from them, so the valley never repeats, and scrolling back finds the same one.
// Colours are the ones on screen.

struct Scene {
  viewProjection: mat4x4f,
  right: vec4f, // of the camera, as long as half of the screen
  up: vec4f,
  forward: vec4f,
  eye: vec3f,
  time: f32,
  travelled: f32, // where the camera is along the valley
  start: f32, // where the maps begin, just behind it
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var bilinear: sampler;
@group(1) @binding(0) var land: texture_2d<f32>; // height, grass, tint, flowers
@group(1) @binding(1) var light: texture_2d<f32>; // normal along x and s, sunlight
@group(1) @binding(2) var petals: texture_2d<f32>;

// Keep in sync with field.js
const SIZE = 200.0; // of the maps
const GROUND_CELLS = 200u;

const TAU = 6.283185307179586;
const SUN = vec3f(0.68, 0.53, -0.507); // from the right, ahead
const HAZE = vec3f(0.98, 0.972, 0.95);
const GRASS_HEIGHT = 0.9;

fn project(position: vec3f) -> vec4f {
  return scene.viewProjection * vec4f(position, 1.0);
}

// From x and s to the space of the camera, that stays at 0 and looks towards -z
fn place(x: f32, height: f32, s: f32) -> vec3f {
  return vec3f(x, height, scene.travelled - s);
}

fn getUV(x: f32, s: f32) -> vec2f {
  return vec2f(x / SIZE + 0.5, (s - scene.start) / SIZE);
}

fn sampleLand(uv: vec2f) -> vec4f {
  return textureSampleLevel(land, bilinear, uv, 0.0);
}

fn sampleLight(uv: vec2f) -> f32 {
  return textureSampleLevel(light, bilinear, uv, 0.0).z;
}

fn getSky(direction: vec3f) -> vec3f {
  let low = mix(HAZE, vec3f(0.80, 0.90, 0.96), smoothstep(0.02, 0.42, direction.y));
  let sky = mix(low, vec3f(0.36, 0.55, 0.78), smoothstep(0.3, 1.0, direction.y));
  let glow = pow(max(dot(direction, SUN), 0.0), 6.0);
  return mix(sky, vec3f(1.0, 0.985, 0.93), glow * 0.6);
}

fn applyHaze(color: vec3f, depth: f32) -> vec3f {
  let far = depth / 125.0;
  return mix(saturate(color), HAZE, max(1.0 - exp(-far * far), smoothstep(130.0, 188.0, depth)));
}

fn getGrassColor(tint: f32, sun: f32) -> vec3f {
  let lit = mix(vec3f(0.38, 0.60, 0.13), vec3f(0.76, 0.83, 0.22), tint);
  let shaded = mix(vec3f(0.12, 0.27, 0.10), vec3f(0.24, 0.40, 0.13), tint);
  return mix(shaded, lit, sun);
}

fn getSandColor(sun: f32) -> vec3f {
  return mix(vec3f(0.44, 0.45, 0.40), vec3f(0.90, 0.85, 0.72), sun);
}

// Random

fn random(seed: ptr<function, u32>) -> f32 {
  *seed = *seed * 747796405u + 2891336453u;
  let word = ((*seed >> ((*seed >> 28u) + 4u)) ^ *seed) * 277803737u;
  return f32((word >> 22u) ^ word) / 4294967296.0;
}

fn mod289(x: vec3f) -> vec3f {
  return x - floor(x / 289.0) * 289.0;
}

fn permute(x: vec3f) -> vec3f {
  return mod289((x * 34.0 + 1.0) * x);
}

// Simplex 2D noise by Ian McEwan and Stefan Gustavson (https://github.com/stegu/webgl-noise)
fn noise(v: vec2f) -> f32 {
  let i = floor(v + dot(v, vec2f(0.366025403784439)));
  let x0 = v - i + dot(i, vec2f(0.211324865405187));
  let i1 = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), x0.x > x0.y);
  let x1 = x0 + 0.211324865405187 - i1;
  let x2 = x0 - 0.577350269189626;
  let cell = mod289(vec3f(i, 0.0));
  let p = permute(permute(cell.y + vec3f(0.0, i1.y, 1.0)) + cell.x + vec3f(0.0, i1.x, 1.0));
  var m = max(0.5 - vec3f(dot(x0, x0), dot(x1, x1), dot(x2, x2)), vec3f(0.0));
  m = m * m * m * m;
  let x = 2.0 * fract(p * 0.024390243902439) - 1.0;
  let h = abs(x) - 0.5;
  let a = x - floor(x + 0.5);
  m *= 1.79284291400159 - 0.85373472095314 * (a * a + h * h);
  return 130.0 * dot(m, vec3f(a.x * x0.x + h.x * x0.y, a.y * x1.x + h.y * x1.y, a.z * x2.x + h.z * x2.y));
}

// Maps of the land around the camera

struct Screen {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn screenVertex(@builtin(vertex_index) index: u32) -> Screen {
  let uv = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return Screen(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0, 1.0), uv);
}

// How far the water is, negative inside the river. Keep the bends in sync with main.js
fn getShore(x: f32, s: f32) -> f32 {
  let middle = 7.0 * sin(s * 0.045) + 4.0 * sin(s * 0.0273 + 1.3) + 1.4 * sin(s * 0.11);
  let bend = 0.315 * cos(s * 0.045) + 0.109 * cos(s * 0.0273 + 1.3) + 0.154 * cos(s * 0.11);
  let width = 3.3 + 0.9 * sin(s * 0.071 + 2.0) + 0.5 * sin(s * 0.19);
  return abs(x - middle) / sqrt(1.0 + bend * bend) - width;
}

@fragment
fn landFragment(screen: Screen) -> @location(0) vec4f {
  let x = (screen.uv.x - 0.5) * SIZE;
  let s = scene.start + screen.uv.y * SIZE;
  let p = vec2f(x, s);
  let shore = getShore(x, s) + noise(p * 0.22) * 0.5 + noise(p * 0.6) * 0.2;

  let bank = smoothstep(-1.2, 1.4, shore) * 1.3 - 0.8;
  let hills = smoothstep(3.0, 52.0, shore) * (6.0 + 16.0 * (noise(p * vec2f(0.021, 0.017)) * 0.5 + 0.5));
  let mounds = smoothstep(0.5, 20.0, shore) *
    (4.6 * (noise(p * 0.052 + 40.0) * 0.5 + 0.5) + 0.7 * noise(p * 0.15) + 0.16 * noise(p * 0.5));

  let bare = smoothstep(0.62, 0.9, noise(p * vec2f(0.085, 0.07) + 90.0) + noise(p * 0.4) * 0.2 + noise(p * 1.1) * 0.12);
  let grass = smoothstep(0.1, 1.0, shore) * (1.0 - bare);
  let tint = saturate(noise(p * 0.035 + 9.0) * 0.4 + noise(p * 0.16) * 0.16 + 0.5);
  let flowers = smoothstep(-0.4, 0.5, noise(p * vec2f(0.05, 0.036) - 30.0) + noise(p * 0.2) * 0.2);
  return vec4f(bank + hills + mounds, grass, tint, flowers * smoothstep(0.6, 2.0, shore) * grass);
}

@fragment
fn lightFragment(screen: Screen) -> @location(0) vec4f {
  let texel = 1.0 / vec2f(textureDimensions(land));
  let around = texel * SIZE * 2.0;
  let height = sampleLand(screen.uv).x;
  let normal = normalize(vec3f(
    (sampleLand(screen.uv - vec2f(texel.x, 0.0)).x - sampleLand(screen.uv + vec2f(texel.x, 0.0)).x) / around.x,
    1.0,
    (sampleLand(screen.uv - vec2f(0.0, texel.y)).x - sampleLand(screen.uv + vec2f(0.0, texel.y)).x) / around.y,
  ));

  // Hills cast shadows, softer when they are further away
  let sun = vec3f(SUN.xy, -SUN.z);
  var open = 1.0;
  for (var i = 1; i <= 40; i++) {
    let far = f32(i) * 0.4 + f32(i * i) * 0.022;
    let ray = vec3f(0.0, height, 0.0) + sun * far;
    let under = sampleLand(saturate(screen.uv + ray.xz / SIZE)).x;
    open = min(open, 0.5 + (ray.y - under + 0.25) * 5.0 / far);
  }
  let facing = smoothstep(0.0, 0.62, dot(normal, sun));
  return vec4f(normal.xz, smoothstep(0.0, 1.0, open) * facing, 1.0);
}

// Sky

@fragment
fn skyFragment(screen: Screen) -> @location(0) vec4f {
  let p = screen.uv * 2.0 - 1.0;
  let direction = scene.forward.xyz + scene.right.xyz * p.x - scene.up.xyz * p.y;
  return vec4f(getSky(normalize(direction)), 1.0);
}

// Ground

struct GroundVertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) spot: vec2f,
}

@vertex
fn groundVertex(@builtin(vertex_index) index: u32) -> GroundVertex {
  let cell = index / 6u;
  let corner = array(vec2u(0, 0), vec2u(0, 1), vec2u(1, 0), vec2u(0, 1), vec2u(1, 1), vec2u(1, 0))[index % 6u];
  let uv = vec2f(vec2u(cell % GROUND_CELLS, cell / GROUND_CELLS) + corner) / f32(GROUND_CELLS);
  let spot = vec2f((uv.x - 0.5) * SIZE, scene.start + uv.y * SIZE);
  return GroundVertex(project(place(spot.x, sampleLand(uv).x, spot.y)), uv, spot);
}

@fragment
fn groundFragment(vertex: GroundVertex) -> @location(0) vec4f {
  let map = sampleLand(vertex.uv);
  let sun = sampleLight(vertex.uv);
  let depth = 1.0 / vertex.position.w;
  let grain = noise(vertex.spot * 1.7) * 0.5 + noise(vertex.spot * 6.0) * 0.5 * exp(-depth / 40.0);
  // Between the blades up close, over them from afar
  let grass = getGrassColor(map.z, sun) * (mix(0.62, 0.92, smoothstep(10.0, 90.0, depth)) + grain * 0.07);
  let sand = getSandColor(sun) * (0.95 + grain * 0.09);
  return vec4f(applyHaze(mix(sand, grass, smoothstep(0.15, 0.6, map.y)), depth), 1.0);
}

// Grass. Many thin blades around the camera, then fewer and wider ones.

struct GrassTier {
  first: u32, // blade
  depth: f32,
  width: f32,
  blade: f32, // how wide a blade is
  near: vec2f, // where blades grow from nothing
  far: vec2f, // where they go back to nothing
}

const GRASS = array(
  GrassTier(0u, 26.0, 52.0, 0.075, vec2f(-2.0, -1.0), vec2f(18.0, 26.0)),
  GrassTier(130000u, 74.0, 132.0, 0.17, vec2f(15.0, 24.0), vec2f(58.0, 74.0)),
  GrassTier(300000u, 184.0, 200.0, 0.42, vec2f(52.0, 72.0), vec2f(165.0, 184.0)),
);

struct Spot {
  x: f32,
  s: f32,
  ahead: f32, // of the camera
  seed: u32,
}

// Something that grows in a box that follows the camera. It leaves on one side and comes back on
// the other, somewhere else.
fn getSpot(id: u32, depth: f32, width: f32) -> Spot {
  var seed = id * 1664525u + 1013904223u;
  _ = random(&seed);
  let phase = random(&seed);
  let turn = ceil((scene.travelled - 2.0) / depth - phase);
  let s = (turn + phase) * depth;
  seed ^= bitcast<u32>(i32(turn)) * 2654435761u;
  _ = random(&seed);
  let across = random(&seed) * width;
  let x = across + floor((scene.eye.x - across) / width + 0.5) * width;
  return Spot(x, s, s - scene.travelled, seed);
}

fn getWind(x: f32, s: f32) -> f32 {
  let gust = sin(x * 0.13 + s * 0.09 + scene.time * 1.1) + 0.6 * sin(x * 0.31 - s * 0.17 + scene.time * 1.9);
  return gust * 0.5;
}

struct GrassVertex {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
}

// Five vertices for each blade: two at the bottom, two in the middle, then the tip
@vertex
fn grassVertex(@builtin(vertex_index) index: u32) -> GrassVertex {
  let id = index / 5u;
  let corner = index % 5u;
  let tier = GRASS[select(select(0u, 1u, id >= GRASS[1].first), 2u, id >= GRASS[2].first)];
  let spot = getSpot(id, tier.depth, tier.width);
  var seed = spot.seed;
  let angle = random(&seed) * TAU;
  let bend = random(&seed) * TAU;
  let variation = random(&seed);

  let uv = getUV(spot.x, spot.s);
  let map = sampleLand(uv);
  let size = smoothstep(0.1, 0.7, map.y) *
    smoothstep(tier.near.x, tier.near.y, spot.ahead) *
    (1.0 - smoothstep(tier.far.x, tier.far.y, spot.ahead));
  if (size < 0.02 || abs(spot.x) > SIZE / 2.0) {
    return GrassVertex(vec4f(0.0, 0.0, 2.0, 1.0), vec3f(0.0));
  }

  let height = GRASS_HEIGHT * (0.6 + 0.7 * variation) * (0.75 + 0.6 * map.z) * size;
  let level = array(0.0, 0.0, 0.5, 0.5, 1.0)[corner];
  let side = array(1.0, -1.0, -0.7, 0.7, 0.0)[corner] * tier.blade / 2.0;
  // It leans with its neighbours, down the slope, and with the wind
  let slope = textureSampleLevel(light, bilinear, uv, 0.0).xyz;
  let lean = vec2f(cos(bend), sin(bend)) * 0.28 + slope.xy * 0.8 +
    vec2f(0.3 + 0.28 * getWind(spot.x, spot.s), 0.1 * sin(scene.time * 2.3 + bend));
  let reach = lean * level * level * height;

  let position = place(
    spot.x + cos(angle) * side + reach.x,
    map.x - 0.04 + level * height * (1.0 - 0.25 * dot(lean, lean)),
    spot.s + sin(angle) * side + reach.y,
  );
  let sun = slope.z;
  let color = getGrassColor(saturate(map.z + (variation - 0.5) * 0.3), sun) *
    mix(0.58, 1.02 + 0.12 * sun, level) * (0.92 + 0.16 * fract(variation * 7.0));
  let projected = project(position);
  return GrassVertex(projected, applyHaze(color, projected.w));
}

@fragment
fn grassFragment(vertex: GrassVertex) -> @location(0) vec4f {
  return vec4f(vertex.color, 1.0);
}

// Flowers. Poppies up close, and only their petals from afar.

const POPPY_DEPTH = 36.0;
const POPPY_WIDTH = 52.0;
const DOT_DEPTH = 184.0;
const DOT_WIDTH = 200.0;
const SWAP = vec2f(26.0, 36.0); // where one becomes the other

// Drifts of the same colour, and a few that got lost
fn getPetalColor(x: f32, s: f32, chance: f32) -> vec3f {
  let drift = noise(vec2f(x * 0.03, s * 0.024) + 77.0) + (chance - 0.5) * 0.9;
  if (drift > 0.62) {
    return vec3f(1.0, 0.95, 0.90);
  }
  if (drift > 0.34) {
    return vec3f(1.0, 0.62, 0.68);
  }
  if (drift < -0.72) {
    return vec3f(1.0, 0.60, 0.20);
  }
  return vec3f(0.95, 0.10, 0.07);
}

struct Poppy {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @builtin(instance_index) index: u32,
}

struct PoppyVertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) petals: vec3f,
  @location(2) @interpolate(flat) sun: f32,
}

@vertex
fn poppyVertex(poppy: Poppy) -> PoppyVertex {
  let spot = getSpot(poppy.index + 7000000u, POPPY_DEPTH, POPPY_WIDTH);
  var seed = spot.seed;
  let map = sampleLand(getUV(spot.x, spot.s));
  let size = 1.0 - smoothstep(SWAP.x, SWAP.y, spot.ahead);
  if (random(&seed) > map.w || size < 0.02) {
    return PoppyVertex(vec4f(0.0, 0.0, 2.0, 1.0), vec2f(0.0), vec3f(0.0), 0.0);
  }
  let angle = (random(&seed) - 0.5) * 2.4;
  let scale = (1.25 + random(&seed) * 0.6) * size;

  var p = poppy.position;
  p.x += (0.12 + 0.12 * getWind(spot.x, spot.s)) * p.y * p.y;
  p *= scale;
  let c = cos(angle);
  let s = sin(angle);
  return PoppyVertex(
    project(place(spot.x + c * p.x + s * p.z, map.x + p.y, spot.s + s * p.x - c * p.z)),
    poppy.uv,
    getPetalColor(spot.x, spot.s, random(&seed)),
    sampleLight(getUV(spot.x, spot.s)),
  );
}

@fragment
fn poppyFragment(vertex: PoppyVertex) -> @location(0) vec4f {
  let texel = textureSample(petals, bilinear, vertex.uv).rgb;
  // Only the petals are pure red
  let isPetal = saturate(1.0 - 4.0 * texel.g / max(texel.r, 0.01));
  let color = mix(texel, vertex.petals * pow(texel.r, 0.7), isPetal) * mix(0.72, 1.12, vertex.sun);
  return vec4f(applyHaze(color, 1.0 / vertex.position.w), 1.0);
}

struct DotVertex {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
}

@vertex
fn dotVertex(@builtin(vertex_index) index: u32, @builtin(instance_index) id: u32) -> DotVertex {
  let spot = getSpot(id + 9000000u, DOT_DEPTH, DOT_WIDTH);
  var seed = spot.seed;
  let uv = getUV(spot.x, spot.s);
  let map = sampleLand(uv);
  let size = smoothstep(SWAP.x, SWAP.y, spot.ahead) * (1.0 - smoothstep(165.0, DOT_DEPTH, spot.ahead));
  if (random(&seed) > map.w || size < 0.02) {
    return DotVertex(vec4f(0.0, 0.0, 2.0, 1.0), vec3f(0.0));
  }
  let height = 1.25 + random(&seed) * 0.6;
  // A fan of four triangles, that faces the camera
  let corner = array(0u, 1u, 2u, 0u, 2u, 3u, 0u, 3u, 4u, 0u, 4u, 5u)[index];
  let angle = f32(corner) * TAU / 6.0 + random(&seed) * TAU;
  // From afar, a dot stands for its neighbours
  let radius = (0.15 + 0.08 * random(&seed) + spot.ahead * 0.0009) * size;
  let sway = (0.12 + 0.12 * getWind(spot.x, spot.s)) * height;
  let centre = place(spot.x + sway, map.x + height, spot.s);
  let position = centre + (normalize(scene.right.xyz) * cos(angle) + normalize(scene.up.xyz) * sin(angle) * 0.8) * radius;
  let color = getPetalColor(spot.x, spot.s, random(&seed)) * mix(0.55, 1.0, sampleLight(uv)) *
    (0.88 + 0.12 * random(&seed));
  let projected = project(position);
  return DotVertex(projected, applyHaze(color, projected.w));
}

@fragment
fn dotFragment(vertex: DotVertex) -> @location(0) vec4f {
  return vec4f(vertex.color, 1.0);
}

// River

struct WaterVertex {
  @builtin(position) position: vec4f,
  @location(0) spot: vec2f,
}

@vertex
fn waterVertex(@builtin(vertex_index) index: u32) -> WaterVertex {
  let corner = array(vec2f(0, 0), vec2f(0, 1), vec2f(1, 0), vec2f(1, 0), vec2f(0, 1), vec2f(1, 1))[index];
  let spot = vec2f((corner.x - 0.5) * 50.0, scene.start + corner.y * SIZE);
  return WaterVertex(project(place(spot.x, 0.0, spot.y)), spot);
}

fn getRipple(p: vec2f) -> f32 {
  let t = scene.time;
  return noise(p * vec2f(0.9, 0.5) + vec2f(0.0, t * 0.35)) + 0.5 * noise(p * vec2f(2.1, 1.3) + vec2f(t * 0.2, t * 0.6));
}

@fragment
fn waterFragment(vertex: WaterVertex) -> @location(0) vec4f {
  let depth = 1.0 / vertex.position.w;
  let p = vertex.spot;
  let position = place(p.x, 0.0, p.y);
  let calm = 0.013 * exp(-depth / 45.0);
  let ripple = getRipple(p);
  let normal = normalize(vec3f(
    (ripple - getRipple(p + vec2f(0.1, 0.0))) * calm * 10.0,
    1.0,
    (getRipple(p + vec2f(0.0, 0.1)) - ripple) * calm * 10.0,
  ));
  let view = normalize(position - scene.eye);
  var ray = reflect(view, normal);
  ray.y = max(ray.y, 0.01);

  // Follow the reflection until it meets a hill
  var reflection = getSky(ray);
  for (var i = 1; i <= 36; i++) {
    let far = f32(i) * 0.35 + f32(i * i) * 0.06;
    let uv = getUV(p.x + ray.x * far, p.y - ray.z * far);
    if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) {
      break;
    }
    let map = sampleLand(uv);
    if (ray.y * far < map.x + map.y * GRASS_HEIGHT * 0.8) {
      let ground = mix(getSandColor(sampleLight(uv)), getGrassColor(map.z, sampleLight(uv)) * 0.9, map.y);
      reflection = applyHaze(ground, depth + far);
      break;
    }
  }

  let uv = getUV(p.x, p.y);
  let bottom = mix(vec3f(0.13, 0.25, 0.27), vec3f(0.52, 0.50, 0.38), smoothstep(-0.75, -0.05, sampleLand(uv).x));
  let fresnel = 0.35 + 0.65 * pow(1.0 - max(dot(-view, normal), 0.0), 3.0);
  let glitter = pow(max(dot(ray, SUN), 0.0), 300.0) * sampleLight(uv);
  return vec4f(applyHaze(mix(bottom, reflection, fresnel) + glitter * 0.6, depth), 1.0);
}
