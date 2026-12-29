// The solids and the lines that appear above the plaque, in millimeters. They are drawn three times:
// for the camera, upside down for their reflection in the metal, and flat for their shadow on it.

struct View {
  eye: vec3f,
  mode: f32, // CAMERA, REFLECTION or SHADOW
  right: vec3f, // from the center of the screen to its edge
  top: f32, // of the plaque
  up: vec3f,
  time: f32,
  forward: vec3f,
  unused: f32,
  light: vec3f,
  half: vec2f, // half of the plaque
}

@group(0) @binding(0) var<uniform> view: View;

const REFLECTION = 1.0;
const SHADOW = 2.0;
const NEAR = 1.0;
const FAR = 1e5;
const GOLD = vec3f(1.0, 0.6, 0.19);
const SUNLIGHT = vec3f(-0.79, -0.44, 0.42); // where the Sun is, seen from its planets

// Kinds of matter
const PLAIN = 0u;
const SUN = 1u;
const GLASS = 2u;
const RING = 3u;
const STARS = 4u;
const PLANET = 10u; // the first of nine

fn toClip(p: vec3f) -> vec4f {
  if (view.mode == SHADOW) {
    // Where the lamp throws it on the plaque
    let height = p.z - view.top;
    let ground = view.light.xy
      + (p.xy - view.light.xy) * (view.light.z - view.top) / (view.light.z - p.z);
    return vec4f(ground / view.half, saturate(1 - height / 200), 1);
  }
  var world = p;
  if (view.mode == REFLECTION) {
    world.z = 2 * view.top - p.z;
  }
  let v = world - view.eye;
  let depth = dot(v, view.forward);
  let screen = vec2f(
    dot(v, view.right) / dot(view.right, view.right),
    dot(v, view.up) / dot(view.up, view.up),
  );
  return vec4f(screen, FAR * (depth - NEAR) / (FAR - NEAR), depth);
}

// The metal sees the solids from under the plaque
fn getEye() -> vec3f {
  return select(view.eye, vec3f(view.eye.xy, 2 * view.top - view.eye.z), view.mode == REFLECTION);
}

fn hash(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}

fn noise(p: vec3f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3 - 2 * f);
  let e = vec2f(0, 1);
  return mix(
    mix(
      mix(hash(i), hash(i + e.yxx), u.x),
      mix(hash(i + e.xyx), hash(i + e.yyx), u.x),
      u.y,
    ),
    mix(
      mix(hash(i + e.xxy), hash(i + e.yxy), u.x),
      mix(hash(i + e.xyy), hash(i + e.yyy), u.x),
      u.y,
    ),
    u.z,
  );
}

fn clouds(p: vec3f) -> f32 {
  return noise(p) * 0.5 + noise(p * 2.1 + 7) * 0.27 + noise(p * 4.3 + 13) * 0.15
    + noise(p * 8.9 + 29) * 0.08;
}

// The room around: a large lamp, a weak one, and the gold below
fn studio(p: vec3f, r: vec3f, blur: f32) -> vec3f {
  let toLamp = normalize(view.light - p);
  let lamp = exp((dot(r, toLamp) - 1) / (blur * blur));
  let fill = exp((dot(r, normalize(vec3f(-toLamp.xy * 1.4, 0.35))) - 1) / (blur * blur));
  let room = mix(0.1, 0.42, smoothstep(0.0, 1.0, r.z));
  let gold = GOLD * mix(0.42, 0.15, saturate(-r.z));
  return mix(gold, vec3f(room), smoothstep(-0.15, 0.1, r.z))
    + lamp * vec3f(2.0, 1.72, 1.35) + fill * vec3f(0.2, 0.5, 0.6);
}

fn diffuse(n: vec3f, toLamp: vec3f) -> vec3f {
  let lamp = pow(saturate(dot(n, toLamp) * 0.8 + 0.2), 1.4);
  let sky = mix(GOLD * 0.2, vec3f(0.07, 0.15, 0.18), n.z * 0.5 + 0.5);
  return lamp * vec3f(1.3, 1.12, 0.9) + sky;
}

struct Vertex {
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) inside: f32,
  @location(3) bend: f32,
}

struct Instance {
  @location(4) x: vec3f,
  @location(5) y: vec3f,
  @location(6) z: vec3f,
  @location(7) origin: vec3f,
  @location(8) color: vec3f,
  @location(9) kind: f32,
  @location(10) look: vec4f, // gloss, metal, angle of the hand, glow
  @location(11) pivot: vec2f, // of the hand
}

