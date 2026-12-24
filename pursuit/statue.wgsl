// Gold lit by a point light, the same maths as three.js' MeshStandardMaterial in 2019.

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

struct Varyings {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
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

@vertex
fn vertex(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) id: f32,
) -> Varyings {
  let shard = shards[u32(id)];
  let pivot = pivots[u32(id)].xyz;
  let local = tumble(position - pivot, shard.angle) + pivot + shard.offset;
  let world = rotateY(local, scene.angle) * scene.scale + scene.position;

  var out: Varyings;
  out.clip = scene.viewProjection * vec4f(world, 1.0);
  out.world = world;
  out.normal = rotateY(tumble(normal, shard.angle), scene.angle);
  return out;
}

const PI = 3.141592653589793;
const GOLD = vec3f(1.0, 0.766, 0.336);
const ROUGHNESS = 0.25;
const INTENSITY = 20.0;
const REACH = 100.0;

fn shade(n: vec3f, v: vec3f, toLight: vec3f, alpha: f32, decay: f32) -> vec3f {
  let l = normalize(toLight);
  let h = normalize(l + v);
  let nl = saturate(dot(n, l));
  let nv = saturate(dot(n, v));
  let nh = saturate(dot(n, h));
  let lh = saturate(dot(l, h));

  let a2 = alpha * alpha;
  let fresnel = mix(GOLD, vec3f(1.0), exp2((-5.55473 * lh - 6.98316) * lh));
  let visibility = 0.5 / max(
    nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl),
    1e-6,
  );
  let d = nh * nh * (a2 - 1.0) + 1.0;
  let distribution = a2 / (PI * d * d);

  let falloff = pow(saturate(1.0 - length(toLight) / REACH), decay);
  return fresnel * visibility * distribution * nl * falloff * INTENSITY * PI;
}

@fragment
fn fragment(in: Varyings, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  var n = normalize(in.normal);
  if (!front) {
    n = -n;
  }

  // Rougher where the normal turns within a pixel, or the highlights sparkle
  let dn1 = dpdx(n);
  let dn2 = dpdy(n);
  let variance = min(0.5 * (dot(dn1, dn1) + dot(dn2, dn2)), 0.18);
  let alpha = sqrt(saturate(pow(ROUGHNESS, 4.0) + variance));

  let v = normalize(scene.camera - in.world);
  var color = shade(n, v, scene.light - in.world, alpha, 2.0);
  // The explosion leaves a light in the middle of the statue
  color += shade(n, v, -in.world, alpha, 1.0) * scene.exploded;
  return vec4f(min(color, vec3f(1.0)), 1.0);
}
