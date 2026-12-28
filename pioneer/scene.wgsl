// The plaque on a red cloth, in millimeters. The cloth is z = 0.

struct Scene {
  eye: vec3f,
  pixel: f32, // the size of a pixel, one millimeter away
  right: vec3f, // from the center of the screen to its edge
  dim: f32, // from 0 to 1, when the lamp leaves the light to what is above the plaque
  up: vec3f,
  height: f32, // of the center of the plaque
  forward: vec3f,
  angle: f32, // of the flip
  light: vec3f, // the center of the lamp
  range: f32, // of the map of grooves
  half: vec3f, // half of the plaque
  corner: f32,
  hole: vec3f, // center of the top right one, then radius
  bottom: f32, // y of the other two, which are slots
  size: vec2f, // of the screen
  slot: vec2f, // radius, then half of the length of its sides
  shifts: vec4f, // of the two painted skies, in heights of the screen
  blend: f32, // from the first to the second
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var linear: sampler;
@group(0) @binding(2) var grooves: texture_2d_array<f32>;
@group(0) @binding(3) var fresh: texture_2d_array<f32>;
@group(0) @binding(4) var stage: texture_2d<f32>; // what is above the plaque, see viz.wgsl
@group(0) @binding(5) var mirrored: texture_2d<f32>; // the same upside down
@group(0) @binding(6) var shadows: texture_2d<f32>; // of it, on the plaque, and from how high
@group(0) @binding(7) var skies: texture_2d_array<f32>; // see backdrop.wgsl
@group(0) @binding(8) var tiled: sampler;

const GOLD = vec3f(1.0, 0.6, 0.19);
const ALUMINIUM = vec3f(0.95, 0.94, 0.92);
const INK = vec3f(0.012, 0.009, 0.007);
const NIGHT = vec3f(0.075, 0.055, 0.045); // what the metal sees of the painted sky
const SKY = vec2f(2.8, 1.6); // size of the paintings, in heights of the screen
const CLOTH = vec3f(0.46, 0.0, 0.004);
const BEVEL = 0.32; // mm
const LAMP = vec2f(120, 60); // half of its size
const NONE = 1e9;

fn hash(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3 - 2 * f);
  return mix(
    mix(hash(i), hash(i + vec2f(1, 0)), u.x),
    mix(hash(i + vec2f(0, 1)), hash(i + vec2f(1, 1)), u.x),
    u.y,
  ) - 0.5;
}

// Details smaller than a pixel would sparkle
fn detail(size: f32, footprint: f32) -> f32 {
  return 1 - smoothstep(0.35, 1.0, footprint / size);
}

// Distance to the outline of the plaque, negative inside of the metal.
fn outline(p: vec2f) -> f32 {
  let q = abs(p) - scene.half.xy + scene.corner;
  let plate = length(max(q, vec2f(0))) + min(max(q.x, q.y), 0) - scene.corner;
  let x = abs(p.x) - scene.hole.x;
  let slot = vec2f(x, max(abs(p.y - scene.bottom) - scene.slot.y, 0));
  let hole = scene.hole.z - length(vec2f(x, p.y - scene.hole.y));
  return max(plate, max(hole, scene.slot.x - length(slot)));
}

fn outward(p: vec2f) -> vec2f {
  let e = vec2f(0.02, 0);
  return normalize(vec2f(
    outline(p + e.xy) - outline(p - e.xy),
    outline(p + e.yx) - outline(p - e.yx),
  ) + 1e-6);
}

fn turn(v: vec3f, angle: f32) -> vec3f {
  let c = cos(angle);
  let s = sin(angle);
  return vec3f(c * v.x + s * v.z, v.y, c * v.z - s * v.x);
}

fn toPlaque(p: vec3f) -> vec3f {
  return turn(p - vec3f(0, 0, scene.height), -scene.angle);
}

// A large soft lamp above the table, and a weak one opposite. Close enough for its reflection to
// slide along the metal.
fn studio(p: vec3f, r: vec3f, blur: f32) -> vec3f {
  let horizon = smoothstep(-0.12, 0.12, r.z);
  let red = CLOTH * (0.1 + 0.2 * saturate(-r.z)) + 0.035 + 0.05 * saturate(1 + r.z);
  let cloth = mix(red, NIGHT, scene.dim);
  if (r.z < 0.02) {
    return mix(cloth, vec3f(0.13), horizon);
  }
  let at = p.xy + r.xy * (scene.light.z - p.z) / r.z;
  let toLamp = max(abs(at - scene.light.xy) - LAMP, vec2f(0));
  let toFill = max(abs(at + scene.light.xy * 1.1) - LAMP, vec2f(0));
  let lamp = exp(-dot(toLamp, toLamp) / (blur * blur));
  let fill = exp(-dot(toFill, toFill) / (blur * blur));
  let room = 0.13 + 0.12 * r.y * r.y + 0.12 * scene.dim;
  let light = room * mix(vec3f(1), vec3f(1.12, 1.0, 0.92), scene.dim)
    + lamp * vec3f(1.12, 1.04, 0.92) + fill * vec3f(0.12, 0.11, 0.12);
  return mix(cloth, light, horizon);
}

