// The scene is as wide as FIELD, and wraps around on itself along z as it scrolls. Its colours are
// the ones on screen, except the ground's: it is the only one with tone mapping, as in 2024.

struct Scene {
  viewProjection: mat4x4f,
  view: mat4x4f,
  centre: vec2f, // the part of the screen to draw, a single pixel when picking
  zoom: vec2f,
  time: f32,
  offset: f32, // how far the field has scrolled, 1 is all of it
  hovered: u32, // a poppy, counted from 1
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var bilinear: sampler;
@group(0) @binding(2) var trilinear: sampler;
@group(0) @binding(3) var land: texture_2d<f32>; // height in red, shade of the grass in green
@group(0) @binding(4) var petals: texture_2d_array<f32>;
@group(0) @binding(5) var butterfly: texture_2d<f32>;

const FIELD = 64.0; // keep in sync with main.js
const HILLS = 10.0; // from the lowest point to the highest
const FOG_NEAR = 16.0;
const FOG_FAR = 64.0;
const FOG = vec3f(235.0, 230.0, 224.0) / 255.0;
const TAU = 6.283185307179586;

const GROUND = vec3f(0.01765, 0.10946, 0.03190); // linear
const GROUND_CELLS = 64u;

const GRASS = vec3f(0.2, 0.6, 0.3);
const BLADE_WIDTH = 0.1;
const BLADE_HEIGHT = 0.8;
const BLADE_VARIATION = 0.6;
const BLADE_TIP = 0.1;
const EDGE = 0.25; // where the blades hide, instead of stretching from one end of the field to the other

fn project(position: vec3f) -> vec4f {
  let p = scene.viewProjection * vec4f(position, 1.0);
  return vec4f((p.xy - scene.centre * p.w) * scene.zoom, p.zw);
}

fn applyFog(color: vec3f, depth: f32) -> vec3f {
  return mix(saturate(color), FOG, smoothstep(FOG_NEAR, FOG_FAR, depth));
}

fn sampleLand(position: vec2f) -> vec2f {
  return textureSampleLevel(land, bilinear, position / FIELD + 0.5, 0.0).rg;
}

fn getHeight(level: f32) -> f32 {
  return (level - 0.5) * HILLS;
}

// From one end of the field to the other
fn wrap(z: f32) -> f32 {
  return z - floor(z / FIELD) * FIELD - FIELD / 2.0;
}

// Land

fn mod289(x: vec4f) -> vec4f {
  return x - floor(x / 289.0) * 289.0;
}

fn permute(x: vec4f) -> vec4f {
  return mod289((x * 34.0 + 1.0) * x);
}

// Simplex 3D noise by Ian McEwan and Stefan Gustavson (https://github.com/stegu/webgl-noise)
fn noise(v: vec3f) -> f32 {
  let corner = floor(v + dot(v, vec3f(1.0 / 3.0)));
  let x0 = v - corner + dot(corner, vec3f(1.0 / 6.0));
  let g = step(x0.yzx, x0);
  let l = 1.0 - g;
  let i1 = min(g, l.zxy);
  let i2 = max(g, l.zxy);
  let x1 = x0 - i1 + 1.0 / 6.0;
  let x2 = x0 - i2 + 1.0 / 3.0;
  let x3 = x0 - 0.5;

  let i = mod289(vec4f(corner, 0.0));
  let p = permute(
    permute(permute(i.z + vec4f(0.0, i1.z, i2.z, 1.0)) + i.y + vec4f(0.0, i1.y, i2.y, 1.0)) +
      i.x + vec4f(0.0, i1.x, i2.x, 1.0),
  );
  let j = p - 49.0 * floor(p / 49.0);
  let column = floor(j / 7.0);
  let x = column * (2.0 / 7.0) - 13.0 / 14.0;
  let y = floor(j - 7.0 * column) * (2.0 / 7.0) - 13.0 / 14.0;
  let h = 1.0 - abs(x) - abs(y);
  let b0 = vec4f(x.xy, y.xy);
  let b1 = vec4f(x.zw, y.zw);
  let sh = -step(h, vec4f(0.0));
  let a0 = b0.xzyw + (floor(b0) * 2.0 + 1.0).xzyw * sh.xxyy;
  let a1 = b1.xzyw + (floor(b1) * 2.0 + 1.0).xzyw * sh.zzww;
  let p0 = vec3f(a0.xy, h.x);
  let p1 = vec3f(a0.zw, h.y);
  let p2 = vec3f(a1.xy, h.z);
  let p3 = vec3f(a1.zw, h.w);
  let lengths = 1.79284291400159 -
    0.85373472095314 * vec4f(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3));
  let m = max(0.6 - vec4f(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), vec4f(0.0));
  let gradients = vec4f(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3));
  return 42.0 * dot(m * m * m * m, lengths * gradients);
}

