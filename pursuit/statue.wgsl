// Gold lit by a point light, with the maths of three.js in 2019, in a dark studio to reflect.

struct Scene {
  viewProjection: mat4x4f,
  camera: vec3f,
  scale: f32,
  position: vec3f,
  angle: f32,
  light: vec3f,
  exploded: f32,
}

struct Shard {
  offset: vec3f,
  angle: f32,
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<storage, read> pivots: array<vec4f>;
@group(0) @binding(2) var<storage, read> shards: array<Shard>;
@group(0) @binding(3) var relief: texture_2d<f32>;
@group(0) @binding(4) var reliefSampler: sampler;

struct Varyings {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) local: vec3f,
  @location(3) occlusion: f32,
  @location(4) @interpolate(flat) spin: f32,
  @location(5) uv: vec2f,
}

fn rotateX(v: vec3f, a: f32) -> vec3f {
  return vec3f(v.x, v.y * cos(a) - v.z * sin(a), v.y * sin(a) + v.z * cos(a));
}

fn rotateY(v: vec3f, a: f32) -> vec3f {
  return vec3f(v.x * cos(a) + v.z * sin(a), v.y, v.z * cos(a) - v.x * sin(a));
}

fn rotateZ(v: vec3f, a: f32) -> vec3f {
  return vec3f(v.x * cos(a) - v.y * sin(a), v.x * sin(a) + v.y * cos(a), v.z);
}

fn tumble(v: vec3f, a: f32) -> vec3f {
  return rotateX(rotateY(rotateZ(v, a), a), a);
}

const SHARD_SIZE = 0.36; // they shrink as they fly off, to fit together at the centre

@vertex
fn vertex(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) occlusion: f32,
  @location(3) id: f32,
  @location(4) uv: vec2f,
) -> Varyings {
  let shard = shards[u32(id)];
  let pivot = pivots[u32(id)].xyz;
  let size = mix(1.0, SHARD_SIZE, scene.exploded);
  let local = tumble((position - pivot) * size, shard.angle) + pivot + shard.offset;
  let world = rotateY(local, scene.angle) * scene.scale + scene.position;

  var out: Varyings;
  out.clip = scene.viewProjection * vec4f(world, 1.0);
  out.world = world;
  out.normal = rotateY(tumble(normal, shard.angle), scene.angle);
  out.local = position;
  // The folds open up when the statue breaks
  out.occlusion = mix(occlusion, 1.0, scene.exploded * 0.7);
  out.spin = shard.angle;
  out.uv = uv;
  return out;
}

const PI = 3.141592653589793;
const GOLD = vec3f(1.0, 0.79, 0.37);
const PATINA = vec3f(0.6, 0.38, 0.14); // what is left of the gold in the folds
const ROUGHNESS = 0.27;
const INTENSITY = 10.0;
const REACH = 100.0;

fn shade(n: vec3f, v: vec3f, toLight: vec3f, alpha: f32, decay: f32, gold: vec3f) -> vec3f {
  let l = normalize(toLight);
  let h = normalize(l + v);
  let nl = saturate(dot(n, l));
  let nv = saturate(dot(n, v));
  let nh = saturate(dot(n, h));
  let lh = saturate(dot(l, h));

  let a2 = alpha * alpha;
  let fresnel = mix(gold, vec3f(1.0), exp2((-5.55473 * lh - 6.98316) * lh));
  let visibility = 0.5 / max(
    nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl),
    1e-6,
  );
  let d = nh * nh * (a2 - 1.0) + 1.0;
  let distribution = a2 / (PI * d * d);

  let falloff = pow(saturate(1.0 - length(toLight) / REACH), decay);
  return fresnel * visibility * distribution * nl * falloff * INTENSITY * PI;
}

fn hash(p: vec3f) -> f32 {
  let q = vec3u(vec3i(p)) * vec3u(1597334673u, 3812015801u, 2798796415u);
  return f32((q.x ^ q.y ^ q.z) * 1597334673u) / f32(0xffffffffu);
}

// Value noise, with its slope in yzw
fn noise(p: vec3f) -> vec4f {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let du = 6.0 * f * (1.0 - f);
  let a = hash(i);
  let b = hash(i + vec3f(1.0, 0.0, 0.0));
  let c = hash(i + vec3f(0.0, 1.0, 0.0));
  let d = hash(i + vec3f(1.0, 1.0, 0.0));
  let e = hash(i + vec3f(0.0, 0.0, 1.0));
  let g = hash(i + vec3f(1.0, 0.0, 1.0));
  let h = hash(i + vec3f(0.0, 1.0, 1.0));
  let j = hash(i + vec3f(1.0));
  let x = b - a;
  let y = c - a;
  let z = e - a;
  let xy = a - b - c + d;
  let yz = a - c - e + h;
  let zx = a - b - e + g;
  let xyz = -a + b + c - d + e - g - h + j;
  return vec4f(
    a + x * u.x + y * u.y + z * u.z + xy * u.x * u.y + yz * u.y * u.z + zx * u.z * u.x
      + xyz * u.x * u.y * u.z,
    du * vec3f(
      x + xy * u.y + zx * u.z + xyz * u.y * u.z,
      y + yz * u.z + xy * u.x + xyz * u.z * u.x,
      z + zx * u.x + yz * u.y + xyz * u.x * u.y,
    ),
  );
}

