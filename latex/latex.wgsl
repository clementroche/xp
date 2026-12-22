// Draws the latex, its vial and the room on a triangle that covers the screen.

struct Varyings {
  @builtin(position) clip: vec4f,
  @location(0) screen: vec2f,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Varyings {
  let screen = vec2f(f32(index & 1), f32(index >> 1)) * 4.0 - 1.0;
  return Varyings(vec4f(screen, 0.0, 1.0), screen);
}

fn surfaceNormal(p: vec3f) -> vec3f {
  const E = 0.006;
  const A = vec3f(1.0, -1.0, -1.0);
  const B = vec3f(-1.0, -1.0, 1.0);
  const C = vec3f(-1.0, 1.0, -1.0);
  const D = vec3f(1.0, 1.0, 1.0);
  return normalize(
    A * latex(p + A * E, true) + B * latex(p + B * E, true) + C * latex(p + C * E, true) + D * latex(p + D * E, true),
  );
}

// What the latex is made of. Light fades inside of it, blue and red last the longest: thin parts
// glow, thick ones are deep.
const TINT = vec3f(0.4, 0.345, 0.245); // natural latex, milky ivory
const GLOW = vec3f(0.85, 0.66, 0.36); // what it scatters inside
const ABSORPTION = vec3f(2.6, 3.9, 7.5); // per unit of thickness, dense so only thin parts glow
const BLEED = vec3f(0.6, 0.42, 0.22); // how far light wraps past the edge of the shadow
const REFLECTANCE = 0.04;

// Lights fixed in the room, they don't follow the camera or the pointer.
const KEY = vec3f(-0.3244, 0.8111, 0.4867); // panel in the ceiling
const BACK = vec3f(0.5571, 0.3714, -0.7428); // bounces off the wall behind
const LAMP = vec3f(1.0, 0.99, 0.97) * 14.0;
const KEY_COLOR = vec3f(1.0, 0.98, 0.95) * 2.0;
const BACK_COLOR = vec3f(0.95, 0.97, 1.0) * 1.5;
const SKY = vec3f(0.8, 0.9, 0.85);
const GROUND = vec3f(0.34, 0.5, 0.4);

// The labo: glazed white tiles everywhere, one unit large, on walls that fall right between two.
const ROOM_LOW = vec3f(-10.0, -4.93, -8.0);
const ROOM_HIGH = vec3f(10.0, 11.07, 18.0);
const WHITE = vec3f(0.78, 0.97, 0.81) * 0.7; // under tired fluorescent tubes
const EPOXY = vec3f(0.2, 0.52, 0.29); // poured on the floor
// A corridor that opens in the back wall, and doesn't seem to end.
const HALL_LOW = vec3f(-3.0, -4.93, -88.0);
const HALL_HIGH = vec3f(3.0, 4.07, -8.0);
const GROUT = 0.018; // half the width of a joint
const BLOCKS = array<array<vec3f, 2>, 3>(
  array(vec3f(-2.0, -4.93, -2.0), vec3f(2.0, -1.93, 2.0)), // where the vial stands
  array(vec3f(-10.0, -4.93, -8.0), vec3f(-6.0, -2.93, 8.0)), // ledge
  array(vec3f(7.0, -4.93, -8.0), vec3f(10.0, 11.07, -6.0)), // pillar in the corner
);

// How much of a joint there is, for a coordinate along the tiles seen through a given width.
fn joint(x: f32, width: f32) -> f32 {
  let d = abs(fract(x + 0.5) - 0.5);
  let wide = max(GROUT, width * 0.5);
  return smoothstep(wide + width * 0.5 + 0.002, wide - width * 0.5 - 0.002, d) * GROUT / wide;
}

// Square lamps in the ceiling, where a ray that goes up meets it.
fn lamps(origin: vec3f, direction: vec3f, blur: f32, hall: bool) -> f32 {
  if (direction.y < 0.02) {
    return 0.0;
  }
  let t = (select(ROOM_HIGH.y, HALL_HIGH.y, hall) - origin.y) / direction.y;
  let p = origin.xz + direction.xz * t;
  let edge = 0.03 + t * blur;
  var q: vec2f;
  var power = 1.0;
  if (hall) {
    if (p.y > -8.5 || p.y < HALL_LOW.z || abs(p.x) > 3.0) {
      return 0.0;
    }
    q = 1.0 - vec2f(abs(p.x), abs(fract(p.y / 8.0) * 8.0 - 4.0));
    if (floor(p.y / 8.0) == -4.0) {
      return 0.0; // this one is dead
    }
    if (floor(p.y / 8.0) == -2.0) {
      power = scene.lamp * scene.lamp; // and this one is about to be
    }
  } else {
    if (abs(p.x) > 8.0 || p.y < -8.0 || p.y > 16.0) {
      return 0.0;
    }
    q = 1.0 - abs(fract(p / 8.0) * 8.0 - 4.0); // one every 8 tiles, 2 tiles large
  }
  return smoothstep(-edge, edge, q.x) * smoothstep(-edge, edge, q.y) * power;
}

fn room(origin: vec3f, direction: vec3f, blur: f32, shadows: bool) -> vec3f {
  let inverse = 1.0 / select(direction, vec3f(1e-5), abs(direction) < vec3f(1e-5));
  let walls = max((ROOM_LOW - origin) * inverse, (ROOM_HIGH - origin) * inverse);
  var t = min(walls.x, min(walls.y, walls.z));
  var n = -sign(direction) * step(walls, vec3f(t));
  var block = -1;
  var blocks = BLOCKS;
  for (var i = 0; i < 3; i++) {
    let a = (blocks[i][0] - origin) * inverse;
    let b = (blocks[i][1] - origin) * inverse;
    let near = min(a, b);
    let far = max(a, b);
    let enter = max(near.x, max(near.y, near.z));
    if (enter > 0.0 && enter < t && enter < min(far.x, min(far.y, far.z))) {
      t = enter;
      n = -sign(direction) * step(vec3f(enter), near);
      block = i;
    }
  }
  // through the opening
  let hole = origin.xy + direction.xy * t;
  let hall = block < 0 && n.z > 0.5 && abs(hole.x) < HALL_HIGH.x && hole.y < HALL_HIGH.y;
  if (hall) {
    let ends = max((HALL_LOW - origin) * inverse, (HALL_HIGH - origin) * inverse);
    let far = vec3f(ends.xy, (HALL_LOW.z - origin.z) * inverse.z);
    t = min(far.x, min(far.y, far.z));
    n = -sign(direction) * step(far, vec3f(t));
  }

  let p = origin + direction * t;
  let side = abs(n);

  // each side of the room gets its own share of light, less in the corners
  var light = 0.8 + 0.25 * n.y + 0.04 * n.z - 0.06 * n.x;
  if (hall) {
    // pools of light under each lamp, dimmer and dimmer
    let tube = (fract(p.z / 8.0) - 0.5) * 8.0;
    let dead = smoothstep(4.0, 2.0, abs(p.z + 28.0));
    let broken = smoothstep(9.0, 0.0, abs(p.z + 12.0)) * (1.0 - scene.lamp);
    light *= (1.0 - broken * 0.75) * (0.5 + 0.5 * exp(-tube * tube * 0.12) * (1.0 - dead)) * exp((p.z + 8.0) * 0.032);
    let corners = 1.0 - 0.4 * exp(-min(p - HALL_LOW, HALL_HIGH + vec3f(0.0, 0.0, 9.0) - p) * 1.1) * (1.0 - side);
    light *= corners.x * corners.y;
  } else {
    let corners = 1.0 - 0.45 * exp(-min(p - ROOM_LOW, ROOM_HIGH - p) * 0.8) * (1.0 - side);
    light *= corners.x * corners.y * corners.z;
    light /= 1.0 + dot(p.xz - vec2f(0.0, 2.0), p.xz - vec2f(0.0, 2.0)) * 0.007;
  }
  if (block != 0 && !hall) {
    let away = max(max(abs(p.x), abs(p.z)) - 2.0, 0.0) + max(p.y + 1.93, 0.0);
    light *= 1.0 - 0.3 * exp(-away * 0.9);
  }
  // the whole room dips a little with the broken lamp
  var color = WHITE * light * mix(0.88, 1.0, scene.lamp);

  // the vial sits on its block, and light turns amber on its way through
  if (block == 0 && n.y > 0.5) {
    color *= 1.0 - vec3f(0.36, 0.42, 0.5) * exp(-max(length(p.xz) - 0.66, 0.0) * 3.5);
  }
  if (shadows && block == 0 && n.y > 0.5) {
    color *= mix(vec3f(0.66, 0.58, 0.47), vec3f(1.0), castShadow(p + n * 0.02));
  }

  let slanted = max(abs(dot(direction, n)), 0.08);
  let width = t * max(scene.pixel, blur) / sqrt(slanted) * 1.2;
  let q = vec3f(p.x, p.y + 0.93, p.z);
  let joints = vec3f(joint(q.x, width), joint(q.y, width), joint(q.z, width)) * (1.0 - side);
  var tiled = max(joints.x, max(joints.y, joints.z));
  let epoxy = n.y > 0.5 && block < 0;
  if (epoxy) {
    tiled = 0.0;
    color *= EPOXY;
  }
  if (block < 0 && !hall && n.z > 0.5) {
    // white frame around the corridor
    let frame = max(abs(p.x) - HALL_HIGH.x, p.y - HALL_HIGH.y);
    if (frame < 0.35) {
      tiled = 0.6 * smoothstep(0.3, 0.34, frame);
      color *= 1.12;
    }
  }
  color *= mix(vec3f(1.0), vec3f(0.17, 0.14, 0.13), tiled);

  if (n.y < -0.5) {
    color += LAMP * lamps(origin, direction, blur, hall);
  } else if (shadows || epoxy) {
    // glazed: the lamps shine on them, each tile is laid at a slightly different angle
    let tile = floor(q - n * 0.5);
    let tilt = fract(sin(vec3f(dot(tile, vec3f(12.7, 31.1, 7.4)), dot(tile, vec3f(26.9, 18.3, 24.6)), dot(tile, vec3f(11.3, 27.2, 15.5)))) * 437.58) - 0.5;
    let glazed = normalize(n + tilt * select(0.02, 0.0, epoxy) * (1.0 - side));
    let fresnel = 0.05 + 0.95 * pow(1.0 - abs(dot(direction, glazed)), 5.0);
    let mirrored = reflect(direction, glazed);
    color += (LAMP * lamps(p, mirrored, 0.02, hall) + WHITE * select(0.5, light * 0.7, epoxy)) * fresnel * (1.0 - tiled) * 0.8;
  }
  return color;
}

// Shadow of everything that stands or falls above the block.
fn castShadow(p: vec3f) -> f32 {
  var light = 1.0;
  var t = 0.03;
  for (var i = 0; i < 18 && t < 9.0; i++) {
    let q = p + KEY * t;
    let d = min(latex(q, false), min(vialOutside(q), capDistance(q)));
    light = min(light, 0.5 + 0.5 * d / (0.16 * t + 0.02));
    if (light <= 0.0) {
      break;
    }
    t += clamp(d, 0.08, 0.9);
  }
  light = saturate(light);
  return light * light * (3.0 - 2.0 * light);
}

// How much of a wide light gets through, from 0 to 1.
fn shadow(origin: vec3f, direction: vec3f, softness: f32) -> f32 {
  var light = 1.0;
  var t = 0.05;
  for (var i = 0; i < 14 && t < 3.5; i++) {
    let d = latex(origin + direction * t, false);
    light = min(light, 0.5 + 0.5 * d / (softness * t));
    if (light <= 0.0) {
      break;
    }
    t += clamp(d, 0.06, 0.5);
  }
  light = saturate(light);
  return light * light * (3.0 - 2.0 * light);
}

// Light scattered inside the latex. It follows the view ray through the volume: at every step, light
// comes from the wall behind and from all around, and fades with all the latex it went through.
fn scattered(p: vec3f, direction: vec3f) -> vec3f {
  const STEPS = 9;
  const AHEAD = 0.4;
  var light = vec3f(0.0);
  var travelled = 0.0;
  var before = 0.0;
  for (var i = 1; i <= STEPS; i++) {
    let t = 2.7 * pow(f32(i) / f32(STEPS), 1.7);
    let step = t - before;
    let q = p + direction * (before + step * 0.5);
    before = t;
    let depth = -latex(q, false);
    let inside = smoothstep(-1.0, 1.0, depth / max(step * 0.7, 0.02));
    if (inside <= 0.0) {
      continue;
    }
    travelled += step * inside * 0.5;
    // distance to the light's side, guessed from the depth a bit further that way
    let ahead = -latex(q + BACK * AHEAD, false);
    let closer = saturate((depth - ahead) / AHEAD * 0.5 + 0.5);
    let crossed = AHEAD * saturate(depth / max(depth - ahead, 1e-3));
    let path = select(crossed, AHEAD + ahead * mix(4.5, 1.0, closer), ahead > 0.0);
    let back = exp(-ABSORPTION * (travelled + path));
    let around = exp(-ABSORPTION * (travelled + max(depth, 0.0) * 1.3));
    light += (BACK_COLOR * back * 1.1 + SKY * around * 0.12) * inside * step;
    travelled += step * inside * 0.5;
  }
  // and what comes straight through
  return light * GLOW + BACK_COLOR * GLOW * exp(-ABSORPTION * travelled * 1.6) * 0.4;
}

fn occlusion(p: vec3f, n: vec3f) -> f32 {
  var hidden = 0.0;
  for (var i = 1; i <= 4; i++) {
    let t = 0.09 * f32(i * i) * 0.5;
    hidden += max(t - latex(p + n * t, false), 0.0) / t * 0.32;
  }
  return exp(-hidden);
}

fn toneMap(color: vec3f) -> vec3f {
  // ACES, fitted by Krzysztof Narkowicz
  let x = color * 0.8;
  return saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
}

// Without gloss where latex touches the glass: there is no air in between to reflect anything.
// Wide highlight of a rough layer (GGX), it gives rubber its satin look.
fn sheen(n: vec3f, v: vec3f, l: vec3f, roughness: f32) -> f32 {
  let h = normalize(l + v);
  let a = roughness * roughness;
  let facing = saturate(dot(n, h));
  let d = facing * facing * (a * a - 1.0) + 1.0;
  return a * a / (3.14159 * d * d) * smoothstep(-0.1, 0.4, dot(n, l));
}

fn shadeLatex(p: vec3f, n: vec3f, v: vec3f, gloss: f32) -> vec3f {
  // never fully sideways, outlines would sparkle
  let facing = max(dot(n, v), 0.2);
  let open = occlusion(p, n);

  // scattered under the surface: each colour wraps around by its own distance
  let wrap = (dot(n, KEY) + BLEED) / (1.0 + BLEED);
  let lit = max(wrap, vec3f(0.0)) * wrap;
  let keyShadow = shadow(p + n * 0.02, KEY, 0.35);
  // shadows let the longest scattering colours in first
  let softened = pow(vec3f(keyShadow), 1.0 - BLEED);
  // light that comes from everywhere reaches hollows too, once scattered
  let ambient = mix(GROUND, SKY, n.y * 0.5 + 0.5) * pow(vec3f(open), 1.0 - BLEED);
  var color = TINT * (KEY_COLOR * lit * softened + ambient) * 0.9;

  color += scattered(p - n * 0.01, normalize(refract(-v, n, 1.0 / 1.4)));

  // satin rubber under a glossy skin
  let satin = KEY_COLOR * sheen(n, v, KEY, 0.58) * keyShadow + BACK_COLOR * sheen(n, v, BACK, 0.5) * 0.5;
  color += satin * vec3f(1.0, 0.95, 0.85) * 0.06;

  // glossy skin
  let r = reflect(-v, n);
  let fresnel = REFLECTANCE + (1.0 - REFLECTANCE) * pow(1.0 - facing, 5.0);
  let mirrored = mix(0.15, 1.0, shadow(p + n * 0.02, r, 0.12)) * mix(open, 1.0, 0.4) * gloss;
  return color * (1.0 - fresnel * gloss) + mix(room(p, r, 0.02, false), room(p, r, 0.3, false), 0.45) * fresnel * mirrored;
}

// The metal cap, with the rubber stopper under it.
fn metalDistance(p: vec3f) -> f32 {
  let q = profile(p) - vec2f(0.0, scene.cap);
  let ring = box(q - vec2f(0.0, 1.37), vec2f(0.62, 0.2), 0.05);
  let rim = box(q - vec2f(0.0, 1.58), vec2f(0.56, 0.05), 0.03);
  let hollow = box(q - vec2f(0.0, 1.2), vec2f(0.55, 0.24), 0.02);
  let button = box(q - vec2f(0.0, 1.66), vec2f(0.24, 0.1), 0.04); // carved out, shows the rubber
  return max(smin(ring, rim, 0.04), -min(hollow, button));
}
fn rubberDistance(p: vec3f) -> f32 {
  let q = profile(p) - vec2f(0.0, scene.cap);
  return min(box(q - vec2f(0.0, 1.5), vec2f(0.53, 0.06), 0.02), box(q - vec2f(0.0, 1.27), vec2f(0.31, 0.24), 0.04));
}
fn capDistance(p: vec3f) -> f32 {
  if (scene.cap > 8.0) {
    return FAR;
  }
  return min(metalDistance(p), rubberDistance(p));
}
fn capNormal(p: vec3f) -> vec3f {
  const E = vec2f(0.003, 0.0);
  return normalize(vec3f(
    capDistance(p + E.xyy) - capDistance(p - E.xyy),
    capDistance(p + E.yxy) - capDistance(p - E.yxy),
    capDistance(p + E.yyx) - capDistance(p - E.yyx),
  ));
}
fn glassNormal(p: vec3f) -> vec3f {
  const E = vec2f(0.003, 0.0);
  return normalize(vec3f(
    glassDistance(p + E.xyy) - glassDistance(p - E.xyy),
    glassDistance(p + E.yxy) - glassDistance(p - E.yxy),
    glassDistance(p + E.yyx) - glassDistance(p - E.yyx),
  ));
}

fn shadeCap(p: vec3f, v: vec3f) -> vec3f {
  let n = capNormal(p);
  let facing = max(dot(n, v), 0.2);
  let light = mix(GROUND, SKY, n.y * 0.5 + 0.5) + KEY_COLOR * max(dot(n, KEY), 0.0);
  let sheen = pow(1.0 - facing, 5.0);
  if (rubberDistance(p) < metalDistance(p)) {
    return light * vec3f(0.03, 0.028, 0.035) + room(p, reflect(-v, n), 0.2, false) * mix(0.03, 0.3, sheen);
  }
  // spun aluminium: reflections smeared around the axis
  let brushed = normalize(n + vec3f(0.0, 0.012 * sin(p.y * 420.0), 0.0));
  return light * 0.04 + room(p, reflect(-v, brushed), 0.09, false) * mix(vec3f(0.4, 0.4, 0.42), vec3f(0.8), sheen);
}

// How far a ray goes before it meets the vial or its cap, FAR when it doesn't.
fn findVial(origin: vec3f, direction: vec3f) -> Hit {
  // a cylinder around it, to skip most rays
  let a = dot(direction.xz, direction.xz);
  let b = dot(origin.xz, direction.xz);
  let c = dot(origin.xz, origin.xz) - 0.8 * 0.8;
  let inside = b * b - a * c;
  var grazed = Hit(vec3f(0.0), FAR, 0.0);
  if (inside < 0.0) {
    return grazed;
  }
  var t = max((-b - sqrt(inside)) / a, 0.0);
  let end = (-b + sqrt(inside)) / a;
  for (var i = 0; i < 80 && t < end; i++) {
    let p = origin + direction * t;
    let d = min(glassDistance(p), capDistance(p));
    let coverage = 0.5 - d / (scene.pixel * max(t, 4.0));
    if (coverage > grazed.coverage) {
      grazed = Hit(p, t, coverage);
    }
    if (d < 0.0008) {
      return Hit(p, t, 1.0);
    }
    t += d * 0.95;
  }
  return grazed;
}

// Text printed on the vial, read from bottom to top. Returns how much ink there is.
fn ink(p: vec3f) -> f32 {
  let around = atan2(p.x, p.z) * 0.76;
  let uv = vec2f((p.y + 1.45) / 1.86, around / 0.8 + 0.5);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || length(p.xz) < 0.7) {
    return 0.0;
  }
  return textureSampleLevel(label, linear, uv, 0.0).r;
}