struct Hit {
  distance: f32,
  local: vec3f,
  side: bool, // on the thickness of the metal
}

fn hitPlaque(eye: vec3f, ray: vec3f) -> Hit {
  let o = toPlaque(eye);
  let d = turn(ray, -scene.angle);
  let slope = select(d.z, 1e-5, abs(d.z) < 1e-5);
  let enter = (-sign(slope) * scene.half.z - o.z) / slope;
  let leave = (sign(slope) * scene.half.z - o.z) / slope;
  var t = max(enter, 0.0);
  let travel = max(length(d.xy), 1e-4);
  for (var i = 0; i < 40; i++) {
    let p = o + d * t;
    let gap = outline(p.xy);
    if (gap < 0.004) {
      return Hit(t, p, i > 0);
    }
    t += gap / travel;
    if (t > leave) {
      break;
    }
  }
  return Hit(NONE, vec3f(0), false);
}

fn shadeSide(world: vec3f, ray: vec3f, local: vec3f) -> vec3f {
  let normal = turn(vec3f(outward(local.xy), 0), scene.angle);
  let r = reflect(ray, normal);
  return GOLD * studio(world, normalize(r + vec3f(0, 0, 0.15)), 220) * 0.55;
}

fn depthAt(uv: vec2f, layer: u32) -> f32 {
  return (textureSampleLevel(grooves, linear, uv, layer, 0).r - 0.5) * scene.range;
}

const TAPS = 16;
const GOLDEN_ANGLE = 2.39996;

// The shadow of what is above the front, softer from higher
fn shadowAt(p: vec2f, start: f32) -> f32 {
  let uv = p / scene.half.xy * vec2f(0.5, -0.5) + 0.5;
  var found = vec2f(0);
  for (var i = 0; i < TAPS; i++) {
    let angle = f32(i) * GOLDEN_ANGLE + start;
    let offset = vec2f(cos(angle), sin(angle)) * sqrt((f32(i) + 0.5) / f32(TAPS)) * 9;
    found += textureSampleLevel(shadows, linear, uv + offset / scene.half.xy / 2, 0).rg;
  }
  if (found.x == 0) {
    return 0;
  }
  let radius = 0.5 + found.y / found.x * 14;
  var dark = 0.0;
  for (var i = 0; i < TAPS; i++) {
    let angle = f32(i) * GOLDEN_ANGLE + start;
    let offset = vec2f(cos(angle), sin(angle)) * sqrt((f32(i) + 0.5) / f32(TAPS)) * radius;
    dark += textureSampleLevel(shadows, linear, uv + offset / scene.half.xy / 2, 0).r;
  }
  return dark / f32(TAPS);
}

// What the metal reflects, spread across the scratches
fn mirrorAt(screen: vec2f, start: f32) -> vec4f {
  var sum = vec4f(0);
  for (var i = 0; i < TAPS; i++) {
    let along = (f32(i) + start) / f32(TAPS) * 2 - 1;
    let offset = vec2f(sin(f32(i) * 2.4 + start * 6.28) * 0.005, along * 0.03);
    sum += textureSampleLevel(mirrored, linear, screen + offset, 0) * (1 - along * along);
  }
  return sum / (f32(TAPS) * 0.667) * vec4f(2, 2, 2, 1);
}