// A soft light panel, seen in the direction of `r`. The rougher the gold, the blurrier its edges.
fn panel(r: vec3f, towards: vec3f, size: vec2f, blur: f32) -> f32 {
  let forward = normalize(towards);
  let right = normalize(cross(vec3f(0.0, 1.0, 0.0), forward));
  let up = cross(forward, right);
  let depth = dot(r, forward);
  let p = abs(vec2f(dot(r, right), dot(r, up)) / max(depth, 1e-3));
  let edges = 1.0 - smoothstep(size - blur, size + blur, p);
  return edges.x * edges.y * step(0.0, depth);
}

// What the gold reflects: panels that go around the statue with the light, in a room that is not
// completely black.
fn studio(r: vec3f, blur: f32) -> vec3f {
  let light = normalize(vec3f(scene.light.x, 0.0, scene.light.z));
  let side = vec3f(-light.z, 0.0, light.x);
  let up = vec3f(0.0, 1.0, 0.0);
  let key = panel(r, light + side * 0.45 + up * 0.35, vec2f(0.4, 0.9), blur);
  let strip = panel(r, light * 0.25 - side + up * 0.15, vec2f(0.14, 1.3), blur);
  let top = panel(r, up + light * 0.6, vec2f(1.2, 0.35), blur);
  let front = 0.5 + 0.5 * dot(r, light);
  let room = front * front * smoothstep(-0.7, 0.8, r.y);
  return vec3f(1.0, 0.99, 0.95) * 1.1 * key
    + vec3f(1.0, 0.97, 0.9) * 1.1 * strip
    + vec3f(1.0, 0.95, 0.85) * 0.35 * top
    + vec3f(1.0, 0.9, 0.72) * 0.2 * room;
}

// How much of the studio a metal reflects, after Karis
fn reflectance(f0: vec3f, roughness: f32, nv: f32) -> vec3f {
  let r = roughness * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return f0 * (-1.04 * a + r.z) + 1.04 * a + r.w;
}

const RELIEF = 1.0; // how much the finest details stick out
const CAVITY = 1.6; // how dark they are in the hollows

// The directions of u and v on the surface, from what changes between two pixels
fn tangents(n: vec3f, world: vec3f, uv: vec2f) -> mat2x3f {
  let x = cross(dpdy(world), n);
  let y = cross(n, dpdx(world));
  let facing = sign(dot(dpdx(world), x));
  let u = x * dpdx(uv.x) + y * dpdy(uv.x);
  let v = x * dpdx(uv.y) + y * dpdy(uv.y);
  let size = sqrt(max(max(dot(u, u), dot(v, v)), 1e-30));
  return mat2x3f(u * facing / size, v * facing / size);
}

@fragment
fn fragment(in: Varyings, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  // Marks of the casting: slow waves, and a grain that fades where it is smaller than a pixel
  let waves = noise(in.local * 9.0);
  let grain = noise(in.local * 70.0);
  let fade = saturate(1.0 - length(fwidth(in.local)) * 70.0);
  let slope = waves.yzw * 0.02 + grain.yzw * 0.05 * fade;

  var n = normalize(in.normal);
  let bump = rotateY(tumble(slope, in.spin), scene.angle);
  // The details that are too fine for the mesh: locks of hair, eyelids, chips in the marble
  let details = textureSample(relief, reliefSampler, in.uv).xyz * 2.0 - 1.0;
  let tilt = tangents(n, in.world, in.uv) * (details.xy * 2.0 * RELIEF);
  let occlusion = in.occlusion * saturate(1.0 + min(details.z, 0.0) * CAVITY);
  n = normalize(n - bump + n * dot(bump, n) - tilt);
  if (!front) {
    n = -n;
  }

  // Clean and polished, except in the folds
  let polish = smoothstep(0.35, 0.95, occlusion);
  let gold = mix(PATINA, GOLD, polish);
  let roughness = mix(0.55, ROUGHNESS + (waves.x - 0.5) * 0.12, polish);

  // Rougher where the normal turns within a pixel, or the highlights sparkle
  let dn1 = dpdx(n);
  let dn2 = dpdy(n);
  let variance = min(0.5 * (dot(dn1, dn1) + dot(dn2, dn2)), 0.18);
  let alpha = sqrt(saturate(pow(roughness, 4.0) + variance));

  let v = normalize(scene.camera - in.world);
  let nv = saturate(dot(n, v));
  var color = shade(n, v, scene.light - in.world, alpha, 2.0, gold);
  // The explosion leaves a light in the middle of the statue
  color += shade(n, v, -in.world, alpha, 1.0, gold) * scene.exploded;
  color *= occlusion;

  let open = saturate(pow(nv + occlusion, exp2(-16.0 * alpha - 1.0)) - 1.0 + occlusion);
  let blurred = sqrt(alpha);
  color += studio(reflect(-v, n), 0.2 + blurred) * reflectance(gold, blurred, nv) * open * open;

  // From amber in the dark to a pale yellow in the highlights
  let peak = max(max(color.r, color.g), max(color.b, 1e-4));
  color *= mix(vec3f(1.0, 0.86, 0.62), vec3f(1.0), smoothstep(0.0, 0.8, peak));
  let hue = mix(color / peak, vec3f(1.0, 0.97, 0.86), 0.85 * smoothstep(0.9, 5.0, peak));
  return vec4f(hue * (1.0 - exp(-1.3 * peak)), 1.0);
}