struct SolidVaryings {
  @builtin(position) position: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) local: vec3f,
  @location(3) inside: f32,
  @location(4) @interpolate(flat) color: vec3f,
  @location(5) @interpolate(flat) kind: u32,
  @location(6) @interpolate(flat) look: vec4f,
  @location(7) ray: vec3f, // from the eye, in the space of the solid
}

@vertex
fn solidVertex(vertex: Vertex, instance: Instance) -> SolidVaryings {
  var local = vertex.position;
  if (vertex.bend > 0) {
    let angle = instance.look.z * vertex.bend;
    let arm = local.xy - instance.pivot;
    let turned = vec2f(
      arm.x * cos(angle) - arm.y * sin(angle),
      arm.x * sin(angle) + arm.y * cos(angle),
    );
    local = vec3f(instance.pivot + turned, local.z);
  }
  let world = instance.origin + instance.x * local.x + instance.y * local.y + instance.z * local.z;
  let normal = instance.x * vertex.normal.x / dot(instance.x, instance.x)
    + instance.y * vertex.normal.y / dot(instance.y, instance.y)
    + instance.z * vertex.normal.z / dot(instance.z, instance.z);
  let ray = world - getEye();
  return SolidVaryings(
    toClip(world),
    world,
    normal,
    vertex.position,
    vertex.inside,
    instance.color,
    u32(instance.kind),
    instance.look,
    vec3f(
      dot(ray, instance.x) / dot(instance.x, instance.x),
      dot(ray, instance.y) / dot(instance.y, instance.y),
      dot(ray, instance.z) / dot(instance.z, instance.z),
    ),
  );
}

// p is on a sphere of radius 1, z towards the north
fn planet(index: u32, p: vec3f) -> vec3f {
  let warp = clouds(p * 3 + 5) - 0.5;
  let bands = p.z + warp * 0.08;
  switch index {
    case 0u: { // Mercury
      let craters = smoothstep(0.55, 0.75, noise(p * 9)) * 0.3;
      return vec3f(0.42, 0.38, 0.35) * (0.6 + clouds(p * 5) * 0.8 - craters);
    }
    case 1u: { // Venus
      let swirl = clouds(vec3f(p.xy * 2 + warp * 2, p.z * 5));
      return mix(vec3f(0.75, 0.48, 0.2), vec3f(0.95, 0.82, 0.55), swirl);
    }
    case 2u: { // Earth
      let land = smoothstep(0.5, 0.54, clouds(p * 2.1 + 3.7));
      let soil = mix(vec3f(0.07, 0.2, 0.05), vec3f(0.4, 0.29, 0.13), noise(p * 5));
      let surface = mix(vec3f(0.015, 0.07, 0.25), soil, land);
      let ice = smoothstep(0.82, 0.88, abs(p.z) + warp * 0.2);
      let cover = smoothstep(0.52, 0.7, clouds(vec3f(p.xy * 3, p.z * 5) + 20));
      return mix(surface, vec3f(0.85), max(ice, cover * 0.85));
    }
    case 3u: { // Mars
      let dark = smoothstep(0.45, 0.65, clouds(p * 2.6 + 11));
      let surface = mix(vec3f(0.6, 0.22, 0.08), vec3f(0.25, 0.09, 0.05), dark);
      return mix(surface, vec3f(0.85), smoothstep(0.9, 0.93, abs(p.z) + warp * 0.1));
    }
    case 4u: { // Jupiter
      let stripes = sin(bands * 21) * 0.5 + 0.5;
      var color = mix(vec3f(0.8, 0.68, 0.52), vec3f(0.45, 0.22, 0.11), stripes * stripes);
      color = mix(color, vec3f(0.85, 0.78, 0.68), noise(vec3f(p.xy * 6, p.z * 26)) * 0.5);
      let spot = length(vec2f(atan2(p.y, p.x), (p.z + 0.36) * 1.9));
      return mix(vec3f(0.6, 0.13, 0.05), color, smoothstep(0.2, 0.34, spot));
    }
    case 5u: { // Saturn
      let stripes = sin(bands * 26) * 0.5 + 0.5;
      return mix(vec3f(0.85, 0.7, 0.43), vec3f(0.62, 0.46, 0.25), stripes * 0.7);
    }
    case 6u: { // Uranus
      return mix(vec3f(0.35, 0.68, 0.72), vec3f(0.5, 0.8, 0.8), abs(p.z));
    }
    case 7u: { // Neptune
      let streaks = smoothstep(0.62, 0.8, noise(vec3f(p.xy * 3, p.z * 18)));
      return mix(vec3f(0.06, 0.16, 0.6), vec3f(0.6, 0.7, 0.9), streaks * 0.5);
    }
    default: { // Pluto
      return mix(vec3f(0.33, 0.2, 0.13), vec3f(0.75, 0.66, 0.54), smoothstep(0.4, 0.6, clouds(p * 2)));
    }
  }
}

