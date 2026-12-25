// Where the pointer tears the picture: 1 when just torn, then fades to 0 as it heals.
// r is the hole down to the grey print, g the slightly larger one down to the paper.

struct Params {
  pointer: vec2f,
  previous: vec2f,
  velocity: vec2f, // CSS pixels per millisecond
  aspect: f32,
  dissipation: f32,
  moving: f32, // 1 while the pointer moves
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var previousTear: texture_2d<f32>;

const PRINT_RADIUS = 0.1; // of the height of the picture
const PAPER_RADIUS = 0.125;
const SOFT_RADIUS = 0.15;
const ROUGHNESS = 0.2; // of the edges
const NOISE_SCALE = 15.0;
const OCTAVES = 5;

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let uv = vec2f(f32((index << 1) & 2), f32(index & 2));
  return vec4f(uv * 2 - 1, 0, 1);
}

// Simplex 3D noise by Ian McEwan, Ashima Arts
fn mod289(x: vec4f) -> vec4f {
  return x - floor(x / 289) * 289;
}

fn permute(x: vec4f) -> vec4f {
  return mod289((x * 34 + 1) * x);
}

fn snoise(v: vec3f) -> f32 {
  const C = vec2f(1.0 / 6.0, 1.0 / 3.0);

  var i = floor(v + dot(v, C.yyy));
  let x0 = v - i + dot(i, C.xxx);

  let g = step(x0.yzx, x0.xyz);
  let l = 1 - g;
  let i1 = min(g.xyz, l.zxy);
  let i2 = max(g.xyz, l.zxy);
  let x1 = x0 - i1 + C.x;
  let x2 = x0 - i2 + 2 * C.x;
  let x3 = x0 - 1 + 3 * C.x;

  i = i - floor(i / 289) * 289;
  var p = permute(i.z + vec4f(0, i1.z, i2.z, 1));
  p = permute(p + i.y + vec4f(0, i1.y, i2.y, 1));
  p = permute(p + i.x + vec4f(0, i1.x, i2.x, 1));

  // 7x7 points over a square, mapped onto an octahedron
  let j = p - 49 * floor(p / 49);
  let column = floor(j / 7);
  let row = floor(j - 7 * column);
  let x = column * (2.0 / 7.0) - 13.0 / 14.0;
  let y = row * (2.0 / 7.0) - 13.0 / 14.0;
  let h = 1 - abs(x) - abs(y);

  let b0 = vec4f(x.xy, y.xy);
  let b1 = vec4f(x.zw, y.zw);
  let s0 = floor(b0) * 2 + 1;
  let s1 = floor(b1) * 2 + 1;
  let sh = -step(h, vec4f(0));
  let a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  let a1 = b1.xzyw + s1.xzyw * sh.zzww;

  let p0 = normalize(vec3f(a0.xy, h.x));
  let p1 = normalize(vec3f(a0.zw, h.y));
  let p2 = normalize(vec3f(a1.xy, h.z));
  let p3 = normalize(vec3f(a1.zw, h.w));

  let m = max(0.6 - vec4f(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), vec4f(0));
  let m2 = m * m;
  return 42 * dot(m2 * m2, vec4f(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

fn fbm(position: vec3f) -> f32 {
  var x = position;
  var value = 0.0;
  var amplitude = 0.5;
  for (var i = 0; i < OCTAVES; i++) {
    value += amplitude * snoise(x);
    x = x * 2 + 100;
    amplitude *= 0.5;
  }
  return value;
}

// To the path of the pointer since the last frame, so that a fast move leaves no gap
fn distanceToPath(uv: vec2f) -> f32 {
  let scale = vec2f(params.aspect, 1);
  let start = params.previous * scale;
  let path = params.pointer * scale - start;
  let offset = uv * scale - start;
  let t = saturate(dot(offset, path) / max(dot(path, path), 1e-8));
  return length(offset - path * t);
}

@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let tear = textureLoad(previousTear, vec2u(position.xy), 0).rg * params.dissipation;
  if (params.moving == 0) {
    return vec4f(tear, 0, 1);
  }

  let uv = position.xy / vec2f(textureDimensions(previousTear));
  // The faster the pointer, the larger the hole
  let speed = length(params.velocity * params.velocity * 0.005);
  let distance = distanceToPath(uv) - min(0.1, speed);
  let rough = distance * (1 + ROUGHNESS * vec2f(
    fbm(vec3f(uv * NOISE_SCALE, 1)),
    fbm(vec3f(uv * NOISE_SCALE, 0)),
  ));
  let inside = rough < vec2f(PRINT_RADIUS, PAPER_RADIUS);
  let strength = 1 - smoothstep(PRINT_RADIUS, SOFT_RADIUS, distance);
  return vec4f(select(tear, mix(tear, vec2f(1), strength), inside), 0, 1);
}
