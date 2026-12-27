// What all the shaders share: the scene, how rays travel in it, and what its surfaces look like.
// Lengths are in centimetres. The table is the plane y = 0.

struct Part {
  to_world: mat4x4f,
  to_local: mat4x4f,
  ball: vec4f, // around the part, in the scene, with its radius
  root: vec4u, // where its tree starts
}

struct Scene {
  camera: mat4x4f,
  eye: vec3f,
  time: f32,
  parts: array<Part, PARTS>, // the body of the bowl, then its shards
  frame: u32,
  stride: u32, // one row of the light maps out of this many is lit in a frame
  history: f32, // how many frames the light is averaged on
  focus: f32, // distance from the eye
}

struct Node {
  low: vec3f,
  first: u32,
  high: vec3f,
  count: u32,
}

struct Triangle {
  a: vec3f,
  ia: u32,
  e: vec3f,
  ib: u32,
  f: vec3f,
  ic: u32,
}

struct Vertex {
  position: vec3f,
  u: f32,
  normal: vec3f,
  v: f32,
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<storage, read> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> triangles: array<Triangle>;
@group(0) @binding(3) var<storage, read> vertices: array<Vertex>;
@group(0) @binding(4) var smooth_sampler: sampler;
@group(0) @binding(5) var inside_ink: texture_2d<f32>;
@group(0) @binding(6) var outside_ink: texture_2d<f32>;
@group(0) @binding(7) var crack_map: texture_2d<f32>; // distance to the closest seam, in centimetres, and place in the gold map
@group(0) @binding(8) var gold_map: texture_2d<f32>; // along all the seams: how much gold there is, and if the pieces are together
@group(0) @binding(9) var light_map: texture_2d_array<f32>; // inside, outside, edges, and the table

const PARTS = 7;
const PI = 3.14159265;
const NOTHING = 0xffffffffu;
const FAR = 1e6;
const INSIDE = 0u;
const OUTSIDE = 1u;
const EDGE = 2u;
const TABLE = 3u;
const TABLE_SIZE = 96.0;
const ARC = 10.2;
const FOOT = 0.277; // where the foot of the bowl starts to go up, on the disk

// Rays

struct Hit {
  t: f32,
  triangle: u32,
  part: u32,
  bary: vec2f,
}

fn distance_squared(a: vec3f, b: vec3f) -> f32 {
  return dot(a - b, a - b);
}

fn box_distance(node: Node, origin: vec3f, inverse: vec3f, far: f32) -> f32 {
  let a = (node.low - origin) * inverse;
  let b = (node.high - origin) * inverse;
  let low = min(a, b);
  let high = max(a, b);
  let near = max(max(low.x, low.y), max(low.z, 0.0));
  return select(FAR, near, near <= min(min(high.x, high.y), min(high.z, far)));
}

// The porcelain that a ray meets first, or any of it when `is_shadow`
fn trace(origin: vec3f, direction: vec3f, far: f32, is_shadow: bool) -> Hit {
  var hit = Hit(far, NOTHING, 0u, vec2f(0.0));
  var stack: array<u32, 32>;
  for (var part = 0u; part < u32(PARTS); part++) {
    // Far from most of the parts
    let ball = scene.parts[part].ball;
    let to = ball.xyz - origin;
    let along = max(dot(to, direction), 0.0);
    if (distance_squared(to, direction * along) > ball.w * ball.w) { continue; }
    let o = (scene.parts[part].to_local * vec4f(origin, 1.0)).xyz;
    var d = (scene.parts[part].to_local * vec4f(direction, 0.0)).xyz;
    d = select(d, vec3f(1e-7), abs(d) < vec3f(1e-7));
    let inverse = 1.0 / d;
    var index = scene.parts[part].root.x;
    if (box_distance(nodes[index], o, inverse, hit.t) == FAR) { continue; }
    var size = 0;
    loop {
      let node = nodes[index];
      if (node.count > 0u) {
        for (var i = node.first; i < node.first + node.count; i++) {
          let tri = triangles[i];
          let p = cross(d, tri.f);
          let det = dot(tri.e, p);
          let s = (o - tri.a) / det;
          let u = dot(s, p);
          let q = cross(s, tri.e);
          let v = dot(d, q);
          let t = dot(tri.f, q);
          if (u >= 0.0 && v >= 0.0 && u + v <= 1.0 && t > 0.0 && t < hit.t) {
            hit = Hit(t, i, part, vec2f(u, v));
            if (is_shadow) { return hit; }
          }
        }
      } else {
        let a = box_distance(nodes[node.first], o, inverse, hit.t);
        let b = box_distance(nodes[node.first + 1u], o, inverse, hit.t);
        if (min(a, b) < FAR) {
          let is_a = a <= b;
          if (max(a, b) < FAR) {
            stack[size] = node.first + select(0u, 1u, is_a);
            size++;
          }
          index = node.first + select(1u, 0u, is_a);
          continue;
        }
      }
      if (size == 0) { break; }
      size--;
      index = stack[size];
    }
  }
  return hit;
}

// Lights: a paper window on the left, and a lamp

struct Panel {
  center: vec3f,
  right: vec3f, // half of it, with its length
  up: vec3f,
  color: vec3f,
}

const PANELS = 2u;

fn get_panel(index: u32) -> Panel {
  if (index == 0u) {
    return Panel(vec3f(-58.0, 47.0, -30.0), vec3f(-18.0, 0.0, 34.0), vec3f(0.0, 34.0, 0.0), vec3f(6.4, 6.9, 7.6));
  }
  return Panel(vec3f(52.0, 34.0, 8.0), vec3f(3.0, 0.0, -7.0), vec3f(0.0, 20.0, 0.0), vec3f(13.0, 8.2, 4.4));
}

// The window is made of paper on a frame of wood
fn get_pattern(index: u32, place: vec2f, soft: f32) -> f32 {
  let edge = 1.0 - smoothstep(vec2f(1.0 - soft), vec2f(1.0 + soft), abs(place));
  var light = edge.x * edge.y;
  if (index == 0u) {
    let cell = fract((place * 0.5 + 0.5) * vec2f(4.0, 5.0) + 0.5) - 0.5;
    let bar = smoothstep(vec2f(0.028) - soft * 1.5, vec2f(0.04) + soft * 2.5, abs(cell));
    light *= mix(0.12, 1.0, bar.x * bar.y);
    light *= 0.86 + 0.14 * place.y;
  } else {
    light *= exp(-1.2 * dot(place, place));
  }
  return light;
}

// The dark room around
fn get_room(direction: vec3f) -> vec3f {
  let up = direction.y * 0.5 + 0.5;
  let warm = mix(vec3f(0.035, 0.028, 0.022), vec3f(0.17, 0.155, 0.14), smoothstep(0.35, 1.0, up));
  let side = max(dot(direction, normalize(vec3f(-0.8, 0.35, -0.45))), 0.0);
  return warm + vec3f(0.22, 0.25, 0.29) * side * side * side;
}

// What comes from the room in a direction. `rough` spreads it, for the surfaces that are not smooth.
fn get_light(origin: vec3f, direction: vec3f, rough: f32) -> vec3f {
  var light = get_room(direction);
  for (var i = 0u; i < PANELS; i++) {
    let panel = get_panel(i);
    let normal = normalize(cross(panel.right, panel.up));
    let slope = dot(direction, normal);
    let t = dot(panel.center - origin, normal) / slope;
    if (t <= 0.0) { continue; }
    let place = origin + direction * t - panel.center;
    let uv = vec2f(dot(place, panel.right) / dot(panel.right, panel.right), dot(place, panel.up) / dot(panel.up, panel.up));
    let soft = 0.004 + rough * t / length(panel.up);
    light += panel.color * get_pattern(i, uv, soft) / (1.0 + soft * soft * 2.0);
  }
  return light;
}

// Noise

fn hash(p: vec2f) -> vec2f {
  let q = vec3f(dot(p, vec2f(127.1, 311.7)), dot(p, vec2f(269.5, 183.3)), 0.0);
  return fract(sin(q.xy) * 43758.5453);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(hash(i).x, hash(i + vec2f(1.0, 0.0)).x, u.x);
  let b = mix(hash(i + vec2f(0.0, 1.0)).x, hash(i + 1.0).x, u.x);
  return mix(a, b, u.y) * 2.0 - 1.0;
}

fn fractal(p: vec2f) -> f32 {
  return (noise(p) + 0.5 * noise(p * 2.03 + 7.1) + 0.25 * noise(p * 4.1 + 3.7) + 0.125 * noise(p * 8.3 + 1.3)) / 1.875;
}

// Materials

const BLUE = vec3f(2.2, 1.5, 0.88); // what cobalt takes from the light
const RIM = 0.957; // where the brown edge starts, on the disk

// How blurred the drawings are read: 0 is every detail. The picture sets it, other rays need no detail.
var<private> detail: f32 = 2.5;

// The colour of the porcelain, without its shine, at a place of the disk
fn get_color(layer: u32, uv: vec2f) -> vec3f {
  if (layer == EDGE) { return vec3f(0.80, 0.785, 0.765); }
  let disk = uv * 2.0 - 1.0;
  let r = length(disk);
  var color: vec3f;
  if (layer == INSIDE) {
    let ink = textureSampleLevel(inside_ink, smooth_sampler, uv, detail).r * 1.2;
    color = vec3f(0.835, 0.825, 0.785) * exp(-BLUE * ink * 2.1);
  } else {
    let ink = textureSampleLevel(outside_ink, smooth_sampler, uv, detail).r * 1.2;
    color = vec3f(0.80, 0.785, 0.76) * exp(-BLUE * ink * 2.0);
  }
  let brown = smoothstep(-0.004, 0.004, r - RIM - 0.003 * noise(disk * 40.0));
  let streak = 0.75 + 0.5 * noise(vec2f(atan2(disk.y, disk.x) * 90.0, r * 160.0));
  return mix(color, vec3f(0.105, 0.058, 0.03) * streak, brown);
}

// The closest seam: how far it is, how much gold is on it, and if its pieces are together
fn get_seam(uv: vec2f) -> vec3f {
  let distance = textureSampleLevel(crack_map, smooth_sampler, uv, 0.0).r;
  // Not mixed: next to each other, two points can be on two seams
  let size = vec2f(textureDimensions(crack_map));
  let along = textureLoad(crack_map, vec2u(clamp(uv * size, vec2f(0.0), size - 1.0)), 0).g;
  return vec3f(distance, textureSampleLevel(gold_map, smooth_sampler, vec2f(along, 0.5), 0.0).rg);
}

// Gold is laid along the seams: how much there is, and how high, in centimetres
fn get_gold(uv: vec2f) -> vec2f {
  let seam = get_seam(uv);
  let amount = seam.y;
  if (amount < 0.01) { return vec2f(0.0); }
  let place = uv * 2.0 * ARC;
  let width = (0.125 + 0.028 * noise(place * 3.4) + 0.01 * noise(place * 10.0 + 5.0)) * smoothstep(0.0, 0.8, amount);
  let x = seam.x / max(width, 1e-4);
  return vec2f(smoothstep(1.06, 0.94, x), 0.045 * sqrt(max(1.0 - x * x, 0.0)) * amount);
}

fn get_table_color(place: vec2f) -> vec3f {
  let grain = fractal(vec2f(place.x * 0.12 + 2.0, place.y * 1.6) + fractal(place * vec2f(0.03, 0.12)) * 2.2);
  let fine = noise(vec2f(place.x * 0.9, place.y * 22.0));
  return vec3f(0.105, 0.066, 0.042) * (1.0 + 0.55 * grain + 0.16 * fine);
}

fn table_uv(place: vec2f) -> vec2f {
  return place / TABLE_SIZE + 0.5;
}

// Light on a surface, over pi
fn get_irradiance(layer: u32, uv: vec2f) -> vec3f {
  var place = uv;
  if (layer == OUTSIDE) {
    // It is dark right under the foot: stay on the lit side of its corner, that is thinner than a point of the map
    let disk = uv * 2.0 - 1.0;
    let r = length(disk);
    if (r > 0.258 && r < FOOT) { place = disk * (FOOT / r) * 0.5 + 0.5; }
  }
  // Each side of a seam is a strip, one above the other
  if (layer == EDGE) {
    let strip = floor(uv.y * 0.5);
    place = vec2f(uv.x, (4.0 + (uv.y - strip * 2.0) * 8.0 + strip * 16.0) / f32(textureDimensions(light_map).y));
  }
  return textureSampleLevel(light_map, smooth_sampler, place, layer, 0.0).rgb;
}

// Thin porcelain lets some light through, a bit redder
fn get_porcelain_light(layer: u32, uv: vec2f) -> vec3f {
  let light = get_irradiance(layer, uv);
  if (layer == EDGE) { return light; }
  return light + get_irradiance(1u - layer, uv) * vec3f(0.085, 0.06, 0.042);
}

struct Surface {
  position: vec3f,
  normal: vec3f,
  uv: vec2f,
  layer: u32,
}

fn get_surface(hit: Hit) -> Surface {
  let tri = triangles[hit.triangle];
  let a = vertices[tri.ia & 0xffffffu];
  let b = vertices[tri.ib];
  let c = vertices[tri.ic];
  let w = 1.0 - hit.bary.x - hit.bary.y;
  let normal = a.normal * w + b.normal * hit.bary.x + c.normal * hit.bary.y;
  let part = scene.parts[hit.part];
  return Surface(
    (part.to_world * vec4f(tri.a + tri.e * hit.bary.x + tri.f * hit.bary.y, 1.0)).xyz,
    normalize((part.to_world * vec4f(normal, 0.0)).xyz),
    vec2f(a.u, a.v) * w + vec2f(b.u, b.v) * hit.bary.x + vec2f(c.u, c.v) * hit.bary.y,
    tri.ia >> 24u,
  );
}

// The light that a ray brings back, from matte surfaces. The window and the lamp only count `with_panels`.
fn look(origin: vec3f, direction: vec3f, rough: f32, with_panels: bool) -> vec3f {
  let table = select(FAR, -origin.y / direction.y, direction.y < -1e-5);
  let hit = trace(origin, direction, min(table, FAR), false);
  if (hit.triangle != NOTHING) {
    let surface = get_surface(hit);
    var color = get_color(surface.layer, surface.uv);
    if (surface.layer != EDGE) { color = mix(color, vec3f(0.75, 0.48, 0.16), get_gold(surface.uv).x); }
    var light = color * get_porcelain_light(surface.layer, surface.uv);
    // Its own shine, without a third ray
    if (with_panels && surface.layer != EDGE) {
      let bounce = reflect(direction, surface.normal);
      let fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(bounce, surface.normal), 0.0), 5.0);
      light += fresnel * get_light(surface.position, bounce, rough + 0.02) * step(0.0, bounce.y);
    }
    return light;
  }
  if (table < FAR) {
    let place = origin.xz + direction.xz * table;
    let far = smoothstep(TABLE_SIZE * 0.5, TABLE_SIZE * 0.3, length(place));
    return get_table_color(place) * get_irradiance(TABLE, table_uv(place)) * mix(0.3, 1.0, far);
  }
  if (with_panels) { return get_light(origin, direction, rough); }
  return get_room(direction);
}
