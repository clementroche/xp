// A valley without end. Places are given by x, across the valley, and s, how far along it they are.
// Everything follows from them, so the valley never repeats, and scrolling back finds the same one.
// Colours are the ones on screen.

const STONES = 8; // keep in sync with field.js

struct Scene {
  viewProjection: mat4x4f,
  right: vec4f, // of the camera, as long as half of the screen
  up: vec4f,
  forward: vec4f,
  eye: vec3f,
  time: f32,
  travelled: f32, // where the camera is along the valley
  start: f32, // where the maps begin, just behind it
  gust: f32, // the one that the pointer blows now
  strength: f32, // of that gust
  pointer: vec4f, // where it is on screen, and where it was
  stones: array<vec4f, STONES>, // thrown in the river: x, s, and when
  // What decides which plants are drawn. The same as viewProjection, unless the debugger looks from
  // somewhere else.
  culling: mat4x4f,
  haze: f32, // 0 or 1
  isDebug: f32,
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var bilinear: sampler;
@group(1) @binding(0) var land: texture_2d<f32>; // height, grass, tint, flowers
@group(1) @binding(1) var light: texture_2d<f32>; // normal along x and s, sunlight
@group(1) @binding(2) var wind: texture_2d<f32>; // push along x and s, from the pointer

// Keep in sync with field.js
const SIZE = 400.0; // of the maps
const GROUND_SIZE = 200.0; // of the detailed ground, in the middle of the maps
const GROUND_CELLS = 200u;
const DEPTH = 290.0; // how far grass and flowers go, up to where the haze hides everything
const FAR_COLUMNS = 280u; // of the land further than the detailed ground
const FAR_ROWS = 230u;
const FAR_WIDTH = 1600.0;
const FAR_STEP = 2.5; // along the valley

const TAU = 6.283185307179586;
const SUN = vec3f(0.68, 0.53, -0.507); // from the right, ahead
const HORIZON = vec3f(0.945, 0.95, 0.945);
const HAZE = vec3f(0.80, 0.865, 0.895); // a little darker than the horizon, so the far hills show
const GRASS_HEIGHT = 0.9;

fn projectForCulling(position: vec3f) -> vec4f {
  return scene.culling * vec4f(position, 1.0);
}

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

// From white at the horizon to a deep blue
fn getSky(direction: vec3f) -> vec3f {
  let up = direction.y;
  var color = mix(HORIZON, vec3f(0.66, 0.84, 0.95), smoothstep(0.0, 0.15, up));
  color = mix(color, vec3f(0.24, 0.55, 0.89), smoothstep(0.07, 0.29, up));
  color = mix(color, vec3f(0.03, 0.30, 0.74), smoothstep(0.22, 0.75, up));
  let glow = pow(max(dot(direction, SUN), 0.0), 8.0);
  return mix(color, vec3f(1.0, 0.98, 0.90), glow * 0.3);
}

// The colour of a place in the space of the camera, through the air
fn applyHaze(color: vec3f, point: vec3f) -> vec3f {
  if (scene.haze == 0.0) {
    return saturate(color);
  }
  let ray = point - scene.eye;
  let distance = length(ray);
  let far = distance / 95.0;
  let veil = 0.25 * (1.0 - exp(-far * far));
  let haze = mix(saturate(color), HAZE, max(veil, smoothstep(60.0, DEPTH - 10.0, distance)));
  if (distance < 230.0) {
    return haze;
  }
  // The last hills turn into the sky, so nobody sees where the land begins
  return mix(haze, getSky(ray / distance), smoothstep(230.0, 530.0, distance));
}

// Grass and flowers stop deep in the haze, each at its own distance
fn isInside(x: f32, far: f32, chance: f32) -> bool {
  return far < mix(DEPTH - 40.0, DEPTH - 3.0, chance) && abs(x) < SIZE / 2.0 - 1.0 - 25.0 * chance;
}

// Clouds of a fine day. They all have their flat base at the same height, so they make rows on the sky,
// closer and smaller towards the horizon.
const CLOUD_ROWS = array(0.05, 0.078, 0.118, 0.172, 0.25, 0.37, 0.54);

fn addClouds(behind: vec3f, direction: vec3f, opacity: f32) -> vec3f {
  var color = behind;
  let turn = atan2(direction.x, -direction.z);
  for (var row = 0; row < 7; row++) {
    let base = CLOUD_ROWS[row];
    let size = base * 0.18 + 0.003;
    var p = vec2f(turn - scene.time * base * 0.006 + f32(row) * 7.3, direction.y - base) / size;
    if (p.y < -0.6 || p.y > 3.8) {
      continue;
    }
    // Their outline is made of small puffs
    p += vec2f(noise(p * 0.9), noise(p * 0.9 + 31.0)) * 0.17 + vec2f(noise(p * 2.3), noise(p * 2.3 + 17.0)) * 0.08 +
      noise(p * 5.7) * 0.03;

    let width = 10.0;
    let cell = floor(p.x / width);
    // All the balls blend into each other, so no line shows where they meet
    var gap = 1.0;
    var total = 0.0;
    var normal = vec2f(0.0);
    var height = 0.0;
    for (var i = -1; i <= 1; i++) {
      let id = cell + f32(i);
      var seed = bitcast<u32>(i32(id)) * 73856093u + u32(row) * 19349663u;
      _ = random(&seed);
      if (random(&seed) > 0.72) {
        continue;
      }
      let chance = random(&seed);
      let scale = 0.45 + 0.95 * chance * chance;
      let middle = (id + 0.25 + 0.5 * random(&seed)) * width;
      let half = 1.5 + 2.6 * random(&seed);
      let q = (p - vec2f(middle, 0.0)) / scale;
      if (abs(q.x) > half + 2.0) {
        continue;
      }
      // Balls side by side, bigger in the middle
      for (var ball = 0; ball < 9; ball++) {
        let along = f32(ball) / 4.0 - 1.0;
        let radius = (1.25 - 0.75 * along * along) * (0.55 + 0.6 * random(&seed));
        let centre = vec2f(along * half + random(&seed) * 0.5 - 0.25, radius * (0.25 + 0.65 * random(&seed)));
        let away = (q - centre) / radius;
        let inside = max(1.0 - length(away), 0.0);
        let weight = inside * inside;
        gap *= 1.0 - smoothstep(0.0, 0.75, inside);
        total += weight;
        normal += away * weight;
        height += q.y * weight;
      }
    }
    if (total < 0.00001) {
      continue;
    }
    normal /= total;
    height /= total;
    let cover = smoothstep(0.02, 0.85, 1.0 - gap) * smoothstep(-0.3, 0.45, height);
    // The sun is on the right. The base is in the shade.
    let light = 0.28 * dot(normal, vec2f(0.55, 0.83)) + 0.42 * smoothstep(-0.1, 1.5, height) + 0.42;
    let shaded = mix(vec3f(0.66, 0.735, 0.83), vec3f(1.0, 0.995, 0.985), smoothstep(0.35, 0.85, light));
    // The far ones melt into the horizon
    let air = 0.6 * (1.0 - smoothstep(0.03, 0.2, base));
    color = mix(color, mix(shaded, HORIZON, air), cover * opacity * (1.0 - 0.45 * air));
  }
  return color;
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

fn getRoughShore(p: vec2f) -> f32 {
  return getShore(p.x, p.y) + noise(p * 0.22) * 0.5 + noise(p * 0.6) * 0.2;
}

fn getHeight(p: vec2f, shore: f32) -> f32 {
  let bank = smoothstep(-1.2, 1.4, shore) * 1.3 - 0.8;
  // Only wide shapes, so the hills are round
  let hills = smoothstep(2.0, 62.0, shore) * (6.0 + 12.0 * (noise(p * vec2f(0.013, 0.011)) * 0.5 + 0.5));
  let mounds = smoothstep(0.5, 26.0, shore) * 3.2 * (noise(p * 0.027 + 40.0) * 0.5 + 0.5);
  return bank + hills + mounds;
}

// Height, grass, tint, flowers
fn getLand(p: vec2f) -> vec4f {
  let shore = getRoughShore(p);
  let bare = smoothstep(0.62, 0.9, noise(p * vec2f(0.085, 0.07) + 90.0) + noise(p * 0.4) * 0.2 + noise(p * 1.1) * 0.12);
  let grass = smoothstep(0.1, 1.0, shore) * (1.0 - bare);
  let tint = saturate(noise(p * 0.035 + 9.0) * 0.4 + noise(p * 0.16) * 0.16 + 0.5);
  let flowers = smoothstep(-0.4, 0.5, noise(p * vec2f(0.05, 0.036) - 30.0) + noise(p * 0.2) * 0.2);
  return vec4f(getHeight(p, shore), grass, tint, flowers * smoothstep(0.6, 2.0, shore) * grass);
}

@fragment
fn landFragment(screen: Screen) -> @location(0) vec4f {
  return getLand(vec2f((screen.uv.x - 0.5) * SIZE, scene.start + screen.uv.y * SIZE));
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
    open = min(open, 0.5 + (ray.y - under + 0.4) * 3.0 / far);
  }
  let facing = smoothstep(0.0, 0.62, dot(normal, sun));
  return vec4f(normal.xz, smoothstep(0.0, 1.0, open) * facing, 1.0);
}

// Wind, that the pointer leaves behind it

struct Gust {
  origin: vec2f, // x and s
  end: vec2f,
  strength: f32,
  radius: f32,
  time: f32,
}

// Keep in sync with field.js
const GUSTS = 64u;

// How much the pointer pushes, from 0 to 1
const PUSH_PLANTS = 0.3;

@group(2) @binding(0) var<storage, read_write> gusts: array<Gust, GUSTS>;

// Where the pointer touches the land: x, s, and how far it is, negative when it is in the sky
fn findLand(pointer: vec2f) -> vec3f {
  let ray = normalize(scene.forward.xyz + scene.right.xyz * pointer.x + scene.up.xyz * pointer.y);
  var before = 0.0;
  var far = 2.0;
  for (var i = 0; i < 90; i++) {
    let point = scene.eye + ray * far;
    let spot = vec2f(point.x, scene.travelled - point.z);
    if (point.y < max(sampleLand(getUV(spot.x, spot.y)).x + 0.6, 0.0)) {
      return vec3f(spot, (before + far) / 2.0);
    }
    before = far;
    far += 0.3 + far * 0.03;
  }
  return vec3f(0.0, 0.0, -1.0);
}

@compute @workgroup_size(1)
fn blow() {
  let origin = findLand(scene.pointer.zw);
  let end = findLand(scene.pointer.xy);
  let step = end.xy - origin.xy;
  let isTouching = origin.z > 0.0 && end.z > 0.0 && dot(step, step) > 0.000001;
  // From one hill to another, only the last one feels it
  let start = select(origin.xy, end.xy - normalize(step), length(step) > end.z * 0.6);
  // As wide on screen from afar as up close
  let radius = 1.6 + end.z * 0.055;
  gusts[u32(scene.gust)] = Gust(start, end.xy, select(0.0, scene.strength, isTouching), radius, scene.time);
}

@fragment
fn windFragment(screen: Screen) -> @location(0) vec4f {
  let spot = vec2f((screen.uv.x - 0.5) * SIZE, scene.start + screen.uv.y * SIZE);
  var push = vec2f(0.0);
  for (var i = 0u; i < GUSTS; i++) {
    let gust = gusts[i];
    let age = scene.time - gust.time;
    if (gust.strength == 0.0 || age > 2.5) {
      continue;
    }
    // It goes on after the pointer, wider and weaker
    let along = gust.end - gust.origin;
    let direction = normalize(along);
    let p = spot - gust.origin - direction * gust.radius * 1.6 * (1.0 - exp(-age * 1.6));
    let near = p - along * saturate(dot(p, along) / dot(along, along));
    let radius = gust.radius * (1.0 + age * 0.5);
    let fade = smoothstep(0.0, 0.12, age) * exp(-age * 2.2);
    push += direction * gust.strength * fade * exp(-dot(near, near) / (radius * radius));
  }
  let force = length(push);
  return vec4f(push / max(force, 0.0001) * (1.0 - exp(-force * 0.7)), 0.0, 1.0);
}

fn samplePush(uv: vec2f) -> vec2f {
  return textureSampleLevel(wind, bilinear, uv, 0.0).xy;
}

// Things shiver while they are pushed
fn getShiver(x: f32, s: f32) -> f32 {
  return 1.0 + 0.22 * sin(scene.time * 11.0 + x * 1.7 + s * 1.3);
}

// Sky

@fragment
fn skyFragment(screen: Screen) -> @location(0) vec4f {
  let p = screen.uv * 2.0 - 1.0;
  let direction = scene.forward.xyz + scene.right.xyz * p.x - scene.up.xyz * p.y;
  let ray = normalize(direction);
  return vec4f(addClouds(getSky(ray), ray, 1.0), 1.0);
}

// Shadows of the flowers, on a map that follows the camera. Seen from the sun, so a place above the
// ground is where its shadow would fall.

const SHADOW_SIZE = 70.0;
const SHADOW_TEXEL = SHADOW_SIZE / 1024.0; // keep in sync with field.js

@group(2) @binding(0) var shadows: texture_2d<f32>;

fn getShadowUV(point: vec2f, above: f32) -> vec2f {
  // By whole texels, or the shadows would shiver as the map moves
  let start = floor(vec2f(scene.eye.x - SHADOW_SIZE / 2.0, scene.travelled - 4.0) / SHADOW_TEXEL) * SHADOW_TEXEL;
  let fallen = point - vec2f(SUN.x, -SUN.z) / SUN.y * above;
  return (fallen - start) / SHADOW_SIZE;
}

// From 0 to 1, for a place in the space of the camera, `above` the ground
fn getShadow(point: vec3f, above: f32, far: f32) -> f32 {
  let uv = getShadowUV(vec2f(point.x, scene.travelled - point.z), above);
  let edge = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
  let shadow = textureSampleLevel(shadows, bilinear, uv, 0.0).x;
  return shadow * (1.0 - smoothstep(0.45, 0.5, edge)) * (1.0 - smoothstep(35.0, 62.0, far));
}

struct ShadowVertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) petals: f32,
}