// Colors are halved, for the texture to hold lights brighter than white
fn encode(color: vec3f, alpha: f32) -> vec4f {
  return vec4f(color * 0.5, alpha);
}

struct Solid {
  @location(0) color: vec4f,
  @builtin(sample_mask) mask: u32, // smooths the outline of the figures
}

@fragment
fn solidFragment(in: SolidVaryings) -> Solid {
  let cover = saturate((in.inside - 0.5) / max(fwidth(in.inside), 1e-4) + 0.5);
  if (cover == 0) {
    discard;
  }
  let pixel = max(fwidth(in.local.x), fwidth(in.local.y));
  return Solid(shade(in, pixel), (1u << u32(round(cover * 4))) - 1);
}

// One star in some of the cells of a plane
fn starsAt(p: vec2f, cell: f32, pixel: f32, seed: f32) -> vec3f {
  let id = floor(p / cell);
  let luck = hash(vec3f(id, seed));
  if (luck > 0.6) {
    return vec3f(0);
  }
  let shift = vec2f(hash(vec3f(id, seed + 3)), hash(vec3f(id, seed + 7)));
  let away = distance(p, (id + 0.2 + 0.6 * shift) * cell);
  let bright = pow(hash(vec3f(id, seed + 11)), 5.0);
  // At least a pixel wide, and weaker instead of smaller
  let radius = cell * (0.022 + 0.05 * bright);
  let width = max(radius, pixel * 0.8);
  let power = (0.5 + 2.6 * bright) * radius * radius / (width * width);
  let twinkle = 0.8 + 0.2 * sin(view.time * (1 + luck * 4) + luck * 90);
  let color = mix(vec3f(1, 0.72, 0.42), vec3f(0.65, 0.85, 1), hash(vec3f(id, seed + 17)));
  let core = exp(-away * away / (width * width));
  let halo = exp(-away * away / (width * width * 9)) * 0.12;
  return color * (core + halo) * power * twinkle;
}

// A window on a deep sky, which slides behind the outline when the camera moves
fn deepSky(in: SolidVaryings, pixel: f32) -> vec3f {
  let slope = in.ray.xy / max(abs(in.ray.z), length(in.ray) * 0.25);
  let far = in.local.xy + slope * 420;
  let seed = in.color.x; // no two figures have the same sky
  let q = vec3f(far * 0.0042, seed + view.time * 0.012);
  let warp = clouds(q * 0.8 + 3) - 0.5;
  let gas = smoothstep(0.36, 0.7, clouds(q + warp * 2.2));
  let dust = smoothstep(0.42, 0.68, clouds(q * 1.9 + warp * 3 + 31));
  let tint = smoothstep(0.35, 0.65, noise(q * 0.7 + 17));
  var color = vec3f(0.012, 0.02, 0.07);
  color += gas * mix(vec3f(0.25, 0.045, 0.3), vec3f(0.015, 0.24, 0.42), tint);
  color += gas * gas * mix(vec3f(0.3, 0.08, 0.16), vec3f(0.04, 0.16, 0.14), tint);
  color *= 1 - dust * 0.72;
  for (var i = 0; i < 6; i++) {
    let depth = 60 + f32(i * i) * 90;
    color += starsAt(in.local.xy + slope * depth, 66 - f32(i) * 9, pixel, f32(i) * 23 + seed);
  }
  return color;
}