fn shadeFace(world: vec3f, ray: vec3f, local: vec3f, footprint: f32, position: vec2f) -> vec3f {
  let back = local.z < 0;
  let facing = select(1.0, -1.0, back);
  let p = vec2f(local.x * facing, local.y); // as read from this side
  let uv = p / scene.half.xy * vec2f(0.5, -0.5) + 0.5;
  let layer = u32(back);

  // The brushed metal: long scratches, that spread reflections across them
  let seed = p + f32(layer) * 311;
  let coarse = noise(seed * vec2f(0.035, 2.2)) * detail(0.45, footprint);
  let medium = noise(seed * vec2f(0.09, 6.5) + 17) * detail(0.15, footprint);
  let fine = noise(seed * vec2f(0.25, 19) + 71) * detail(0.05, footprint);
  let brushed = coarse * 0.45 + medium * 0.5 + fine * 0.5;
  let stains = noise(seed * 0.021) + noise(seed * 0.05 + 9) * 0.5;

  // The grooves
  let step = max(1.2 * scene.half.x * 2 / f32(textureDimensions(grooves).x), footprint * 0.5);
  let e = vec2f(step, 0) / scene.half.xy * 0.5;
  let v = vec2f(0, step) / scene.half.xy * 0.5;
  let deep = depthAt(uv, layer);
  let gradient = vec2f(
    depthAt(uv + e, layer) - depthAt(uv - e, layer),
    depthAt(uv - v, layer) - depthAt(uv + v, layer),
  ) / (2 * step);
  let cut = saturate((deep + 0.015) / footprint + 0.5);
  let lip = smoothstep(-0.07, 0.0, deep) * (1 - smoothstep(0.02, 0.09, deep))
    * detail(0.25, footprint);
  let wall = smoothstep(0.0, 0.05, deep) * (1 - smoothstep(0.06, 0.22, deep));
  let hot = textureSampleLevel(fresh, linear, uv, layer, 0).r;

  let rim = saturate(1 + outline(local.xy) / BEVEL);
  var tilt = vec2f(0.0025 * stains, brushed * 0.16 + 0.004 * stains);
  tilt += outward(local.xy) * vec2f(facing, 1) * rim * 0.8;

  // Blurred along y, where the scratches scatter the light
  let toWorld = vec2f(facing, facing);
  var light = vec3f(0);
  for (var i = -2; i <= 2; i++) {
    let n = vec3f(tilt + gradient * lip * 0.9 + vec2f(0, f32(i) * 0.05), 1);
    let normal = turn(normalize(vec3f(n.xy, n.z)) * vec3f(toWorld.x, 1, toWorld.y), scene.angle);
    light += studio(world, reflect(ray, normal), 170);
  }
  light /= 5;
  let cosine = saturate(abs(turn(ray, -scene.angle).z));
  let fresnel = pow(1 - cosine, 5.0);
  var color = mix(GOLD, vec3f(1), fresnel) * light * (0.82 + brushed * 0.28 + stains * 0.05);

  // Inside: dark, or bare aluminium when just cut
  let floorNormal = normalize(vec3f(gradient * wall * 1.3 * detail(0.3, footprint), 1));
  let normal = turn(floorNormal * vec3f(toWorld.x, 1, toWorld.y), scene.angle);
  let glint = studio(world, reflect(ray, normal), 120);
  let bare = ALUMINIUM * (glint * 0.65 + 0.3) * (1 + 2 * scene.dim);
  let ink = INK + glint * GOLD * (0.004 + 0.16 * wall * detail(0.3, footprint));
  if (scene.dim > 0 && !back) {
    let start = hash(position);
    let mirror = mirrorAt(position / scene.size, start) * mix(0.62, 0.9, fresnel);
    color *= 1 - 0.8 * shadowAt(p, start * 6.28);
    // The reflection is seen in place of the room
    color = color * (1 - mirror.a) + mirror.rgb * mix(GOLD, vec3f(1), fresnel) * (0.9 + brushed * 0.5);
  }
  color = mix(color, mix(ink, bare, saturate(hot * 1.3)), cut);
  return color * (1 - 0.35 * scene.dim);
}

fn shadow(p: vec3f) -> f32 {
  let start = toPlaque(p);
  let ray = toPlaque(scene.light) - start;
  // Where the middle of the lamp is seen through the plane of the plaque
  let t = -start.z / select(ray.z, 1e-4, abs(ray.z) < 1e-4);
  if (t < 0 || t > 1) {
    return 1;
  }
  let gap = outline(start.xy + ray.xy * t);
  let blur = 0.5 + length(ray) * t * 0.32;
  return smoothstep(-blur, blur, gap);
}

fn shadeCloth(p: vec3f, footprint: f32) -> vec3f {
  let toLamp = scene.light - p;
  let away = length(toLamp);
  let lamp = pow(toLamp.z / away, 2.0) * pow(scene.light.z / away, 2.0);
  let weave = noise(p.xy * vec2f(2.4, 3.1)) * detail(0.4, footprint)
    + noise(p.xy * 7.3 + 5) * detail(0.14, footprint)
    + noise(p.xy * 0.7 + 40) * 0.4;
  let folds = noise(p.xy * 0.012 + 3);
  let local = toPlaque(p);
  let near = exp(-max(outline(local.xy), 0.0) / 5) * exp(-max(abs(local.z) - 4, 0.0) / 12);
  let light = lamp * shadow(p) * (1 - 0.35 * near) * 1.15 + 0.05 * (1 - 0.8 * near);
  return CLOTH * light * (1 + weave * 0.38 + folds * 0.16);
}