@vertex
fn shadowVertex(@builtin(vertex_index) index: u32, @location(0) id: u32) -> ShadowVertex {
  let flower = getFlower(id);
  let corner = array(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1))[index];
  let head = placeFlower(flower, vec3f(0.0, 1.5, 0.0));
  let radius = array(0.27, 0.36, 0.27)[flower.kind] * flower.scale * mix(0.4, 1.0, flower.bloom);
  let uv = getShadowUV(vec2f(head.x, scene.travelled - head.z), head.y - flower.height) + corner * radius / SHADOW_SIZE;
  let turned = vec2f(
    corner.x * cos(flower.angle) - corner.y * sin(flower.angle),
    corner.x * sin(flower.angle) + corner.y * cos(flower.angle),
  );
  return ShadowVertex(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), turned, array(12.0, 8.0, 5.0)[flower.kind]);
}

@fragment
fn shadowFragment(vertex: ShadowVertex) -> @location(0) vec4f {
  let lobes = 0.82 + 0.18 * cos(atan2(vertex.uv.y, vertex.uv.x) * vertex.petals);
  return vec4f(0.8 * (1.0 - smoothstep(0.45, 1.0, length(vertex.uv) / lobes)));
}

// Ground

struct GroundVertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) spot: vec2f,
  @location(2) point: vec3f,
}