fn shade(in: SolidVaryings, pixel: f32) -> vec4f {
  let ray = normalize(in.world - getEye());
  var n = normalize(in.normal);
  n = select(n, -n, dot(n, ray) > 0);
  let facing = saturate(-dot(n, ray));
  let rim = pow(1 - facing, 4.0);
  let r = reflect(ray, n);

  if (in.kind == SUN) {
    let grains = clouds(in.local * 5 + vec3f(0, 0, view.time * 0.25));
    let color = mix(vec3f(1.5, 0.5, 0.06), vec3f(2.0, 1.55, 0.75), grains * 0.7 + facing * 0.4);
    return encode(color * (0.55 + 0.5 * facing), 1);
  }
  if (in.kind == STARS) {
    // Light runs along the outline
    let edge = saturate(1 - abs(in.local.z) / 20);
    let glow = pow(edge, 3.0) * vec3f(1.5, 0.85, 0.3) + edge * vec3f(0.22, 0.12, 0.05);
    return encode(deepSky(in, pixel) + glow, 1);
  }
  if (in.kind == GLASS) {
    let edge = pow(1 - facing, 2.2);
    let shine = studio(in.world, r, 0.16) * (0.04 + 0.5 * rim);
    let alpha = saturate(edge * 0.55 + 0.05) * in.look.w;
    return encode(in.color * alpha + shine * in.look.w, alpha * 0.6);
  }
  let toLamp = select(normalize(view.light - in.world), SUNLIGHT, in.kind >= PLANET);
  if (in.kind == RING) {
    let radius = length(in.local.xy);
    let u = (radius - 1.25) / 0.95;
    let grooves = 0.6 + 0.4 * noise(vec3f(u * 34, 0, 0));
    let gap = 1 - smoothstep(0.03, 0.045, abs(u - 0.66));
    let edges = smoothstep(0.0, 0.05, u) * (1 - smoothstep(0.95, 1.0, u));
    let alpha = grooves * edges * (1 - gap * 0.85) * 0.92;
    return encode(vec3f(0.95, 0.8, 0.56) * (0.45 + 0.55 * grooves) * alpha, alpha);
  }

  var color = in.color;
  var gloss = in.look.x;
  let metal = in.look.y;
  if (in.kind >= PLANET) {
    color = planet(in.kind - PLANET, normalize(in.local));
    gloss = select(0.0, 0.35, in.kind == PLANET + 2);
  }
  let fresnel = mix(0.04, 1.0, rim);
  let mirror = studio(in.world, r, mix(0.5, 0.12, gloss));
  let matte = color * diffuse(n, toLamp) + mirror * fresnel * gloss;
  var lit = mix(matte, mix(color, vec3f(1), rim) * mirror, metal);
  if (in.kind >= PLANET) {
    // Airbrushed: deep colors, a soft night and a thin air on the side of the Sun
    let grey = dot(color, vec3f(0.3, 0.5, 0.2));
    let deep = max(mix(vec3f(grey), color, 1.3), vec3f(0));
    let day = smoothstep(-0.25, 0.95, dot(n, SUNLIGHT));
    let air = select(vec3f(1.0, 0.55, 0.25) * 0.5, vec3f(0.2, 0.6, 0.9), in.kind == PLANET + 2);
    lit = deep * (day * vec3f(1.75, 1.55, 1.3) + vec3f(0.03, 0.06, 0.075)) + mirror * fresnel * gloss;
    lit += air * pow(1 - facing, 2.6) * (0.12 + day);
  }
  return encode(lit + in.color * in.look.w, 1);
}

// How high the solids are above the metal, for the blur of the shadow
@fragment
fn shadowFragment(in: SolidVaryings) -> @location(0) vec4f {
  if (in.inside < 0.5) {
    discard;
  }
  return vec4f(1, saturate((in.world.z - view.top) / 100), 0, 1);
}

// Lines that face the camera, sharp, or with a soft light around

struct Line {
  @location(0) a: vec3f,
  @location(1) b: vec3f,
  @location(2) radius: f32,
  @location(3) color: vec3f,
  @location(4) alpha: f32,
  @location(5) soft: f32,
}

struct LineVaryings {
  @builtin(position) position: vec4f,
  @location(0) point: vec2f, // from the start of the line, in radii
  @location(1) @interpolate(flat) length: f32,
  @location(2) @interpolate(flat) color: vec3f,
  @location(3) @interpolate(flat) alpha: f32,
  @location(4) @interpolate(flat) soft: f32,
}

@vertex
fn lineVertex(@builtin(vertex_index) index: u32, line: Line) -> LineVaryings {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u) * 2 - 1);
  let toEye = normalize(getEye() - (line.a + line.b) / 2);
  // As seen from the eye, for a line that points at it to stay round
  var span = line.b - line.a;
  span -= toEye * dot(span, toEye);
  let size = length(span);
  let other = normalize(cross(toEye, vec3f(0.31, 0.2, 0.93)));
  let along = select(other, span / max(size, 1e-6), size > 1e-4);
  let across = cross(toEye, along);
  let end = select(-1.0, 1.0, corner.x > 0);
  let world = mix(line.a, line.b, corner.x)
    + (along * end + across * corner.y) * line.radius * 1.05;
  let point = vec2f(corner.x * size / line.radius + end * 1.05, corner.y * 1.05);
  return LineVaryings(
    toClip(world),
    point,
    size / line.radius,
    line.color,
    line.alpha,
    line.soft,
  );
}

@fragment
fn lineFragment(in: LineVaryings) -> @location(0) vec4f {
  let edge = max(fwidth(in.point.y), 1e-4);
  let away = length(in.point - vec2f(clamp(in.point.x, 0.0, in.length), 0));
  if (in.soft > 0) {
    let glow = pow(saturate(1 - away), 2.6) * in.alpha;
    return encode(in.color * glow, 0);
  }
  let cover = saturate((1 - away) / edge) * in.alpha;
  return encode(in.color * cover, cover);
}