// A painted canvas behind the scenes
fn sky(position: vec2f) -> vec3f {
  let p = (position - scene.size / 2) / scene.size.y;
  return 2 * mix(
    textureSampleLevel(skies, tiled, (p + scene.shifts.xy) / SKY + 0.5, 0, 0).rgb,
    textureSampleLevel(skies, tiled, (p + scene.shifts.zw) / SKY + 0.5, 1, 0).rgb,
    scene.blend,
  );
}

struct Sample {
  color: vec3f,
  gap: f32, // to the closest edge, in pixels
}

fn trace(position: vec2f) -> Sample {
  let screen = (position / scene.size * 2 - 1) * vec2f(1, -1);
  let ray = normalize(scene.forward + scene.right * screen.x + scene.up * screen.y);
  let hit = hitPlaque(scene.eye, ray);
  let ground = -scene.eye.z / ray.z;
  if (hit.distance < ground) {
    let world = scene.eye + ray * hit.distance;
    let local = turn(ray, -scene.angle);
    let footprint = hit.distance * scene.pixel / max(sqrt(abs(local.z)), 0.2);
    if (hit.side) {
      return Sample(shadeSide(world, ray, hit.local) * (1 - 0.55 * scene.dim), 0);
    }
    return Sample(shadeFace(world, ray, hit.local, footprint, position), -outline(hit.local.xy) / footprint);
  }
  let world = scene.eye + ray * ground;
  let footprint = ground * scene.pixel;
  // The plaque may be far above this point: look at where the ray crosses it
  let o = toPlaque(scene.eye);
  let d = turn(ray, -scene.angle);
  let across = o - d * o.z / select(d.z, 1e-4, abs(d.z) < 1e-4);
  let gap = outline(across.xy) / footprint;
  if (scene.dim == 1) {
    return Sample(sky(position), gap);
  }
  return Sample(mix(shadeCloth(world, footprint), sky(position), scene.dim), gap);
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(f32(index & 1u) * 4 - 1, f32(index >> 1u) * 4 - 1, 0, 1);
}

@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let center = trace(position.xy);
  var color = center.color;
  // More rays where there is an edge to smooth
  if (center.gap < 12) {
    color = (
      trace(position.xy + vec2f(-0.125, -0.375)).color
        + trace(position.xy + vec2f(0.375, -0.125)).color
        + trace(position.xy + vec2f(0.125, 0.375)).color
        + trace(position.xy + vec2f(-0.375, 0.125)).color
    ) / 4;
  }
  let screen = position.xy / scene.size * 2 - 1;
  color *= 1 - 0.22 * dot(screen, screen);
  if (scene.dim > 0) {
    let above = textureLoad(stage, vec2i(position.xy), 0);
    color = color * (1 - above.a) + above.rgb * 2;
  }
  color = color * (1 + color * 0.08) / (1 + color * 0.42);
  let grain = (hash(position.xy) - 0.5) * mix(0.006, 0.035, scene.dim); // like film above the plaque
  return vec4f(pow(max(color, vec3f(0)), vec3f(1 / 2.2)) + grain, 1);
}

// Metal that flies off the tool

struct Chip {
  @location(0) position: vec3f,
  @location(1) size: f32,
  @location(2) spin: vec2f,
}

struct ChipVaryings {
  @builtin(position) position: vec4f,
  @location(0) corner: vec2f,
  @location(1) shine: f32,
}

@vertex
fn chipVertex(@builtin(vertex_index) index: u32, chip: Chip) -> ChipVaryings {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u)) * 2 - 1;
  let along = vec3f(cos(chip.spin.x), sin(chip.spin.x), 0);
  let across = vec3f(-along.y, along.x, 0) * abs(cos(chip.spin.y)) * 0.35;
  let world = chip.position + (along * corner.x + across * corner.y) * chip.size;
  let v = world - scene.eye;
  let depth = dot(v, scene.forward);
  let screen = vec2f(
    dot(v, scene.right) / dot(scene.right, scene.right),
    dot(v, scene.up) / dot(scene.up, scene.up),
  );
  return ChipVaryings(
    vec4f(screen, 0, depth),
    corner,
    pow(abs(sin(chip.spin.y + chip.spin.x)), 6.0),
  );
}

@fragment
fn chipFragment(in: ChipVaryings) -> @location(0) vec4f {
  let alpha = 1 - smoothstep(0.7, 1.0, length(in.corner));
  let color = mix(vec3f(0.5, 0.3, 0.1), vec3f(1, 0.95, 0.8), in.shine);
  return vec4f(color * alpha, alpha);
}