@vertex
fn groundVertex(@builtin(vertex_index) index: u32) -> GroundVertex {
  let cell = index / 6u;
  let corner = array(vec2u(0, 0), vec2u(0, 1), vec2u(1, 0), vec2u(0, 1), vec2u(1, 1), vec2u(1, 0))[index % 6u];
  let at = vec2f(vec2u(cell % GROUND_CELLS, cell / GROUND_CELLS) + corner) / f32(GROUND_CELLS);
  let spot = vec2f((at.x - 0.5) * GROUND_SIZE, scene.start + at.y * GROUND_SIZE);
  let uv = getUV(spot.x, spot.y);
  let point = place(spot.x, sampleLand(uv).x, spot.y);
  return GroundVertex(project(point), uv, spot, point);
}

@fragment
fn groundFragment(vertex: GroundVertex) -> @location(0) vec4f {
  let map = sampleLand(vertex.uv);
  let far = distance(vertex.point, scene.eye);
  let sun = sampleLight(vertex.uv) * (1.0 - 1.1 * getShadow(vertex.point, 0.0, far));
  return vec4f(getGroundColor(vertex.spot, vertex.point, map, sun, far), 1.0);
}

fn getGroundColor(spot: vec2f, point: vec3f, map: vec4f, sun: f32, far: f32) -> vec3f {
  let grain = (noise(spot * 1.7) * 0.5 + noise(spot * 6.0) * 0.5 * exp(-far / 40.0)) * (1.0 - smoothstep(100.0, 200.0, far));
  // Between the blades up close, over them from afar
  let grass = getGrassColor(map.z, sun) * (mix(0.62, 0.92, smoothstep(10.0, 90.0, far)) + grain * 0.07);
  // Where flowers are too far to be drawn, only their colour is left
  let sand = getSandColor(sun) * (0.95 + grain * 0.09);
  var color = mix(sand, grass, smoothstep(0.15, 0.6, map.y));
  if (scene.isDebug == 1.0) {
    // Darker where the camera of the valley does not see
    let seen = projectForCulling(point);
    color *= select(1.0, 0.35, any(abs(seen.xy) > vec2f(seen.w)));
  }
  return applyHaze(color, point);
}

// The land further than the detailed ground, up to where it turns into the sky. Its points are closer in the middle.

struct FarVertex {
  @builtin(position) position: vec4f,
  @location(0) spot: vec2f,
  @location(1) point: vec3f,
}

@vertex
fn farVertex(@builtin(vertex_index) index: u32) -> FarVertex {
  let cell = index / 6u;
  let corner = array(vec2u(0, 0), vec2u(0, 1), vec2u(1, 0), vec2u(0, 1), vec2u(1, 1), vec2u(1, 0))[index % 6u];
  let at = vec2f(vec2u(cell % FAR_COLUMNS, cell / FAR_COLUMNS) + corner);
  let u = at.x / f32(FAR_COLUMNS) * 2.0 - 1.0;
  // By whole steps, or the hills would change shape as the camera moves
  let spot = vec2f((0.2 * u + 0.8 * u * u * u) * FAR_WIDTH / 2.0, (floor(scene.start / FAR_STEP) + at.y) * FAR_STEP);
  // Below the detailed ground where it is, with a small overlap
  let inside = min(GROUND_SIZE / 2.0 - abs(spot.x), scene.start + GROUND_SIZE - spot.y);
  if (inside > 12.0) {
    let hidden = place(spot.x, -5.0, spot.y);
    return FarVertex(project(hidden), spot, hidden);
  }
  let height = getHeight(spot, getRoughShore(spot)) - smoothstep(0.0, 4.0, inside);
  let point = place(spot.x, height, spot.y);
  return FarVertex(project(point), spot, point);
}

@fragment
fn farFragment(vertex: FarVertex) -> @location(0) vec4f {
  let p = vertex.spot;
  let map = getLand(p);
  let normal = normalize(vec3f(
    map.x - getHeight(p + vec2f(1.0, 0.0), getRoughShore(p + vec2f(1.0, 0.0))),
    1.0,
    map.x - getHeight(p + vec2f(0.0, 1.0), getRoughShore(p + vec2f(0.0, 1.0))),
  ));
  let sun = vec3f(SUN.xy, -SUN.z);
  var open = 1.0;
  for (var i = 1; i <= 6; i++) {
    let far = f32(i * i) * 1.4;
    let ray = vec3f(p.x, map.x, p.y) + sun * far;
    let under = getHeight(ray.xz, getShore(ray.x, ray.z));
    open = min(open, 0.5 + (ray.y - under + 0.4) * 3.0 / far);
  }
  let lit = smoothstep(0.0, 1.0, open) * smoothstep(0.0, 0.62, dot(normal, sun));
  return vec4f(getGroundColor(p, vertex.point, map, lit, distance(vertex.point, scene.eye)), 1.0);
}

// Grass. Thin blades around the camera, then fewer and wider ones up to the haze.

const BREEZE = 0.15; // how much everything sways on its own, from 0 to 1

fn getWind(x: f32, s: f32) -> f32 {
  let gust = sin(x * 0.13 + s * 0.09 + scene.time * 1.1) + 0.6 * sin(x * 0.31 - s * 0.17 + scene.time * 1.9);
  return gust * 0.5 * BREEZE;
}

// Keep in sync with field.js
const NEAR_BLADES = 1800000u;
const BLADES = 3000000u; // with the far ones

const CLUMP = 1.15; // how far apart the tufts are
const BLADE_WIDTH = 0.085;
const NEAR_BLADES_SIZE = vec2f(200.0, 180.0); // where the thin ones are

// What a draw needs. The shaders count the instances.
struct Draw {
  indices: u32,
  instances: atomic<u32>,
  firsts: array<u32, 3>,
}

