struct Uniforms {
  viewProjection: mat4x4f,
  camera: vec3f,
  time: f32,
  frequency: f32,
  amplitude: f32,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read> neighbours: array<array<u32, 6>>;
@group(1) @binding(0) var<storage, read> heights: array<f32>;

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
    let m = max(0.5 - dot(x, x), 0.0);
    let m3 = m * m * m;
    let d = dot(g, x);
    result += vec4f(m3 * (m * g.xyz - 8.0 * d * x.xyz), m3 * m * d);
  }
  return 132.0 * result;
}

// Slope of the ripples along the surface, fitted to the surrounding vertices.
fn rippleGradient(index: u32) -> vec3f {
  let ring = neighbours[index];
  let count = select(6u, 5u, ring[5] == index);
  var sum = vec3f(0.0);
  for (var k = 0u; k < count; k++) {
    let edge = positions[ring[k]].xyz - positions[index].xyz;
    sum += edge * (heights[ring[k]] - heights[index]) / dot(edge, edge);
  }
  return sum * 2.0 / f32(count);
}

struct Varyings {
  @builtin(position) clip: vec4f,
  @location(0) view: vec3f, // from the surface to the camera
  @location(1) normal: vec3f,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Varyings {
  let sphere = positions[index].xyz;

  // Noise: push the point along its radius, and derive the normal from the noise gradient.
  let noise = snoise(vec4f(sphere * u.frequency, u.time));
  let radius = 1.0 + (1.0 + u.amplitude * noise.w) / 3.0;
  let gradient = noise.xyz * u.frequency * u.amplitude / 3.0;
  let p = sphere * radius;
  let noiseNormal = normalize(sphere * radius - (gradient - sphere * dot(gradient, sphere)));

  // Ripples: tilt the normal by the slope they really add to the surface. The constant +z isn't
  // physical, it is what gives the 2019 version its soft shading.
  const RIPPLE_HEIGHT = 0.02;
  let normal = noiseNormal - rippleGradient(index) * RIPPLE_HEIGHT + vec3f(0.0, 0.0, 1.0);

  let world = p * (1.0 + heights[index] * RIPPLE_HEIGHT);

  var out: Varyings;
  out.clip = u.viewProjection * vec4f(world, 1.0);
  out.view = u.camera - world;
  out.normal = normalize(normal);
  return out;
}

// Blinn-Phong with the same normalization and Fresnel as three.js' MeshPhongMaterial,
// written straight to the screen without gamma, as three.js did in 2019.

const DIFFUSE = vec3f(228.0, 236.0, 250.0) / 255.0;
const SPECULAR = 17.0 / 255.0;
const SHININESS = 200.0;
const AMBIENT = vec3f(16.0, 18.0, 40.0) / 255.0 * 0.7;
// Directions in the room, the lights don't follow the camera or the pointer.
const LIGHT_TOP = vec3f(0.0, 0.928476690885259, 0.371390676354104);
const LIGHT_SIDE = vec3f(-0.824163383692134, -0.137360563948689, 0.549442255794756);

// max(x, 0) with a rounded corner. The hard cut of a plain clamp shows as a thin line where the
// light stops.
fn softClamp(x: f32) -> f32 {
  const K = 0.12;
  return select(max(x, 0.0), (x + K) * (x + K) / (4.0 * K), abs(x) < K);
}

fn shade(n: vec3f, v: vec3f, l: vec3f, intensity: f32) -> vec3f {
  let h = normalize(l + v);
  let dotLH = saturate(dot(l, h));
  let fresnel = (1.0 - SPECULAR) * exp2((-5.55473 * dotLH - 6.98316) * dotLH) + SPECULAR;
  let highlight = fresnel * 0.25 * (SHININESS * 0.5 + 1.0) * pow(saturate(dot(n, h)), SHININESS);
  return (DIFFUSE + highlight) * softClamp(dot(n, l)) * intensity;
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  let n = normalize(in.normal);
  let v = normalize(in.view);
  let color = AMBIENT * DIFFUSE + shade(n, v, LIGHT_TOP, 0.65) + shade(n, v, LIGHT_SIDE, 0.1);
  return vec4f(color, 1.0);
}