struct LandVertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn landVertex(@builtin(vertex_index) index: u32) -> LandVertex {
  let uv = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return LandVertex(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), uv);
}

@fragment
fn landFragment(vertex: LandVertex) -> @location(0) vec4f {
  let p = vec3f((vertex.uv + vec2f(0.0, scene.offset)) * 3.0, 0.0);
  let level = noise(p) * 0.5 + noise(p * 2.0 + 100.0) * 0.25;
  let shade = noise(vec3f((vertex.uv - 0.5) * FIELD * 0.01, scene.time * 0.1)) * 0.1;
  return vec4f(level * 0.5 + 0.5, shade, 0.0, 1.0);
}

// Ground

struct GroundVertex {
  @builtin(position) position: vec4f,
  @location(0) light: f32,
}

@vertex
fn groundVertex(@builtin(vertex_index) index: u32) -> GroundVertex {
  let cell = index / 6u;
  let corner = array(vec2u(0, 0), vec2u(0, 1), vec2u(1, 0), vec2u(0, 1), vec2u(1, 1), vec2u(1, 0))[index % 6u];
  let uv = vec2f(vec2u(cell % GROUND_CELLS, cell / GROUND_CELLS) + corner) / f32(GROUND_CELLS);
  let position = (uv - 0.5) * FIELD;
  let level = sampleLand(position).r;
  return GroundVertex(
    project(vec3f(position.x, getHeight(level), position.y)),
    saturate(0.5 - uv.y + level * 2.0),
  );
}

// The ACES curve of three.js
fn toneMap(color: vec3f) -> vec3f {
  let v = mat3x3f(
    0.59719, 0.07600, 0.02840,
    0.35458, 0.90834, 0.13383,
    0.04823, 0.01566, 0.83777,
  ) * (color / 0.6);
  let fit = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return saturate(mat3x3f(
    1.60475, -0.10208, -0.00327,
    -0.53108, 1.10813, -0.07276,
    -0.07367, -0.00605, 1.07602,
  ) * fit);
}

fn encode(color: vec3f) -> vec3f {
  return select(1.055 * pow(color, vec3f(1.0 / 2.4)) - 0.055, color * 12.92, color <= vec3f(0.0031308));
}

@fragment
fn groundFragment(vertex: GroundVertex) -> @location(0) vec4f {
  let color = encode(toneMap(GROUND * mix(0.5, 1.0, vertex.light)));
  return vec4f(applyFog(color, 1.0 / vertex.position.w), 1.0);
}

// Grass

struct GrassVertex {
  @builtin(position) position: vec4f,
  @location(0) normal: vec3f,
  @location(1) light: f32,
  @location(2) shade: f32,
}

fn random(seed: ptr<function, u32>) -> f32 {
  *seed = *seed * 747796405u + 2891336453u;
  let word = ((*seed >> ((*seed >> 28u) + 4u)) ^ *seed) * 277803737u;
  return f32((word >> 22u) ^ word) / 4294967296.0;
}

// Five vertices for each blade: two at the bottom, two in the middle, then the tip
@vertex
fn grassVertex(@builtin(vertex_index) index: u32) -> GrassVertex {
  let corner = index % 5u;
  var seed = (index / 5u) * 1664525u + 1013904223u;
  _ = random(&seed);
  let root = (vec2f(random(&seed), random(&seed)) - 0.5) * FIELD;
  let yaw = random(&seed) * TAU;
  let bend = random(&seed) * TAU;
  let height = BLADE_HEIGHT + random(&seed) * BLADE_VARIATION;

  let side = vec3f(sin(yaw), 0.0, -cos(yaw)) * BLADE_WIDTH / 2.0;
  let middle = vec3f(0.0, height / 2.0, 0.0);
  let tip = vec3f(sin(bend) * BLADE_TIP, height, -cos(bend) * BLADE_TIP);
  let blade = array(side, -side, middle - side / 2.0, middle + side / 2.0, tip);

  let low = cross(blade[2] - blade[1], blade[0] - blade[1]);
  let high = cross(blade[3] - blade[4], blade[2] - blade[4]);
  let left = cross(blade[2] - blade[0], blade[3] - blade[0]);
  let normal = array(low + left, low, low + high + left, high + left, high)[corner];

  var position = blade[corner] + vec3f(root.x, 0.0, root.y);
  let light = position.y;
  position.x += sin(scene.time + (root.x / FIELD + 0.5) * 10.0) * select(0.1, 0.3, corner == 4u);
  position.z = wrap(position.z - scene.offset * FIELD);
  let ground = sampleLand(position.xz);
  position.y += getHeight(ground.r);
  if (abs(position.z) > FIELD / 2.0 - EDGE) {
    position.y = -HILLS;
  }

  return GrassVertex(
    project(position),
    normalize((scene.view * vec4f(normal, 0.0)).xyz),
    clamp(light + (ground.r - 0.5) * 3.0, -1.0, 1.0),
    ground.g,
  );
}