struct Blade {
  root: vec3f, // x, height, s
  length: f32, // negative for a wide one
  lean: vec2f, // of the tip, along x and s, as a part of the length
  across: u32, // direction of its width
  look: u32, // tint, sunlight, force of the pointer, thickness of the grass around
}

@group(2) @binding(0) var<storage, read_write> grassDraw: Draw;
@group(2) @binding(1) var<storage, read_write> blades: array<Blade>;

struct Clump {
  centre: vec2f,
  chance: vec3f,
}

// The nearest tuft. There is one somewhere in each cell of a grid.
fn getClump(p: vec2f) -> Clump {
  let cell = floor(p / CLUMP);
  var clump: Clump;
  var nearest = 1000.0;
  for (var i = 0; i < 9; i++) {
    let at = cell + vec2f(f32(i % 3) - 1.0, f32(i / 3) - 1.0);
    var seed = (bitcast<u32>(i32(at.x)) * 73856093u) ^ (bitcast<u32>(i32(at.y)) * 2654435761u);
    _ = random(&seed);
    let centre = (at + vec2f(random(&seed), random(&seed))) * CLUMP;
    let away = distance(p, centre);
    if (away < nearest) {
      nearest = away;
      clump = Clump(centre, vec3f(random(&seed), random(&seed), random(&seed)));
    }
  }
  return clump;
}

// Lists the blades on screen, with everything that their vertices share
@compute @workgroup_size(64)
fn listBlades(@builtin(global_invocation_id) invocation: vec3u) {
  let id = invocation.x;
  if (id >= BLADES) {
    return;
  }
  var seed = id * 1664525u + 1013904223u;
  _ = random(&seed);
  // A blade that the camera has passed comes back at the other end, somewhere else
  let isNear = id < NEAR_BLADES;
  let area = select(vec2f(SIZE, DEPTH), NEAR_BLADES_SIZE, isNear);
  let phase = random(&seed);
  let turn = ceil((scene.travelled - 2.0) / area.y - phase);
  seed ^= bitcast<u32>(i32(turn)) * 2654435761u;
  _ = random(&seed);
  var spot = vec2f((random(&seed) - 0.5) * area.x, (turn + phase) * area.y);
  let head = projectForCulling(place(spot.x, sampleLand(getUV(spot.x, spot.y)).x + 0.5, spot.y));
  if (head.w < -1.0 || any(abs(head.xy) > vec2f(head.w * 1.02 + 3.0))) {
    return;
  }

  // The blades of a tuft gather, share a size and a tint, and open around its centre
  let clump = getClump(spot);
  let out = spot - clump.centre;
  spot -= out * 0.22;
  let uv = getUV(spot.x, spot.y);
  let map = sampleLand(uv);
  let size = smoothstep(0.1, 0.7, map.y);
  // Thin blades give way to the wide ones little by little, each at its own distance
  let far = distance(place(spot.x, map.x, spot.y), scene.eye);
  let chance = random(&seed);
  let isThin = max(far / 174.0, abs(spot.x) / 98.0) < mix(0.5, 1.0, chance);
  if (size < 0.02 || isThin != isNear || !isInside(spot.x, far, chance)) {
    return;
  }
  let variation = random(&seed);
  let angle = random(&seed) * TAU;
  let twist = (random(&seed) - 0.5) * 2.6;

  // It leans with its tuft, down the slope, and with the wind
  let slope = textureSampleLevel(light, bilinear, uv, 0.0).xyz;
  let push = samplePush(uv) * getShiver(spot.x, spot.y) * PUSH_PLANTS;
  let swirl = (clump.chance.x - 0.5) * 2.4;
  var lean = vec2f(cos(swirl), sin(swirl)) * 0.26 + out * 0.42 + vec2f(cos(angle), sin(angle)) * 0.2 + slope.xy * 0.6 +
    vec2f(0.12 + 0.28 * getWind(spot.x, spot.y), 0.1 * BREEZE * sin(scene.time * 2.3 + angle)) + push * 1.6;
  lean *= 0.95 / max(length(lean), 0.95);

  let across = atan2(lean.y, lean.x) + TAU / 4.0 + twist;
  let tint = saturate(map.z + (clump.chance.y - 0.5) * 0.42 + (variation - 0.5) * 0.26);
  var blade: Blade;
  blade.root = vec3f(spot.x, map.x - 0.04, spot.y);
  blade.length = GRASS_HEIGHT * (0.7 + 0.6 * variation) * (0.72 + 0.62 * clump.chance.z) * (0.8 + 0.55 * map.z) * size *
    select(-1.0, 1.0, isNear);
  blade.lean = lean;
  blade.across = pack2x16snorm(vec2f(cos(across), sin(across)));
  blade.look = pack4x8unorm(vec4f(tint, slope.z, length(push), size));
  blades[atomicAdd(&grassDraw.instances, 1u)] = blade;
}

struct GrassVertex {
  @builtin(position) position: vec4f,
  @location(0) point: vec3f,
  @location(1) normal: vec3f,
  @location(2) level: f32, // from the root to the tip
  @location(3) @interpolate(flat) look: vec4f,
  @location(4) above: f32, // the ground
}

// Nine vertices along a curve: four pairs, then the tip
@vertex
fn grassVertex(
  @builtin(vertex_index) index: u32,
  @location(0) rootAndLength: vec4f,
  @location(1) lean: vec2f,
  @location(2) across: vec2f,
  @location(3) look: vec4f,
) -> GrassVertex {
  let level = array(0.0, 0.3, 0.58, 0.82, 1.0)[index / 2u];
  let edge = select(f32(index % 2u) * 2.0 - 1.0, 0.0, index == 8u);
  let length = abs(rootAndLength.w);

  // It grows up, then its tip falls to the side
  let middle = vec3f(lean.x * 0.18, 0.62, -lean.y * 0.18) * length;
  let tip = vec3f(lean.x, sqrt(1.0 - dot(lean, lean)) * 0.98, -lean.y) * length;
  let root = place(rootAndLength.x, rootAndLength.y, rootAndLength.z);
  let spine = root + 2.0 * (1.0 - level) * level * middle + level * level * tip;
  let along = normalize(mix(middle, tip - middle, level));

  let far = distance(spine, scene.eye);
  let view = (spine - scene.eye) / far;
  // Never seen exactly from the side, where it would vanish
  var side = vec3f(across.x, 0.0, -across.y);
  let wide = normalize(cross(along, view));
  side = normalize(side + wide * select(-0.6, 0.6, dot(side, wide) > 0.0));
  // A little wider from afar, to not become thinner than a pixel
  let width = BLADE_WIDTH * select(1.0, 2.2, rootAndLength.w < 0.0) * (1.0 + 0.5 * smoothstep(15.0, 80.0, far)) * (1.0 - 0.75 * level * level) / 2.0;
  let position = spine + side * edge * width;

  var normal = normalize(cross(side, along));
  normal *= select(-1.0, 1.0, dot(normal, view) < 0.0);
  // Round, as if the blade was folded
  normal = normalize(normal + side * edge * 0.65);
  return GrassVertex(project(position), position, normal, level, look, position.y - root.y);
}

