// Places every vertex for the current frame: the noisy blob, the shoe, or anything in between,
// pushed outwards by the ripples.

struct Params {
  time: f32,
  frequency: f32,
  amplitude: f32,
  morph: f32, // 0 is the blob, 1 the shoe
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read> shoe: array<vec4f>; // position, and when to leave the blob
@group(0) @binding(3) var<storage, read> shoeNormals: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> surface: array<vec4f>;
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

@compute @workgroup_size(64)
fn place(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&surface)) {
    return;
  }

  let sphere = positions[i].xyz;
  let noise = params.amplitude * snoise(vec4f(sphere * params.frequency, params.time));
  let blob = sphere * (1.0 + (1.0 + noise) / 3.0);
  // the shoe keeps breathing a little
  let footwear = shoe[i].xyz + shoeNormals[i].xyz * noise * 0.03;

  let t = smoothstep(shoe[i].w, shoe[i].w + 1.0, params.morph);
  let outwards = normalize(mix(sphere, shoeNormals[i].xyz, t));
  let ripple = heights[i] * mix(0.027, 0.015, t);

  surface[i] = vec4f(mix(blob, footwear, t) + outwards * ripple, t);
}