@fragment
fn grassFragment(vertex: GrassVertex) -> @location(0) vec4f {
  let side = sign(dot(vertex.normal, vec3f(1.0)));
  let color = GRASS * mix(0.5, 1.0, vertex.light) + side * 0.06 - vertex.shade;
  return vec4f(applyFog(color, 1.0 / vertex.position.w), 1.0);
}

// Poppies

struct Poppy {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) place: vec4f, // x and z from 0 to 1, angle, scale
  @location(3) light: f32,
  @builtin(instance_index) index: u32,
}

struct PoppyVertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) light: f32,
  @location(2) @interpolate(flat) id: u32,
}

@vertex
fn poppyVertex(poppy: Poppy) -> PoppyVertex {
  let root = vec2f(
    (poppy.place.x - 0.5) * FIELD,
    wrap((poppy.place.y - scene.offset) * FIELD),
  );
  var p = poppy.position;
  p.x += sin(scene.time + root.x) * p.y * p.y * 0.1;
  p *= poppy.place.w;
  let c = cos(poppy.place.z);
  let s = sin(poppy.place.z);
  let position = vec3f(
    root.x + c * p.x + s * p.z,
    p.y + getHeight(sampleLand(root).r),
    root.y - s * p.x + c * p.z,
  );
  return PoppyVertex(project(position), poppy.uv, poppy.light, poppy.index + 1u);
}

@fragment
fn poppyFragment(vertex: PoppyVertex) -> @location(0) vec4f {
  let isHovered = vertex.id == scene.hovered;
  let color = textureSample(petals, trilinear, vertex.uv, select(0u, 1u, isHovered)).rgb;
  let light = select(vertex.light, 1.0, isHovered);
  return vec4f(applyFog(color * light, 1.0 / vertex.position.w), 1.0);
}

// Which poppy is under the pointer. The ground and the grass hide them, and are no one.

@fragment
fn pickPoppy(vertex: PoppyVertex) -> @location(0) u32 {
  return vertex.id;
}

@fragment
fn pickNothing() -> @location(0) u32 {
  return 0u;
}

// Butterflies

struct ButterflyVertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn butterflyVertex(
  @builtin(vertex_index) index: u32,
  @location(0) place: vec4f, // x, y and z from 0 to 1, angle
) -> ButterflyVertex {
  // Two wings, that share the vertices of the body
  let corner = array(vec2f(0, 0), vec2f(0, 1), vec2f(1, 0), vec2f(1, 0), vec2f(0, 1), vec2f(1, 1))[index % 6u];
  let uv = vec2f((corner.x + f32(index / 6u)) / 2.0, corner.y);
  let flap = select(sin(scene.time * 50.0) * 0.5, 0.0, uv.x == 0.5);
  let p = vec3f(uv.x - 0.5, flap, 0.5 - uv.y) * 0.33;
  let c = cos(place.w);
  let s = sin(place.w);
  let position = vec3f(
    (place.x - 0.5) * FIELD + c * p.x + s * p.z,
    place.y * 5.0 + p.y,
    wrap((place.z - scene.offset) * FIELD) - s * p.x + c * p.z,
  );
  return ButterflyVertex(project(position), uv);
}

@fragment
fn butterflyFragment(vertex: ButterflyVertex) -> @location(0) vec4f {
  let alpha = textureSample(butterfly, bilinear, vertex.uv).r;
  if (alpha < 0.01) {
    discard;
  }
  return vec4f(applyFog(vec3f(1.0), 1.0 / vertex.position.w), alpha);
}