@fragment
fn grassFragment(vertex: GrassVertex) -> @location(0) vec4f {
  let tint = vertex.look.x;
  let level = vertex.level;
  let far = distance(vertex.point, scene.eye);
  let shadow = getShadow(vertex.point, vertex.above, far);
  let sun = vertex.look.y * (1.0 - 1.15 * shadow);
  let view = (vertex.point - scene.eye) / far;
  // From afar blades are too small to be seen one by one, and shine like the ground
  let detail = 1.0 - 0.75 * smoothstep(20.0, 90.0, far);
  let normal = normalize(vertex.normal);

  let facing = dot(normal, SUN);
  let direct = mix(0.8, saturate(facing * 0.55 + 0.55), detail);
  var color = getGrassColor(tint, sun * (0.4 + 0.72 * direct));
  // Little light reaches the bottom of thick grass
  color *= mix(mix(0.8, 0.46, vertex.look.w), 1.08, smoothstep(0.0, 0.7, level));
  color *= (1.0 + 0.6 * level * vertex.look.z) * (1.0 - 0.2 * shadow * vertex.look.y);

  // The sun through the blade, when it is behind it
  let through = saturate(-facing * 0.8 + 0.35) * pow(saturate(dot(view, SUN) * 0.7 + 0.3), 2.0);
  color += vec3f(0.62, 0.55, 0.06) * through * sun * level * detail;
  // And its reflection along the blade
  let shine = pow(saturate(dot(normal, normalize(SUN - view))), 22.0);
  color += vec3f(0.95, 1.0, 0.82) * shine * 0.28 * sun * level * detail;
  // The sky, from above
  color += vec3f(0.02, 0.045, 0.06) * saturate(normal.y) * (1.0 - sun) * level;
  return vec4f(applyHaze(color, vertex.point), 1.0);
}

// Flowers. Each has its place and its size for good.

const POMPOM = 0u;
const DAISY = 1u;
const SPRIG = 2u;

// Keep in sync with field.js
const FLOWER_CELL = 4.0;
const FLOWER_COLUMNS = 100u;
const FLOWERS_PER_CELL = 64u;
const FLOWERS = 467200u;
const SIMPLE_FROM = 45.0;
const TINY_FROM = 105.0;

struct Flower {
  x: f32,
  s: f32,
  height: f32, // of the land
  exists: bool,
  kind: u32,
  scale: f32,
  angle: f32,
  tilt: vec2f,
  bend: vec2f, // of the stem
  bloom: f32, // 0 is a bud, 1 is open
  wilt: f32,
  push: vec2f,
  sun: f32,
  color: vec3f,
}

// The land is cut in cells, and each always holds the same flowers
fn getFlower(id: u32) -> Flower {
  let index = id / FLOWERS_PER_CELL;
  let cell = vec2i(
    i32(index % FLOWER_COLUMNS) - i32(FLOWER_COLUMNS / 2u),
    i32(index / FLOWER_COLUMNS) + i32(floor(scene.travelled / FLOWER_CELL)),
  );
  var seed = (bitcast<u32>(cell.x) * 73856093u) ^ (bitcast<u32>(cell.y) * 2654435761u) ^
    ((id % FLOWERS_PER_CELL) * 83492791u);
  _ = random(&seed);
  let x = (f32(cell.x) + random(&seed)) * FLOWER_CELL;
  let s = (f32(cell.y) + random(&seed)) * FLOWER_CELL;
  let uv = getUV(x, s);
  let map = sampleLand(uv);
  var flower: Flower;
  flower.x = x;
  flower.s = s;
  flower.height = map.x;
  flower.exists = random(&seed) < map.w && isInside(x, distance(place(x, map.x, s), scene.eye), fract(x * 37.0));
  flower.scale = 0.8 + random(&seed) * 0.5;
  flower.angle = random(&seed) * TAU;
  // Leaning towards the camera, more or less
  flower.tilt = vec2f((random(&seed) - 0.5) * 1.1, 0.15 + random(&seed) * 0.8);
  // All mixed, with more of one or the other in places
  let pick = random(&seed) + noise(vec2f(x * 0.05, s * 0.04) + 77.0) * 0.3;
  if (pick < 0.36) {
    flower.kind = POMPOM;
    flower.color = mix(vec3f(1.0, 0.58, 0.08), vec3f(1.0, 0.72, 0.20), random(&seed));
  } else if (pick < 0.8) {
    flower.kind = DAISY;
    flower.color = select(vec3f(0.94, 0.83, 1.0), vec3f(0.78, 0.93, 0.98), pick > 0.64);
  } else {
    flower.kind = SPRIG;
    flower.color = vec3f(0.99, 0.98, 0.95);
  }
  flower.bend = (vec2f(random(&seed), random(&seed)) - 0.5) * 0.3;
  flower.tilt += flower.bend * 2.5;
  // Most are open, some are not yet, a few are past it
  let life = random(&seed);
  flower.bloom = select(smoothstep(-0.03, 0.26, life), 1.0, flower.kind == SPRIG);
  flower.wilt = smoothstep(0.9, 0.97, life);
  flower.color = mix(flower.color, vec3f(0.84, 0.66, 0.44), flower.wilt * 0.65);
  flower.push = samplePush(uv) * getShiver(x, s) * PUSH_PLANTS;
  flower.sun = sampleLight(uv);
  return flower;
}

// Lists the flowers on screen, to not draw the others

// The near ones, then the ones that are small enough to be simpler, then the tiny ones
@group(2) @binding(0) var<storage, read_write> flowerDraws: array<Draw, 3>;
@group(2) @binding(1) var<storage, read_write> visible: array<u32>;

@compute @workgroup_size(64)
fn listFlowers(@builtin(global_invocation_id) invocation: vec3u) {
  let id = invocation.x;
  if (id >= FLOWERS) {
    return;
  }
  let flower = getFlower(id);
  let head = projectForCulling(place(flower.x, flower.height + 1.0, flower.s));
  if (flower.exists && head.w > -1.0 && all(abs(head.xy) < vec2f(head.w * 1.05 + 4.0))) {
    if (head.w < SIMPLE_FROM) {
      visible[atomicAdd(&flowerDraws[0].instances, 1u)] = id;
    } else if (head.w < TINY_FROM + 25.0 * fract(flower.x * 37.0)) {
      visible[FLOWERS + atomicAdd(&flowerDraws[1].instances, 1u)] = id;
    } else {
      visible[FLOWERS * 2u + atomicAdd(&flowerDraws[2].instances, 1u)] = id;
    }
  }
}

// Everything in a flower is a petal: a grid of 3 by 5 points, bent and folded. The first one is the
// stem, the next two are leaves.
struct Petal {
  origin: vec3f,
  out: vec3f, // where it grows
  up: vec3f,
  size: vec2f, // half of the width, length
  curl: f32, // how much it rises towards the tip
  fold: f32, // how much its sides rise
  tip: f32, // how wide it still is at the end
  color: vec3f,
  dark: f32, // light at its base
}

