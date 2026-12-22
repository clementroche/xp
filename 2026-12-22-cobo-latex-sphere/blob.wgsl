override GRID: u32;     // ripple simulation resolution
override SEGMENTS: u32; // sphere resolution

struct Uniforms {
  projection: mat4x4f,
  position: vec3f,
  rotation: f32,
  lightBottom: vec3f, // direction, normalized
  cameraZ: f32,
  time: f32,
  frequency: f32,
  amplitude: f32,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(1) @binding(0) var<storage, read> heights: array<f32>;

const PI = 3.141592653589793;

// 4D simplex noise by Ian McEwan and Stefan Gustavson (Ashima Arts), MIT.
// https://github.com/ashima/webgl-noise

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

// Returns the spatial gradient in xyz and the noise value in w.
fn snoise(v: vec4f) -> vec4f {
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
  var result = vec4f(0.0);
  for (var k = 0; k < 5; k++) {
    let x = corners[k];
    let g = gradients[k] * taylorInvSqrt(vec4f(dot(gradients[k], gradients[k]))).x;
    let m = max(0.6 - dot(x, x), 0.0);
    let m3 = m * m * m;
    let d = dot(g, x);
    result += vec4f(m3 * (m * g.xyz - 8.0 * d * x.xyz), m3 * m * d);
  }
  return 49.0 * result;
}

fn cellHeight(x: i32, y: i32) -> f32 {
  let n = i32(GRID);
  return heights[u32(clamp(y, 0, n - 1) * n + (x + n) % n)];
}

// Bilinear, wrapping around the sphere and clamping at the poles.
fn ripple(uv: vec2f) -> f32 {
  let p = uv * f32(GRID) - 0.5;
  let i = vec2i(floor(p));
  let f = fract(p);
  return mix(
    mix(cellHeight(i.x, i.y), cellHeight(i.x + 1, i.y), f.x),
    mix(cellHeight(i.x, i.y + 1), cellHeight(i.x + 1, i.y + 1), f.x),
    f.y);
}

fn rotateY(p: vec3f, angle: f32) -> vec3f {
  let c = cos(angle);
  let s = sin(angle);
  return vec3f(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
}

struct Varyings {
  @builtin(position) clip: vec4f,
  @location(0) view: vec3f, // from the surface to the camera
  @location(1) normal: vec3f,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Varyings {
  // The last column reuses the first one's coordinates, so the two edges of the uv loop are
  // bit for bit the same: sin(2 * PI) is not exactly sin(0) on a GPU.
  let grid = vec2f(vec2u(index % (SEGMENTS + 1) % SEGMENTS, index / (SEGMENTS + 1))) / f32(SEGMENTS);
  let phi = grid.x * 2.0 * PI;
  let theta = grid.y * PI;
  let uv = vec2f(grid.x, 1.0 - grid.y);
  let sphere = vec3f(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta));

  // Noise: push the point along its radius, and derive the normal from the noise gradient.
  let noise = snoise(vec4f(sphere * u.frequency, u.time));
  let radius = 1.0 + (1.0 + u.amplitude * noise.w) / 3.0;
  let gradient = noise.xyz * u.frequency * u.amplitude / 3.0;
  let p = sphere * radius;
  let noiseNormal = normalize(sphere * radius - (gradient - sphere * dot(gradient, sphere)));

  // Ripples: the slope is added in object space rather than tangent space. Not strictly
  // correct, but the constant +z it brings is what gives the 2019 version its soft shading.
  let cell = 1.0 / f32(GRID);
  let slope = vec3f(
    (ripple(uv - vec2f(cell, 0.0)) - ripple(uv + vec2f(cell, 0.0))) * 0.25,
    (ripple(uv - vec2f(0.0, cell)) - ripple(uv + vec2f(0.0, cell))) * 0.25,
    1.0);
  let normal = noiseNormal + slope;

  let world = rotateY(p * (1.0 + ripple(uv) * 0.02), u.rotation) + u.position;
  let view = world - vec3f(0.0, 0.0, u.cameraZ);

  var out: Varyings;
  out.clip = u.projection * vec4f(view, 1.0);
  out.view = -view;
  out.normal = normalize(rotateY(normal, u.rotation));
  return out;
}

// Blinn-Phong with the same normalization and Fresnel as three.js' MeshPhongMaterial,
// written straight to the screen without gamma, as three.js did in 2019.

const DIFFUSE = vec3f(228.0, 236.0, 250.0) / 255.0;
const SPECULAR = 17.0 / 255.0;
const SHININESS = 200.0;
const AMBIENT = vec3f(16.0, 18.0, 40.0) / 255.0 * 0.7;
const LIGHT_TOP = vec3f(0.0, 0.928476690885259, 0.371390676354104);

fn shade(n: vec3f, v: vec3f, l: vec3f, intensity: f32) -> vec3f {
  let h = normalize(l + v);
  let dotLH = saturate(dot(l, h));
  let fresnel = (1.0 - SPECULAR) * exp2((-5.55473 * dotLH - 6.98316) * dotLH) + SPECULAR;
  let highlight = fresnel * 0.25 * (SHININESS * 0.5 + 1.0) * pow(saturate(dot(n, h)), SHININESS);
  return (DIFFUSE + highlight) * saturate(dot(n, l)) * intensity;
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  let n = normalize(in.normal);
  let v = normalize(in.view);
  let color = AMBIENT * DIFFUSE + shade(n, v, LIGHT_TOP, 0.65) + shade(n, v, u.lightBottom, 0.1);
  return vec4f(color, 1.0);
}
