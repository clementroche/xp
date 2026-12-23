// Everything made of liquid, as one distance field: the blob, the stream leaking out of it, and
// what gathered in the vial. Shared by the shader that draws it and the one that finds what the
// pointer touches.

struct Scene {
  camera: vec3f,
  time: f32,
  right: vec3f, // right and up are scaled to reach the edges of the screen
  frequency: f32,
  up: vec3f,
  amplitude: f32,
  forward: vec3f,
  pixel: f32, // size of a pixel, one unit away from the camera
  pointer: vec2f,
  blob: vec2f, // height and size
  stream: vec3f, // top, bottom and radius
  fill: f32, // height of the liquid in the vial
  pouring: f32, // how much the liquid piles up where it lands
  cap: f32, // how far the cap is above the vial
  lamp: f32, // power of the broken lamp
  focus: f32, // distance at which the lens is sharp
  dark: f32, // 1 when the lights are off
  glow: f32, // light the liquid gives off by itself, in the dark
}

struct Hit {
  position: vec3f,
  distance: f32, // along the ray
  coverage: f32, // of the pixel, 0 when the ray misses
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var linear: sampler;
@group(0) @binding(2) var label: texture_2d<f32>;
@group(0) @binding(3) var ripples: texture_3d<f32>;

// Keep in sync with main.js
const RIPPLES_CENTER = vec3f(0.0, 2.2, 0.0);
const RIPPLES_SIZE = vec3f(60.0, 124.0, 52.0) * 0.07;

const FLOOR = -1.8; // bottom of the vial, inside
const FAR = 20.0;

// 4D simplex noise by Ian McEwan and Stefan Gustavson (Ashima Arts), MIT.
// https://github.com/ashima/webgl-noise
//
// The original lets each corner reach 0.6, slightly past its simplex, so the noise jumps where
// two simplices meet and draws thin lines on the surface. At 0.5 it is continuous, and 132
// instead of 49 brings it back to the same strength.

// The hash only handles integers. The + 0.5 here and in grad4 keeps them away from the edges
// of floor() and fract(), where GPUs round differently and would tear the surface.
fn mod289(x: vec4f) -> vec4f { return x - floor((x + 0.5) / 289.0) * 289.0; }
fn permute(x: vec4f) -> vec4f { return mod289((x * 34.0 + 1.0) * x); }
fn taylorInvSqrt(r: vec4f) -> vec4f { return 1.79284291400159 - 0.85373472095314 * r; }

fn grad4(j: f32) -> vec4f {
  let ip = vec3f(1.0 / 294.0, 1.0 / 49.0, 1.0 / 7.0);
  var p = floor(fract((j + 0.5) * ip) * 7.0) * ip.z - 1.0;
  let w = 1.5 - dot(abs(p), vec3f(1.0));
  if (w < 0.0) {
    p += select(vec3f(-1.0), vec3f(1.0), p < vec3f(0.0));
  }
  return vec4f(p, w);
}

fn snoise(v: vec4f) -> f32 {
  const G = 0.138196601125010504; // (5 - sqrt(5)) / 20
  const F = 0.309016994374947451; // (sqrt(5) - 1) / 4

  let cell = floor(v + dot(v, vec4f(F)));
  let x0 = v - cell + dot(cell, vec4f(G));

  let isX = step(x0.yzw, x0.xxx);
  let isYZ = step(x0.zww, x0.yyz);
  let rank = vec4f(
    isX.x + isX.y + isX.z,
    1.0 - isX.x + isYZ.x + isYZ.y,
    1.0 - isX.y + 1.0 - isYZ.x + isYZ.z,
    1.0 - isX.z + 1.0 - isYZ.y + 1.0 - isYZ.z,
  );
  let i3 = saturate(rank);
  let i2 = saturate(rank - 1.0);
  let i1 = saturate(rank - 2.0);

  let x1 = x0 - i1 + G;
  let x2 = x0 - i2 + 2.0 * G;
  let x3 = x0 - i3 + 3.0 * G;
  let x4 = x0 - 1.0 + 4.0 * G;

  let i = mod289(cell);
  let j0 = permute(permute(permute(permute(i.wwww) + i.z) + i.y) + i.x).x;
  let j1 = permute(permute(permute(permute(
    i.w + vec4f(i1.w, i2.w, i3.w, 1.0))
    + i.z + vec4f(i1.z, i2.z, i3.z, 1.0))
    + i.y + vec4f(i1.y, i2.y, i3.y, 1.0))
    + i.x + vec4f(i1.x, i2.x, i3.x, 1.0));

  let p0 = grad4(j0);
  let p1 = grad4(j1.x);
  let p2 = grad4(j1.y);
  let p3 = grad4(j1.z);
  let p4 = grad4(j1.w);

  let corners = array(x0, x1, x2, x3, x4);
  let gradients = array(p0, p1, p2, p3, p4);
  var result = 0.0;
  for (var k = 0; k < 5; k++) {
    let x = corners[k];
    let g = gradients[k] * taylorInvSqrt(vec4f(dot(gradients[k], gradients[k]))).x;
    let m = max(0.5 - dot(x, x), 0.0);
    result += m * m * m * m * dot(g, x);
  }
  return 132.0 * result;
}

// Tricubic, in 8 linear samples: a linear one alone would show the grid in the reflections.
fn smoothSample(volume: texture_3d<f32>, uvw: vec3f) -> vec4f {
  let size = vec3f(textureDimensions(volume));
  let p = uvw * size - 0.5;
  let f = fract(p);
  let i = floor(p);
  let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  let w1 = 2.0 / 3.0 - f * f * (2.0 - f) * 0.5;
  let w3 = f * f * f / 6.0;
  let w2 = 1.0 - w0 - w1 - w3;
  let g0 = w0 + w1;
  let g1 = w2 + w3;
  let a = (i - 0.5 + w1 / g0) / size;
  let b = (i + 1.5 + w3 / g1) / size;
  let y0z0 = mix(textureSampleLevel(volume, linear, vec3f(b.x, a.y, a.z), 0.0), textureSampleLevel(volume, linear, a, 0.0), g0.x);
  let y1z0 = mix(textureSampleLevel(volume, linear, vec3f(b.x, b.y, a.z), 0.0), textureSampleLevel(volume, linear, vec3f(a.x, b.y, a.z), 0.0), g0.x);
  let y0z1 = mix(textureSampleLevel(volume, linear, vec3f(b.x, a.y, b.z), 0.0), textureSampleLevel(volume, linear, vec3f(a.x, a.y, b.z), 0.0), g0.x);
  let y1z1 = mix(textureSampleLevel(volume, linear, b, 0.0), textureSampleLevel(volume, linear, vec3f(a.x, b.y, b.z), 0.0), g0.x);
  return mix(mix(y1z1, y0z1, g0.y), mix(y1z0, y0z0, g0.y), g0.z);
}

// union and intersection with a fillet of size k
fn smin(a: f32, b: f32, k: f32) -> f32 {
  let h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * h * k / 6.0;
}
fn smax(a: f32, b: f32, k: f32) -> f32 { return -smin(-a, -b, k); }

fn liquidNoise(p: vec3f) -> f32 {
  return scene.amplitude * snoise(vec4f(p * scene.frequency, scene.time));
}

fn blobDistance(p: vec3f) -> f32 {
  let size = scene.blob.y;
  if (size <= 0.0) {
    return FAR;
  }
  let q = p - vec3f(0.0, scene.blob.x, 0.0);
  let radius = length(q);
  if (radius > size * 1.6 + 0.5) { // further than it blends with the stream
    return radius - size * 1.6; // too far for the noise to matter
  }
  return radius - size * (4.0 + liquidNoise(q / max(radius, 1e-4))) / 3.0;
}

fn streamDistance(p: vec3f) -> f32 {
  let top = scene.stream.x;
  let bottom = scene.stream.y;
  let radius = scene.stream.z;
  if (radius <= 0.0) {
    return FAR;
  }
  // it sways a little, except through the neck of the vial
  let sway = 0.05 * smoothstep(1.4, 2.4, p.y) * sin(p.y * 2.2 + scene.time * 1.3);
  let y = clamp(p.y, bottom, max(top, bottom));
  let swell = 1.0 + 0.16 * sin(p.y * 5.0 + scene.time * 5.0);
  let column = length(p - vec3f(sway, y, 0.0)) - radius * swell;
  // the drop that leads the way
  let drop = length((p - vec3f(sway, bottom, 0.0)) * vec3f(1.0, 0.8, 1.0)) - radius * mix(1.7, 0.8, scene.pouring);
  return smin(column, drop, 0.3);
}

// The vial is a profile turned around the y axis: x is the distance to the axis.
fn box(p: vec2f, half: vec2f, radius: f32) -> f32 {
  let q = abs(p) - half + radius;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}
fn profile(p: vec3f) -> vec2f { return vec2f(length(p.xz), p.y); }

fn vialOutside(p: vec3f) -> f32 {
  let q = profile(p);
  let body = box(q - vec2f(0.0, -0.47), vec2f(0.76, 1.45), 0.2);
  let neck = box(q - vec2f(0.0, 1.05), vec2f(0.42, 0.35), 0.02);
  let lip = box(q - vec2f(0.0, 1.33), vec2f(0.53, 0.1), 0.05);
  return min(smin(body, neck, 0.2), lip);
}
fn vialInside(p: vec3f) -> f32 {
  let q = profile(p);
  let body = box(q - vec2f(0.0, -0.47), vec2f(0.69, 1.33), 0.16);
  let neck = box(q - vec2f(0.0, 1.6), vec2f(0.32, 1.0), 0.02);
  return smin(body, neck, 0.2);
}
fn glassDistance(p: vec3f) -> f32 { return max(vialOutside(p), -vialInside(p)); }

fn poolDistance(p: vec3f, ripple: f32) -> f32 {
  let q = profile(p);
  let above = max(p.y - scene.fill - 0.6, q.x - 0.9);
  if (scene.fill <= FLOOR) {
    return FAR;
  }
  if (above > 0.1) {
    return above + 0.05; // too far for the details to matter
  }
  // thick liquid piles up and coils under the stream before it levels
  let mound = 0.3 * exp(-q.x * q.x * 9.0);
  let coil = 0.035 * sin(atan2(p.z, p.x) + q.x * 26.0 - scene.time * 7.0) * exp(-q.x * 4.0) * smoothstep(0.02, 0.12, q.x);
  let climb = 0.06 * smoothstep(0.45, 0.72, q.x); // it clings to the glass
  let wobble = liquidNoise(vec3f(p.x, 0.0, p.z) * 1.6) * 0.05;
  let height = scene.fill + (mound + coil) * scene.pouring + climb + wobble + ripple * 1.5;
  return smax(vialInside(p), (p.y - height) * 0.75, 0.05);
}

fn rippleHeight(p: vec3f) -> f32 {
  let uvw = (p - RIPPLES_CENTER) / RIPPLES_SIZE + 0.5;
  let height = smoothSample(ripples, uvw).x * RIPPLE_HEIGHT;
  // a pointer that stays still keeps pushing, liquid only stretches so far
  return height / sqrt(1.0 + pow(height / RIPPLE_LIMIT, 2.0));
}

fn liquid(p: vec3f, detailed: bool) -> f32 {
  var ripple = 0.0;
  if (detailed) {
    ripple = rippleHeight(p);
  }
  let falling = smin(blobDistance(p), streamDistance(p), 0.55 * smoothstep(0.0, 0.5, scene.blob.y) + 0.05);
  return smin(falling - ripple * smoothstep(1.4, 2.0, p.y), poolDistance(p, ripple), 0.12);
}

const RIPPLE_HEIGHT = 0.04;
const RIPPLE_LIMIT = 0.08;

// Follows a ray until it touches liquid. Rays that only graze it cover part of their pixel, which
// smooths the outline.
fn trace(origin: vec3f, direction: vec3f, limit: f32) -> Hit {
  // the box that contains everything
  let low = (vec3f(-1.9, -1.9, -1.9) - origin) / direction;
  let high = (vec3f(1.9, 6.7, 1.9) - origin) / direction;
  let near = min(low, high);
  let far = max(low, high);
  var t = max(max(near.x, near.y), max(near.z, 0.0));
  let end = min(limit, min(far.x, min(far.y, far.z)));

  var grazed = Hit(vec3f(0.0), 0.0, 0.0);
  for (var i = 0; i < 160 && t < end; i++) {
    let d = liquid(origin + direction * t, false);
    let coverage = 0.5 - d / (scene.pixel * t);
    if (coverage > grazed.coverage) {
      grazed = Hit(origin + direction * t, t, coverage);
    }
    if (d < 0.004) {
      // close enough, finish on the detailed surface
      var refined = t;
      var gap = d;
      for (var j = 0; j < 5; j++) {
        gap = liquid(origin + direction * refined, true);
        refined += clamp(gap, -0.05, 0.05) * 0.8;
      }
      if (gap < 0.006) {
        return Hit(origin + direction * refined, refined, 1.0);
      }
      // it only skimmed an edge, keep going
      t += 0.02;
      continue;
    }
    t += max(d * 0.65, 0.002);
  }
  return grazed;
}

fn rayDirection(screen: vec2f) -> vec3f {
  return normalize(scene.forward + scene.right * screen.x + scene.up * screen.y);
}