// `along` goes from 0 to 1, `side` from -1 to 1
fn getPetalPoint(petal: Petal, side: f32, along: f32) -> vec3f {
  let shape = (0.2 + 0.8 * smoothstep(0.0, 0.65, along)) * mix(sqrt(max(1.0 - pow(along, 4.0), 0.0)), 1.0, petal.tip);
  let x = side * shape * petal.size.x;
  let y = petal.curl * along * along * petal.size.y + petal.fold * abs(side) * shape * petal.size.x;
  let length = (along - 0.07 * side * side * along) * petal.size.y;
  return petal.origin + petal.out * length + petal.up * y + cross(petal.out, petal.up) * x;
}

// A petal around the centre of a flower, that opens by `rise`: 0 is flat, 1 is closed
fn getHeadPetal(centre: vec3f, facing: vec3f, turn: f32, rise: f32, radius: f32) -> Petal {
  let right = normalize(cross(facing, vec3f(0.31, 0.12, 0.94)));
  let around = right * cos(turn) + cross(right, facing) * sin(turn);
  var petal: Petal;
  petal.out = normalize(around * cos(rise * TAU / 4.0) + facing * sin(rise * TAU / 4.0));
  petal.up = normalize(facing - petal.out * dot(facing, petal.out) + around * -0.001);
  petal.origin = centre + around * radius;
  return petal;
}

fn getPetal(flower: Flower, index: u32) -> Petal {
  let tall = select(1.55, 1.3, flower.kind == SPRIG);
  let facing = normalize(vec3f(flower.tilt.x, 1.0, flower.tilt.y));
  let head = vec3f(0.0, tall, 0.0) + facing * 0.02;
  var seed = index * 7919u + bitcast<u32>(flower.angle);
  _ = random(&seed);
  let chance = random(&seed);
  let green = vec3f(0.20, 0.36, 0.13);
  var petal: Petal;
  petal.dark = 0.7;
  // Buds are closed, and still small and green
  let closed = 1.0 - flower.bloom;

  if (index == 0u) {
    petal.out = vec3f(0.0, 1.0, 0.0);
    petal.up = vec3f(0.0, 0.0, 1.0);
    petal.size = vec2f(0.016, tall - 0.03);
    petal.tip = 1.0;
    petal.color = green;
    return petal;
  }
  if (index < 3u) {
    let turn = flower.angle + f32(index) * 2.6;
    petal = getHeadPetal(vec3f(0.0, tall * (0.4 + 0.2 * f32(index)), 0.0), vec3f(0.0, 1.0, 0.0), turn, 0.4, 0.0);
    petal.size = vec2f(0.075, 0.42);
    petal.curl = -0.35;
    petal.fold = 0.5;
    petal.color = green * (0.9 + 0.4 * chance);
    petal.dark = 0.6;
    return petal;
  }

  let i = index - 3u;
  if (flower.kind == POMPOM) {
    // Three rings, from the widest to the one in the middle
    let ring = select(select(0u, 1u, i >= 12u), 2u, i >= 22u);
    let count = array(12.0, 10.0, 6.0)[ring];
    let turn = flower.angle + (f32(i) + f32(ring) * 0.5 + chance * 0.4) * TAU / count;
    let rise = mix(array(-0.04, 0.32, 0.66)[ring] + chance * 0.14, 0.9, closed) - flower.wilt * (0.25 + 0.3 * chance);
    petal = getHeadPetal(head, facing, turn, rise, array(0.03, 0.02, 0.0)[ring]);
    petal.size = vec2f(0.04, array(0.2, 0.21, 0.19)[ring] * (0.9 + 0.2 * chance)) * (1.0 - 0.3 * closed);
    petal.curl = array(-0.2, -0.3, -0.3)[ring] - flower.wilt * 0.4;
    petal.fold = 0.35;
    petal.tip = 0.45;
    petal.color = mix(flower.color * array(0.9, 1.0, 1.1)[ring], green * 1.6, closed * 0.5);
    petal.dark = array(0.42, 0.52, 0.66)[ring];
    return petal;
  }
  if (flower.kind == DAISY) {
    if (i < 8u) {
      let turn = flower.angle + (f32(i) + chance * 0.25) * TAU / 8.0;
      let rise = mix(0.14 + chance * 0.1, 0.88, closed) - flower.wilt * (0.3 + 0.4 * chance);
      petal = getHeadPetal(head, facing, turn, rise, 0.008);
      petal.size = vec2f(0.066, 0.34 * (0.92 + 0.16 * chance)) * (1.0 - 0.3 * closed);
      petal.curl = -0.12 - flower.wilt * 0.45;
      petal.fold = 0.3;
      petal.color = mix(flower.color, green * 2.0, closed * 0.4);
      petal.dark = 0.6;
      return petal;
    }
    // Then its heart
    petal = getHeadPetal(head, facing, f32(i) * 2.4, 0.2 + 0.7 * chance, 0.0);
    petal.size = vec2f(0.018, 0.065);
    petal.tip = 0.8;
    petal.color = vec3f(0.98, 0.90, 0.55);
    return petal;
  }

  // Five small flowers, each at the end of its own stem
  let bud = min(i, 27u) % 5u;
  let turn = flower.angle + f32(bud) * TAU / 5.0;
  let reach = 0.13 + 0.09 * f32(bud % 3u);
  let end = vec3f(cos(turn) * reach, tall + 0.16 - 0.05 * f32(bud % 2u), sin(turn) * reach);
  let start = vec3f(0.0, tall - 0.25, 0.0);
  if (i < 5u) {
    petal.origin = start;
    petal.out = normalize(end - start);
    petal.up = normalize(cross(petal.out, vec3f(1.0, 0.0, 0.2)));
    petal.size = vec2f(0.009, distance(start, end));
    petal.tip = 1.0;
    petal.color = vec3f(0.42, 0.55, 0.30);
    return petal;
  }
  petal = getHeadPetal(end, facing, f32(i / 5u) * TAU / 4.0 + turn, 0.15, 0.004);
  petal.size = vec2f(0.036, 0.085);
  petal.fold = 0.3;
  petal.color = flower.color;
  petal.dark = 0.8;
  return petal;
}

fn placeFlower(flower: Flower, point: vec3f) -> vec3f {
  var p = point * flower.scale;
  let sway = vec2f(0.1 + 0.09 * getWind(flower.x, flower.s), 0.04 * BREEZE * sin(scene.time * 1.7 + flower.angle)) * p.y * p.y +
    (flower.push * 0.6 + flower.bend) * p.y * p.y;
  p.y *= 1.0 - 0.22 * length(flower.push);
  return place(flower.x + p.x + sway.x, flower.height + p.y, flower.s - p.z + sway.y);
}

struct FlowerVertex {
  @builtin(position) position: vec4f,
  @location(0) point: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f, // across the petal from -1 to 1, along it from 0 to 1
  @location(3) above: f32, // the ground
  @location(4) @interpolate(flat) color: vec3f,
  @location(5) @interpolate(flat) look: vec3f, // sunlight, light at the base, 1 for a petal and 0 for a leaf
}