const NOTHING = 0;
const LATEX = 1;
const CAP = 2;
const GLASS = 1.5; // refractive index
const GLASS_TINT = vec3f(0.5, 0.28, 0.32); // absorbed per unit of thickness

// Follows light backwards from the eye: through each wall of glass, bending on the way, until it
// reaches something opaque or leaves.
fn render(start: vec3f) -> vec4f {
  var origin = scene.camera;
  var direction = start;
  var through = vec3f(1.0);
  var color = vec3f(0.0);
  var coverage = 1.0;

  // what the ray ends on
  var end = NOTHING;
  var p = vec3f(0.0);
  var n = vec3f(0.0);
  var gloss = 1.0;

  for (var wall = 0; wall < 4; wall++) {
    let vial = findVial(origin, direction);
    let hit = trace(origin, direction, vial.distance);
    p = vial.position;
    if (hit.coverage >= 1.0 || (vial.coverage < 1.0 && wall == 0 && hit.coverage > vial.coverage)) {
      p = hit.position;
      coverage = hit.coverage;
      end = LATEX;
      break;
    }
    if (vial.coverage < 1.0) {
      // it leaves, or only touches the outline
      if (wall == 0 && vial.coverage > 0.0) {
        return vec4f(room(p, reflect(direction, glassNormal(p)), 0.01, false) * 0.5, vial.coverage);
      }
      break;
    }
    if (capDistance(p) < glassDistance(p)) {
      end = CAP;
      break;
    }

    // into the glass
    n = glassNormal(p);
    let facing = max(-dot(direction, n), 0.12);
    let fresnel = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
    let printed = ink(p) * step(0.0, -dot(direction, vec3f(p.x, 0.0, p.z)));
    let light = mix(GROUND, SKY, n.y * 0.5 + 0.5) * 2.0 + KEY_COLOR * (max(dot(n, KEY), 0.0) + 0.12) * 0.6;
    color += through * room(p, reflect(direction, n), 0.004, false) * fresnel;
    color += through * 0.012 * light * printed * (1.0 - fresnel);
    through *= (1.0 - fresnel) * (1.0 - printed);
    direction = refract(direction, n, 1.0 / GLASS);

    var t = 0.004;
    for (var i = 0; i < 28; i++) {
      let d = -glassDistance(p + direction * t);
      if (d < 0.0006) {
        break;
      }
      t += d;
    }
    p += direction * t;
    through *= exp(-GLASS_TINT * t);

    // and out of it, either into latex or into air
    n = -glassNormal(p);
    if (latex(p + direction * 0.012, false) < 0.004) {
      gloss = 0.0;
      end = LATEX;
      break;
    }
    let bent = refract(direction, n, GLASS);
    if (dot(bent, bent) < 0.5) {
      // trapped, the light keeps running inside the wall. Follow it once.
      direction = reflect(direction, n);
      through *= 0.7;
      origin = p + direction * 0.09;
      continue;
    }
    color += through * WHITE * 0.03; // the room again, too faint to tell its tiles
    direction = bent;
    origin = p + direction * 0.006;
  }

  if (end == LATEX) {
    if (gloss > 0.0) {
      n = surfaceNormal(p);
    }
    color += through * shadeLatex(p, n, -direction, gloss);
  } else if (end == CAP) {
    color += through * shadeCap(p, -direction);
  } else {
    color += through * room(origin, direction, 0.0, all(through == vec3f(1.0)));
  }
  return vec4f(color, coverage);
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  let result = render(rayDirection(in.screen));
  var light = result.rgb;
  if (result.a < 1.0) {
    light = mix(room(scene.camera, rayDirection(in.screen), 0.0, true), light, saturate(result.a));
  }
  let color = pow(toneMap(light), vec3f(1.0 / 2.2));
  // a bit of noise, dark gradients would show steps otherwise
  let grain = fract(52.9829189 * fract(dot(in.clip.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
  return vec4f(color + grain / 255.0, 1.0);
}