@vertex
fn flowerVertex(@builtin(vertex_index) index: u32, @location(0) id: u32) -> FlowerVertex {
  let flower = getFlower(id);
  let part = index / 15u;
  let petal = getPetal(flower, part);
  let side = f32(index % 3u) - 1.0;
  let along = array(0.0, 0.3, 0.6, 0.86, 1.0)[index % 15u / 3u];
  let point = getPetalPoint(petal, side, along);
  let position = placeFlower(flower, point);

  // The slope of each half of the petal, from two points next to this one
  let inside = select(-sign(side), 0.5, side == 0.0) * 0.1;
  let back = select(-0.05, 0.05, along < 0.5);
  var normal = normalize(cross(
    getPetalPoint(petal, side + inside, along * 0.98 + 0.01) - getPetalPoint(petal, side, along * 0.98 + 0.01),
    getPetalPoint(petal, side, along + back) - point,
  ));
  // On the same side for the whole petal
  normal *= sign(dot(normal, petal.up));
  let look = vec3f(flower.sun, petal.dark, select(0.0, 1.0, part > 2u));
  return FlowerVertex(project(position), position, normal, vec2f(side, along), position.y - flower.height, petal.color, look);
}

@fragment
fn flowerFragment(vertex: FlowerVertex) -> @location(0) vec4f {
  let far = distance(vertex.point, scene.eye);
  let view = (vertex.point - scene.eye) / far;
  let along = vertex.uv.y;
  let isPetal = vertex.look.z;
  var normal = normalize(vertex.normal);
  normal *= select(-1.0, 1.0, dot(normal, view) < 0.0);
  // The heads are above the shadows
  let sun = vertex.look.x * (1.0 - 0.7 * getShadow(vertex.point, vertex.above, far) * (1.0 - isPetal));

  // Deeper near the heart, with thin veins up close
  var color = mix(vertex.color * vertex.color, vertex.color, max(smoothstep(0.0, 0.55, along), 1.0 - isPetal));
  let vein = pow(0.5 + 0.5 * cos(vertex.uv.x * 21.0), 3.0) * smoothstep(0.05, 0.3, along) * (1.0 - smoothstep(0.6, 1.0, along));
  color *= 1.0 - 0.08 * vein * isPetal * (1.0 - smoothstep(8.0, 16.0, far));

  let facing = dot(normal, SUN);
  let shade = mix(vec3f(0.60, 0.65, 0.77), vec3f(1.08, 1.05, 1.0), sun);
  let light = 0.7 + 0.36 * saturate(facing) * sun + 0.12 * normal.y;
  var lit = color * light * shade * mix(vertex.look.y, 1.04, smoothstep(0.0, 0.65, along));
  // Petals are thin: the sun behind them shines through, in their own colour
  let through = saturate(0.25 - facing) * pow(saturate(dot(view, SUN) * 0.7 + 0.3), 1.5);
  lit += color * color * through * sun * 0.75 * smoothstep(0.0, 0.5, along);
  // Velvet: tiny hairs catch the light on the edges
  let velvet = pow(1.0 - abs(dot(normal, view)), 4.0);
  lit += mix(color, vec3f(1.0), 0.4) * shade * velvet * 0.2 * isPetal;
  return vec4f(applyHaze(lit, vertex.point), 1.0);
}

// River

struct WaterVertex {
  @builtin(position) position: vec4f,
  @location(0) spot: vec2f,
}

@vertex
fn waterVertex(@builtin(vertex_index) index: u32) -> WaterVertex {
  let corner = array(vec2f(0, 0), vec2f(0, 1), vec2f(1, 0), vec2f(1, 0), vec2f(0, 1), vec2f(1, 1))[index];
  let spot = vec2f((corner.x - 0.5) * 50.0, scene.start + corner.y * f32(FAR_ROWS) * FAR_STEP);
  return WaterVertex(project(place(spot.x, 0.0, spot.y)), spot);
}

// What the pointer stirs, from fluid.wgsl
@group(2) @binding(0) var flow: texture_2d<f32>;

const FLOW_SIZE = vec2f(40.0, 64.0); // keep in sync with fluid.js

fn sampleFlow(p: vec2f) -> vec2f {
  let uv = vec2f(p.x / FLOW_SIZE.x + 0.5, (p.y - scene.start) / FLOW_SIZE.y);
  return textureSampleLevel(flow, bilinear, uv, 0.0).xy * (1.0 - smoothstep(0.8, 0.97, uv.y));
}

// The waves, carried by the flow, with a crest where it is strong
fn getRipple(p: vec2f) -> f32 {
  let t = scene.time;
  let pull = sampleFlow(p);
  let q = p - pull * 0.9;
  return noise(q * vec2f(0.9, 0.5) + vec2f(0.0, t * 0.35)) +
    0.5 * noise(q * vec2f(2.1, 1.3) + vec2f(t * 0.2, t * 0.6)) + length(pull) * 2.2;
}

// The slope of the rings that the stones make
fn getRings(p: vec2f) -> vec2f {
  var slope = vec2f(0.0);
  for (var i = 0; i < STONES; i++) {
    let stone = scene.stones[i];
    let age = scene.time - stone.z;
    // One that falls on land makes none
    if (age > 6.0 || sampleLand(getUV(stone.x, stone.y)).x > 0.0) {
      continue;
    }
    let away = p - stone.xy;
    let far = length(away);
    // A few waves behind the first one, that spread and weaken as they go
    let behind = 1.9 * age - far;
    let width = 0.5 + 0.35 * age;
    let rings = smoothstep(-0.25, 0.1, behind) * exp(-max(behind, 0.0) / width) * sin(behind * 8.5);
    slope += away / max(far, 0.05) * rings * 0.42 * exp(-age * 0.55) / (1.0 + far * 0.15);
  }
  return slope;
}

@fragment
fn waterFragment(vertex: WaterVertex) -> @location(0) vec4f {
  let p = vertex.spot;
  let position = place(p.x, 0.0, p.y);
  let away = distance(position, scene.eye);
  let pull = sampleFlow(p);
  let calm = (0.013 + 0.045 * length(pull)) * exp(-away / 45.0);
  let ripple = getRipple(p);
  // The flow bends the reflection too
  let slope = getRings(p) - pull * 0.09 * exp(-away / 45.0);
  let normal = normalize(vec3f(
    (ripple - getRipple(p + vec2f(0.1, 0.0))) * calm * 10.0 - slope.x,
    1.0,
    (getRipple(p + vec2f(0.0, 0.1)) - ripple) * calm * 10.0 + slope.y,
  ));
  let view = normalize(position - scene.eye);
  var ray = reflect(view, normal);
  ray.y = max(ray.y, 0.01);

  // Follow the reflection until it meets a hill
  var reflection = addClouds(getSky(ray), ray, 0.35);
  for (var i = 1; i <= 36; i++) {
    let far = f32(i) * 0.35 + f32(i * i) * 0.06;
    let uv = getUV(p.x + ray.x * far, p.y - ray.z * far);
    let q = vec2f(p.x + ray.x * far, p.y - ray.z * far);
    var map: vec4f;
    var sun = 0.6;
    if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0))) {
      map = sampleLand(uv);
      sun = sampleLight(uv);
    } else {
      map = vec4f(getHeight(q, getShore(q.x, q.y)), 1.0, 0.5, 0.0);
    }
    if (ray.y * far < map.x + map.y * GRASS_HEIGHT * 0.8) {
      let ground = mix(getSandColor(sun), getGrassColor(map.z, sun) * 0.9, map.y);
      reflection = applyHaze(ground, position + view * far);
      break;
    }
  }

  let uv = getUV(p.x, p.y);
  let bottom = mix(vec3f(0.13, 0.25, 0.27), vec3f(0.52, 0.50, 0.38), smoothstep(-0.75, -0.05, sampleLand(uv).x));
  let fresnel = 0.35 + 0.65 * pow(1.0 - max(dot(-view, normal), 0.0), 3.0);
  let glitter = pow(max(dot(ray, SUN), 0.0), 300.0) * sampleLight(uv);
  return vec4f(applyHaze(mix(bottom, reflection, fresnel) + glitter * 0.6, position), 1.0);
}

// Insects. Bees above the flowers, flies that dart around, and midges that shine in the sun.

const INSECT_DEPTH = 55.0; // how far they go. Further away they are too small to see
const INSECT_WIDTH = 64.0;
const BEE = 0u;
const FLY = 1u;
const MIDGE = 2u;

struct InsectVertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f, // from -1 to 1, flying towards x
  @location(1) @interpolate(flat) kind: u32,
  @location(2) @interpolate(flat) point: vec3f,
  @location(3) @interpolate(flat) opacity: f32,
  @location(4) @interpolate(flat) sun: f32,
}

// Where an insect is around its home at a time. Sines that never line up, so it never does the same twice.
fn fly(kind: u32, seed: vec3f, time: f32) -> vec3f {
  let t = time + seed * 100.0;
  if (kind == BEE) {
    // From flower to flower, slowly, and trembling a little
    return vec3f(1.5, 0.28, 1.5) * sin(t * vec3f(0.53, 0.9, 0.47)) +
      vec3f(0.5, 0.16, 0.5) * sin(t * vec3f(1.37, 2.1, 1.61)) + 0.025 * sin(t * vec3f(17.0, 23.0, 19.0));
  }
  if (kind == FLY) {
    // Still, then suddenly somewhere else
    let turns = t * vec3f(0.55, 0.7, 0.6);
    let dash = floor(turns) + smoothstep(vec3f(0.55), vec3f(1.0), fract(turns));
    return vec3f(1.6, 0.5, 1.6) * sin(dash * 2.4) + 0.05 * sin(t * vec3f(9.0, 11.0, 8.0));
  }
  return vec3f(0.35, 0.45, 0.35) * sin(t * vec3f(2.3, 1.7, 2.9)) + 0.12 * sin(t * vec3f(6.1, 7.3, 5.3));
}

@vertex
fn insectVertex(@builtin(vertex_index) index: u32) -> InsectVertex {
  let id = index / 6u;
  let corner = array(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1))[index % 6u];
  var seed = id * 1664525u + 22695477u;
  _ = random(&seed);
  // Like the grass, the ones that the camera has passed come back at the other end
  let phase = random(&seed);
  let turn = ceil(scene.travelled / INSECT_DEPTH - phase);
  seed ^= bitcast<u32>(i32(turn)) * 2654435761u;
  _ = random(&seed);
  let x = (random(&seed) - 0.5) * INSECT_WIDTH;
  let s = (turn + phase) * INSECT_DEPTH;
  let pick = random(&seed);
  let height = random(&seed);
  let chance = random(&seed);
  let path = vec3f(random(&seed), random(&seed), random(&seed));
  let kind = select(select(MIDGE, FLY, pick < 0.6), BEE, pick < 0.35);

  let uv = getUV(x, s);
  let map = sampleLand(uv);
  let low = array(1.6, 1.3, 1.2)[kind];
  let high = array(0.7, 1.2, 2.6)[kind];
  let offset = fly(kind, path, scene.time);
  let push = samplePush(uv) * 1.5;
  let home = place(x, max(map.x, 0.0) + low + height * high, s);
  let point = home + offset + vec3f(push.x, 0.0, -push.y);
  let far = distance(point, scene.eye);

  let right = normalize(scene.right.xyz);
  let up = normalize(scene.up.xyz);
  let next = fly(kind, path, scene.time + 0.15) - offset;
  let ahead = select(-1.0, 1.0, dot(next, right) > 0.0);
  let size = array(0.13, 0.06, 0.035)[kind] * (0.8 + 0.4 * chance);
  // Never thinner than a pixel or so, or they would blink
  let radius = max(size, far * 0.0018);
  let position = point + (right * corner.x * ahead + up * corner.y) * radius;

  var vertex: InsectVertex;
  vertex.position = project(position);
  vertex.uv = corner;
  vertex.kind = kind;
  vertex.point = point;
  // Bees stay where there are flowers
  let exists = kind != BEE || chance < map.w;
  let near = smoothstep(2.0, 5.0, far) * (1.0 - smoothstep(INSECT_DEPTH * 0.6, INSECT_DEPTH * 0.9, far));
  vertex.opacity = select(0.0, near * size / radius, exists);
  vertex.sun = sampleLight(uv);
  if (vertex.opacity == 0.0) {
    vertex.position = vec4f(0.0, 0.0, 2.0, 1.0);
  }
  return vertex;
}

// 1 inside an ellipse, softer towards its edge
fn getEllipse(p: vec2f, radius: vec2f) -> f32 {
  return 1.0 - smoothstep(0.7, 1.0, length(p / radius));
}

@fragment
fn insectFragment(vertex: InsectVertex) -> @location(0) vec4f {
  let p = vertex.uv;
  let shade = 0.65 + 0.35 * vertex.sun;
  if (vertex.kind == MIDGE) {
    let glow = 1.0 - smoothstep(0.0, 1.0, length(p));
    let opacity = glow * vertex.opacity * (0.35 + 0.5 * vertex.sun);
    return vec4f(vec3f(1.0, 0.98, 0.86), 1.0) * opacity;
  }
  // The wings beat too fast to be seen, only their blur is
  let wings = max(
    getEllipse(p - vec2f(-0.2, 0.42), vec2f(0.3, 0.5)),
    getEllipse(p - vec2f(0.18, 0.42), vec2f(0.26, 0.5)),
  ) * 0.4;
  let body = getEllipse(p + vec2f(0.0, 0.12), vec2f(0.72, 0.36));
  var color = vec3f(0.27, 0.27, 0.25);
  if (vertex.kind == BEE) {
    let stripe = smoothstep(-0.3, 0.3, sin(p.x * 15.0)) * step(p.x, 0.3);
    color = mix(vec3f(0.20, 0.13, 0.06), vec3f(0.96, 0.66, 0.14), stripe);
  }
  let opacity = max(body, wings) * select(0.75, 1.0, vertex.kind == BEE);
  let mixed = applyHaze(mix(vec3f(1.0), color, body) * shade, vertex.point);
  return vec4f(mixed, 1.0) * opacity * vertex.opacity;
}
