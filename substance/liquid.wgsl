// Draws the liquid, its vial and the room on a triangle that covers the screen.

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
    A * liquid(p + A * E, true) + B * liquid(p + B * E, true) + C * liquid(p + C * E, true) + D * liquid(p + D * E, true),
  );
}

// What the substance is made of: a clear, thick liquid. It drinks blue first, then red, so thin
// parts are yellow and thick ones green, and it glows a bit as if fluorescent.
const LIQUID = 1.15; // refractive index, higher ones shred the room
const SPIKY_LIQUID = 1.07; // while pressed: many small bumps, each one a lens
const ABSORPTION = vec3f(0.52, 0.04, 4.2); // per unit of thickness
const GLOW = vec3f(0.08, 0.2, 0.002);
const NEON = vec3f(0.2, 1.0, 0.1); // once the lights are off
const BLACKLIGHT = vec3f(0.02, 0.035, 0.14); // what excites it, barely visible on the rest

// Lights fixed in the room, they don't follow the camera or the pointer.
const KEY = vec3f(-0.3244, 0.8111, 0.4867); // panel in the ceiling
const BACK = vec3f(0.5571, 0.3714, -0.7428); // bounces off the wall behind
const LAMP = vec3f(1.0, 0.99, 0.97) * 14.0;
const KEY_COLOR = vec3f(1.0, 0.98, 0.95) * 2.0;
const BACK_COLOR = vec3f(0.95, 0.97, 1.0) * 1.5;
const SKY = vec3f(0.8, 0.9, 0.85);
const GROUND = vec3f(0.34, 0.5, 0.4);

// The labo: glazed white tiles everywhere, one unit large, on walls that fall right between two.
// It has its own scale, a tile is about 17 cm and the vial has to look like it fits in a hand.
const SCALE = 4.0; // of the room, next to the vial
const APERTURE = 0.008; // blur of what is far away, next to the height of the screen
const STAND = vec3f(0.0, -1.93, 0.0); // where the vial touches the table, the same on both scales
const ROOM_LOW = vec3f(-10.0, -6.93, -8.0);
const ROOM_HIGH = vec3f(10.0, 9.07, 18.0);
const WHITE = vec3f(0.78, 0.97, 0.81) * 0.7; // under tired fluorescent tubes
const EPOXY = vec3f(0.2, 0.52, 0.29); // poured on the floor
// A corridor that opens in the back wall, and doesn't seem to end.
const HALL_LOW = vec3f(-3.0, -6.93, -88.0);
const HALL_HIGH = vec3f(3.0, 5.07, -8.0);
const GROUT = 0.018; // half the width of a joint
const BLOCKS = array<array<vec3f, 2>, 2>(
  array(vec3f(-10.0, -6.93, -8.0), vec3f(-6.0, -3.93, 8.0)), // ledge
  array(vec3f(7.0, -6.93, -8.0), vec3f(10.0, 9.07, -6.0)), // pillar in the corner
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
  var row = edge; // along the corridor
  var q: vec2f;
  var power = 1.0 - scene.dark;
  if (hall) {
    if (p.y > -8.5 || p.y < HALL_LOW.z || abs(p.x) > 3.0) {
      return 0.0;
    }
    q = 1.0 - vec2f(abs(p.x), abs(fract(p.y / 8.0) * 8.0 - 4.0));
    // the corridor ends below that slope, blurred rays reach it gradually
    power *= smoothstep(0.0, blur * 5.0 + 0.001, direction.y - 0.06);
    row = 0.03 + t * blur * max(abs(direction.z) / direction.y, 1.0); // a blurred ray that skims the ceiling covers several lamps
    if (floor(p.y / 8.0) == -4.0) {
      return 0.0; // this one is dead
    }
    if (floor(p.y / 8.0) == -2.0) {
      power *= scene.lamp * scene.lamp; // and this one is about to be
    }
  } else {
    if (abs(p.x) > 8.0 || p.y < -8.0 || p.y > 16.0) {
      return 0.0;
    }
    q = 1.0 - abs(fract(p / 8.0) * 8.0 - 4.0); // one every 8 tiles, 2 tiles large
  }
  let along = mix(smoothstep(-row, row, q.y), 0.25, smoothstep(2.0, 6.0, row)); // a quarter of it is lit
  return smoothstep(-edge, edge, q.x) * along * power;
}

// Light the liquid sheds around it in the dark, from the blob and from the vial.
fn neonLight(p: vec3f, n: vec3f) -> vec3f {
  if (scene.glow <= 0.0) {
    return vec3f(0.0);
  }
  let blob = vec3f(0.0, scene.blob.x, 0.0) - p;
  let vial = vec3f(0.0, clamp(p.y, FLOOR, max(scene.fill, FLOOR)), 0.0) - p;
  let near = vec2f(dot(blob, blob), dot(vial, vial));
  let facing = 0.5 + 0.5 * vec2f(dot(n, blob), dot(n, vial)) / sqrt(near + 1e-4);
  let power = vec2f(scene.blob.y * scene.blob.y, saturate((scene.fill - FLOOR) * 0.5) * 0.7);
  let light = power * facing * facing / (0.7 + near * near * 0.12 + near * 0.3);
  return NEON * scene.glow * (light.x + light.y);
}

// And the halo it leaves in the air, along a ray from the camera.
fn neonHalo(direction: vec3f) -> vec3f {
  let origin = scene.camera;
  let blob = vec3f(0.0, scene.blob.x, 0.0) - origin;
  let toBlob = length(blob - direction * dot(blob, direction));
  let across = -dot(origin.xz, direction.xz) / max(dot(direction.xz, direction.xz), 1e-4);
  let vial = vec3f(0.0, clamp(origin.y + direction.y * across, FLOOR, max(scene.fill, FLOOR)), 0.0) - origin;
  let toVial = length(vial - direction * dot(vial, direction));
  let light = scene.blob.y * exp(-max(toBlob - scene.blob.y, 0.0) * 2.2) + saturate((scene.fill - FLOOR) * 0.5) * exp(-max(toVial - 0.65, 0.0) * 2.6);
  return NEON * scene.glow * light * 0.035;
}

// Pools of light under each lamp of the corridor, dimmer and dimmer. They melt together when what is
// seen of it at once, the spread, gets larger than them.
fn hallLight(p: vec3f, side: vec3f, spread: f32) -> f32 {
  let tube = (fract(p.z / 8.0) - 0.5) * 8.0;
  let dead = smoothstep(4.0, 2.0, abs(p.z + 28.0));
  let broken = smoothstep(9.0, 0.0, abs(p.z + 12.0)) * (1.0 - scene.lamp);
  let pools = (1.0 - broken * 0.75) * (0.5 + 0.5 * mix(exp(-tube * tube * 0.12), 0.61, smoothstep(0.7, 3.0, spread)) * (1.0 - dead));
  let away = max(min(p - HALL_LOW, HALL_HIGH + vec3f(0.0, 0.0, 9.0) - p), vec3f(0.0));
  let corners = 1.0 - 0.4 * exp(-away * 1.1) * (1.0 - side);
  return pools * exp(min(p.z + 8.0, 0.0) * 0.032) * corners.x * corners.y;
}

// Light in the room, there is no corner to darken where the doorway is.
fn roomLight(p: vec3f, side: vec3f, doorway: f32) -> f32 {
  let away = max(min(p - ROOM_LOW, ROOM_HIGH - p), vec3f(0.0));
  let corners = 1.0 - 0.45 * exp(-away * 0.8) * (1.0 - side);
  let center = p.xz - vec2f(0.0, 2.0);
  return corners.x * corners.y * mix(corners.z, 1.0, doorway) / (1.0 + dot(center, center) * 0.007);
}

// The table: a long steel tray with a rolled rim, on tubular legs. The vial stands on it.
const TABLE_LOW = vec3f(-2.2, -2.12, -5.4);
const TABLE_HIGH = vec3f(2.2, -1.93, 3.0);
const RIM = 0.1; // radius of the tube around the tray
const LEG = 0.11;

// How far the last ray given to room() went.
var<private> roomDistance: f32;

struct Steel {
  distance: f32, // FAR when the ray misses it
  normal: vec3f,
}

// Ray and capsule, by Inigo Quilez (MIT). Returns FAR when it misses.
fn hitTube(origin: vec3f, direction: vec3f, a: vec3f, b: vec3f, radius: f32) -> f32 {
  let ba = b - a;
  let oa = origin - a;
  let baba = dot(ba, ba);
  let bard = dot(ba, direction);
  let baoa = dot(ba, oa);
  let k2 = max(baba - bard * bard, 1e-5);
  let k1 = baba * dot(direction, oa) - baoa * bard;
  let k0 = baba * dot(oa, oa) - baoa * baoa - radius * radius * baba;
  let h = k1 * k1 - k2 * k0;
  if (h < 0.0) {
    return FAR;
  }
  let t = (-k1 - sqrt(h)) / k2;
  let y = baoa + t * bard;
  if (y > 0.0 && y < baba) {
    return select(FAR, t, t > 0.0);
  }
  let end = select(origin - b, oa, y <= 0.0);
  let along = dot(direction, end);
  let g = along * along - dot(end, end) + radius * radius;
  if (g < 0.0) {
    return FAR;
  }
  let u = -along - sqrt(g);
  return select(FAR, u, u > 0.0);
}

fn hitTable(origin: vec3f, direction: vec3f, inverse: vec3f) -> Steel {
  var steel = Steel(FAR, vec3f(0.0));
  // a box around everything first, most rays miss it
  let a = (vec3f(TABLE_LOW.x - RIM, ROOM_LOW.y, TABLE_LOW.z - RIM) - origin) * inverse;
  let b = (vec3f(TABLE_HIGH.x, TABLE_HIGH.y + 0.1, TABLE_HIGH.z) + RIM - origin) * inverse;
  let near = min(a, b);
  let far = max(a, b);
  if (max(near.x, max(near.y, near.z)) > min(far.x, min(far.y, far.z)) || min(far.x, min(far.y, far.z)) < 0.0) {
    return steel;
  }

  // the tray
  let c = (TABLE_LOW - origin) * inverse;
  let d = (TABLE_HIGH - origin) * inverse;
  let enters = min(c, d);
  let leaves = max(c, d);
  let enter = max(enters.x, max(enters.y, enters.z));
  if (enter > 0.0 && enter < min(leaves.x, min(leaves.y, leaves.z))) {
    steel.distance = enter;
    steel.normal = -sign(direction) * step(vec3f(enter), enters);
    if (steel.normal.y > 0.5) {
      // it curves up towards the rim
      let p = origin.xz + direction.xz * enter;
      let slope = smoothstep(vec2f(0.42), vec2f(0.1), TABLE_HIGH.xz - p) - smoothstep(vec2f(0.42), vec2f(0.1), p - TABLE_LOW.xz);
      steel.normal = normalize(vec3f(-slope.x, 1.0, -slope.y));
    }
  }

  // seen from above the tray, the legs are hidden, and so is the rim where the ray lands inside
  let above = origin.y > TABLE_HIGH.y && all(origin.xz > TABLE_LOW.xz + RIM) && all(origin.xz < TABLE_HIGH.xz - RIM);
  let landing = origin.xz + direction.xz * steel.distance;
  if (above && steel.distance < FAR && all(landing > TABLE_LOW.xz + RIM) && all(landing < TABLE_HIGH.xz - RIM)) {
    return steel;
  }

  // the rim, then the legs
  let y = TABLE_HIGH.y + 0.04;
  for (var i = 0; i < select(8, 4, above); i++) {
    let x = select(TABLE_LOW.x, TABLE_HIGH.x, (i & 1) == 1);
    let z = select(TABLE_LOW.z, TABLE_HIGH.z, (i & 2) == 2);
    var start = vec3f(x, y, z);
    var end = vec3f(-x, y, z);
    var radius = RIM;
    if (i >= 4) {
      start = vec3f(x * 0.8, TABLE_LOW.y, z - sign(z) * 0.7);
      end = vec3f(start.x, ROOM_LOW.y - 0.2, start.z);
      radius = LEG;
    } else if (i == 1 || i == 2) {
      end = vec3f(x, y, -z + TABLE_LOW.z + TABLE_HIGH.z);
    }
    let t = hitTube(origin, direction, start, end, radius);
    if (t < steel.distance) {
      let p = origin + direction * t;
      let axis = end - start;
      steel.distance = t;
      steel.normal = (p - start - axis * saturate(dot(p - start, axis) / dot(axis, axis))) / radius;
    }
  }
  return steel;
}

// What steel mirrors: the room again, simpler and blurred by how the metal was brushed.
fn mirroredRoom(p: vec3f, direction: vec3f, blur: f32) -> vec3f {
  let inverse = 1.0 / select(direction, vec3f(1e-5), abs(direction) < vec3f(1e-5));
  let walls = max((ROOM_LOW - p) * inverse, (ROOM_HIGH - p) * inverse);
  let t = min(walls.x, min(walls.y, walls.z));
  let q = p + direction * t;
  // walls melt into each other, sharp corners would make the tray look like a deep box
  var side = exp((t - walls) / (blur * t * 14.0 + 0.01));
  side /= side.x + side.y + side.z;
  let n = -sign(direction) * side;
  var color = WHITE * (0.8 + 0.25 * n.y + 0.04 * n.z - 0.06 * n.x) * (0.55 + 0.35 * smoothstep(ROOM_LOW.y, ROOM_HIGH.y, q.y));
  color *= mix(vec3f(1.0), EPOXY, max(n.y, 0.0));
  if (n.z > 0.0) {
    // the corridor is darker
    let edge = 0.1 + blur * t;
    let opening = smoothstep(edge, -edge, max(abs(q.x) - HALL_HIGH.x, q.y - HALL_HIGH.y));
    color *= 1.0 - 0.6 * opening * n.z;
  }
  // brushed metal stretches the lamps
  return color * mix(vec3f(1.0), BLACKLIGHT, scene.dark) + LAMP * 0.55 * lamps(p, direction, blur, false);
}

fn shadeSteel(p: vec3f, normal: vec3f, direction: vec3f, width: f32, shadows: bool) -> vec3f {
  let flat = smoothstep(0.98, 1.0, normal.y);
  // brushed along the table, worn in places. Too fine to draw from far away.
  let fine = smoothstep(0.005, 0.001, width);
  let line = floor(p.x * 360.0);
  let grain = fract(sin(line * 12.9898 + floor(p.z * 4.0 + sin(line * 7.1) * 3.0) * 4.1414) * 43758.5453) - 0.5;
  let worn = 0.5 + 0.25 * sin(p.x * 2.3 + sin(p.z * 1.7) * 1.4) + 0.25 * sin(p.z * 2.9 + sin(p.x * 3.1) * 1.2);
  let n = normalize(normal + vec3f(grain * 0.035 * fine, 0.0, 0.012 * (worn - 0.5)) * flat);
  let r = reflect(direction, n);
  let blur = 0.09 + 0.1 * worn;

  let grazing = pow(1.0 - saturate(-dot(direction, n)), 5.0);
  let metal = mix(vec3f(0.5, 0.49, 0.5), vec3f(0.92), grazing) * (1.0 + (grain * 0.22 * fine + 0.12 * (worn - 0.5)) * flat);
  var color = mirroredRoom(p, r, blur);
  // the inner side of the rim faces the tray, not the floor
  let inside = all(abs(p.xz - (TABLE_LOW.xz + TABLE_HIGH.xz) * 0.5) < (TABLE_HIGH.xz - TABLE_LOW.xz) * 0.5);
  if (inside && p.y > TABLE_LOW.y) {
    color = mix(color, WHITE * 0.45 * mix(vec3f(1.0), BLACKLIGHT, scene.dark), smoothstep(0.1, -0.1, r.y));
  }

  // the vial stands on its own reflection
  let q = (p - STAND) * SCALE + STAND;
  let along = max(-dot(q.xz, r.xz) / max(dot(r.xz, r.xz), 1e-4), 0.0);
  let nearest = q + r * along;
  let soft = 0.03 + along * blur * 1.6;
  let vial = smoothstep(0.76 + soft, 0.76 - soft, length(nearest.xz)) * smoothstep(0.98 + soft, 0.98 - soft, nearest.y) * flat;
  let filled = smoothstep(soft, -soft, nearest.y - scene.fill);
  color = mix(color, mix(color * 0.75, vec3f(0.24, 0.5, 0.02) * (1.0 - scene.dark) + NEON * scene.glow * 0.8 * exp(-along * 0.7), filled), vial * 0.85);

  color = color * metal + WHITE * 0.05 * max(normal.y, 0.0) * (1.0 - scene.dark) + 0.3 * neonLight(q, n);
  if (flat > 0.0) {
    let contact = exp(-max(length(q.xz) - 0.66, 0.0) * 5.0);
    color *= 1.0 - vec3f(0.42, 0.25, 0.6) * contact * flat;
    if (shadows) {
      // light turns green on its way through
      color *= mix(vec3f(0.66, 0.88, 0.3), vec3f(1.0), mix(1.0, castShadow(q + vec3f(0.0, 0.02, 0.0)), flat * (1.0 - scene.dark)));
    }
  }
  return color * mix(0.88, 1.0, scene.lamp);
}

fn room(start: vec3f, direction: vec3f, blur: f32, shadows: bool) -> vec3f {
  let origin = (start - STAND) / SCALE + STAND;
  let inverse = 1.0 / select(direction, vec3f(1e-5), abs(direction) < vec3f(1e-5));
  let walls = max((ROOM_LOW - origin) * inverse, (ROOM_HIGH - origin) * inverse);
  var t = min(walls.x, min(walls.y, walls.z));
  var n = -sign(direction) * step(walls, vec3f(t));
  var block = -1;
  var blocks = BLOCKS;
  for (var i = 0; i < 2; i++) {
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

  let steel = hitTable(origin, direction, inverse);
  if (steel.distance < min(t, FAR)) {
    roomDistance = steel.distance * SCALE;
    let width = steel.distance * max(scene.pixel, blur);
    // a blurred ray, from the brushed cap, doesn't see how round the rim is: it would sparkle
    let normal = normalize(mix(steel.normal, vec3f(0.0, 1.0, 0.0), smoothstep(0.02, 0.08, blur)));
    return shadeSteel(origin + direction * steel.distance, normal, direction, width, shadows);
  }

  roomDistance = t * SCALE;
  let p = origin + direction * t;
  let side = abs(n);
  let spread = t * max(scene.pixel, blur) / max(abs(dot(direction, n)), 0.02);

  // each side of the room gets its own share of light, less in the corners
  var light = 0.8 + 0.25 * n.y + 0.04 * n.z - 0.06 * n.x;
  if (n.y > 0.5 && block < 0) {
    // the floor runs through the doorway: light from both sides mixes there, and spills around it
    let doorway = smoothstep(5.0, 3.0, abs(p.x));
    light *= mix(roomLight(p, side, doorway), hallLight(p, side, spread), smoothstep(-3.0, -13.0, p.z) * doorway);
  } else if (hall) {
    light *= hallLight(p, side, spread);
  } else {
    light *= roomLight(p, side, 0.0);
  }
  if (!hall) {
    // less light under the table
    let out = max(max(TABLE_LOW - p, p - TABLE_HIGH), vec3f(0.0));
    light *= 1.0 - 0.45 * exp(-length(out.xz) * 0.9) * smoothstep(TABLE_HIGH.y, TABLE_LOW.y - 0.6, p.y);
  }
  // the whole room dips a little with the broken lamp
  let ambient = light * mix(vec3f(mix(0.88, 1.0, scene.lamp)), BLACKLIGHT * 0.25, scene.dark);
  light *= 1.0 - scene.dark;
  var color = WHITE * (ambient + neonLight((p - STAND) * SCALE + STAND, n));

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
    // seen from the room, the floor also mirrors the lamps of the corridor through the doorway
    let crossing = p + mirrored * ((ROOM_LOW.z - p.z) / min(mirrored.z, -1e-4));
    let beyond = mirrored.z < 0.0 && abs(crossing.x) < HALL_HIGH.x && crossing.y < HALL_HIGH.y;
    color += (LAMP * lamps(p, mirrored, max(0.02, blur), hall || beyond) + WHITE * select(0.5 * (1.0 - scene.dark), light * 0.7, epoxy)) * fresnel * (1.0 - tiled) * 0.8;
  }
  return color;
}

// Shadow of everything that stands or falls above the block.
fn castShadow(p: vec3f) -> f32 {
  // everything stands around a vertical axis: only march where the ray comes close to it
  let reach = max(0.8, scene.blob.y * 1.6 + 0.5) + 1.5;
  let speed = dot(KEY.xz, KEY.xz);
  let nearest = -dot(p.xz, KEY.xz) / speed;
  let aside = p.xz + KEY.xz * nearest;
  let half = (reach * reach - dot(aside, aside)) / speed;
  if (half < 0.0) {
    return 1.0;
  }
  let end = min(nearest + sqrt(half), 9.0);

  var light = 1.0;
  var t = max(nearest - sqrt(half), 0.03);
  for (var i = 0; i < 18 && t < end; i++) {
    let q = p + KEY * t;
    let d = min(liquid(q, false), min(vialOutside(q), capDistance(q)));
    light = min(light, 0.5 + 0.5 * d / (0.16 * t + 0.02));
    if (light <= 0.0) {
      break;
    }
    t += clamp(d, 0.08, 0.9);
  }
  light = saturate(light);
  return light * light * (3.0 - 2.0 * light);
}

// Where the surface faces, without its small bumps: light leaving through them would scatter
// into noise.
fn smoothNormal(p: vec3f) -> vec3f {
  const E = vec2f(0.14, 0.0);
  return normalize(vec3f(
    liquid(p + E.xyy, false) - liquid(p - E.xyy, false),
    liquid(p + E.yxy, false) - liquid(p - E.yxy, false),
    liquid(p + E.yyx, false) - liquid(p - E.yyx, false),
  ));
}

struct Crossing {
  travelled: f32, // inside the liquid, all together
  position: vec3f, // where it leaves for good
  normal: vec3f,
}

// Follows light inside the liquid until it leaves for good. It often leaves a spike to enter
// another one, or the blob itself: all of them count, or each spike in front would be cut out.
fn crossLiquid(p: vec3f, direction: vec3f) -> Crossing {
  var crossing = Crossing(0.0, p, -direction);
  var t = 0.03;
  var entry = 0.0; // of the part it goes through
  var exit = 0.0; // of the one before
  var inside = true;
  var entered = false;
  for (var i = 0; i < 44; i++) {
    let d = liquid(p + direction * t, false);
    if (d < -0.003) {
      if (!inside) {
        inside = true;
        entry = t;
      }
      entered = true;
      t += max(-d * 0.85, 0.012);
      continue;
    }
    // ripples lift the surface, which isn't accounted for here: go through them first
    if (inside && (entered || t > 0.25)) {
      inside = false;
      if (entered) {
        let end = t - max(d, 0.0);
        let part = max(end - entry, 0.0);
        let q = p + direction * end;
        // nothing jumps when a part appears, nor when two of them join
        let weight = select(part / max(part + entry - exit, 1e-4), 1.0, crossing.travelled == 0.0);
        crossing.position = mix(crossing.position, q, weight);
        crossing.normal = mix(crossing.normal, smoothNormal(q), weight);
        crossing.travelled += part;
        exit = end;
        entered = false;
      }
    }
    if (!inside && d > 0.6) {
      break; // out of reach of the spikes
    }
    t += max(d * 0.8, 0.014);
  }
  if (inside && entered) {
    crossing.travelled += t - entry;
    crossing.position = p + direction * t;
  }
  crossing.travelled = max(crossing.travelled, 0.03); // when it only skims the edge
  crossing.normal = normalize(crossing.normal);
  return crossing;
}

// Light that enters the liquid bends, loses its colours on the way and shows the room behind.
// Without gloss where it touches the glass: there is no air in between to reflect anything.
fn shadeLiquid(start: vec3f, normal: vec3f, incoming: vec3f, gloss: f32) -> vec3f {
  let facing = max(-dot(incoming, normal), 0.12);
  let fresnel = (0.03 + 0.97 * pow(1.0 - facing, 5.0)) * gloss;
  let mirrored = room(start, reflect(incoming, normal), 0.01, false) * fresnel;

  let spiky = saturate((scene.frequency - 0.7) / 1.3);
  let index = mix(LIQUID, SPIKY_LIQUID, spiky);
  var direction = refract(incoming, normal, select(GLASS, 1.0, gloss > 0.0) / index);
  if (dot(direction, direction) < 0.5) {
    direction = incoming; // too slanted to leave the glass
  }
  let crossing = crossLiquid(start, direction);
  let travelled = crossing.travelled;
  let p = crossing.position;
  let bent = refract(direction, -crossing.normal, index);
  // past some angle it should bounce inside, which only adds noise: let it go straight instead,
  // little by little or there would be an edge
  direction = normalize(mix(direction, bent, smoothstep(0.0, 0.5, dot(bent, crossing.normal))));

  let clear = exp(-ABSORPTION * (travelled + 0.18)); // even a thin thread has some colour
  var glow = GLOW * (1.0 - exp(-travelled * 0.9)) * (0.75 + 0.35 * direction.y) * (1.0 - scene.dark);
  // in the dark it is the light: paler in the middle, where there is more of it
  let thick = 1.0 - exp(-travelled * 0.8);
  // edges are dim, unless there is more of it right behind them
  let lit = mix(0.12 + 0.88 * facing * facing, 1.0, 0.4 * thick * thick);
  glow += scene.glow * thick * lit * (NEON * 0.85 + vec3f(0.14, 0.2, 0.1) * thick * facing) + scene.glow * NEON * 0.08;
  // the lamps are focused by the liquid, on the side that faces away from them
  let focused = pow(max(dot(direction, KEY), 0.0), 6.0) + pow(max(dot(direction, BACK), 0.0), 6.0);
  // the more it bends, the more of the room a pixel covers
  let haze = 0.004 + 0.045 * smoothstep(0.3, 2.0, travelled) + 0.25 * (1.0 - dot(direction, incoming)) + 0.08 * spiky;
  // lamps are dimmed, so they glow through the liquid instead of drawing yellow stripes in it
  let seen = room(p, direction, haze, false);
  let behind = 1.15 * seen / (0.6 + seen) + KEY_COLOR * focused * 0.35 * (1.0 - scene.dark);
  return mirrored + (behind * clear + glow) * (1.0 - fresnel);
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
  let violet = BLACKLIGHT * (0.25 + 5.0 * pow(max(dot(n, normalize(vec3f(-0.8, 0.4, 0.3))), 0.0), 5.0));
  let light = mix(mix(GROUND, SKY, n.y * 0.5 + 0.5) + KEY_COLOR * max(dot(n, KEY), 0.0), violet, scene.dark) + 3.0 * neonLight(p, n);
  let sheen = pow(1.0 - facing, 5.0);
  if (rubberDistance(p) < metalDistance(p)) {
    return light * vec3f(0.03, 0.028, 0.035) + room(p, reflect(-v, n), 0.2, false) * mix(0.03, 0.3, sheen);
  }
  // spun aluminium: reflections smeared around the axis
  let brushed = normalize(n + vec3f(0.0, 0.012 * sin(p.y * 420.0), 0.0));
  return light * mix(0.04, 0.3, scene.dark) + room(p, reflect(-v, brushed), 0.09, false) * mix(vec3f(0.4, 0.4, 0.42), vec3f(0.8), sheen);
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
  let uv = vec2f((p.y + 1.45) / 1.86, around / 0.57 + 0.5);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || length(p.xz) < 0.7) {
    return 0.0;
  }
  return textureSampleLevel(label, linear, uv, 0.0).r;
}

const NOTHING = 0;
const SUBSTANCE = 1;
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
      end = SUBSTANCE;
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
    let light = (mix(GROUND, SKY, n.y * 0.5 + 0.5) * 2.0 + KEY_COLOR * (max(dot(n, KEY), 0.0) + 0.12) * 0.6) * (1.0 - scene.dark);
    color += through * room(p, reflect(direction, n), 0.004, false) * fresnel;
    color += through * 0.012 * light * printed * (1.0 - fresnel);
    color += through * fresnel * (BLACKLIGHT * scene.dark + 0.3 * neonLight(p, n));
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

    // and out of it, either into liquid or into air
    n = -glassNormal(p);
    if (liquid(p + direction * 0.012, false) < 0.004) {
      gloss = 0.0;
      end = SUBSTANCE;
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
    color += through * WHITE * 0.03 * (1.0 - scene.dark); // the room again, too faint to tell its tiles
    direction = bent;
    origin = p + direction * 0.006;
  }

  if (end == SUBSTANCE) {
    if (gloss > 0.0) {
      n = surfaceNormal(p);
    }
    color += through * shadeLiquid(p, n, direction, gloss);
  } else if (end == CAP) {
    color += through * shadeCap(p, -direction);
  } else if (all(through == vec3f(1.0))) {
    return vec4f(0.0); // nothing on the way, only the room
  } else {
    color += through * room(origin, direction, 0.008, false); // out of focus, behind the glass
  }
  return vec4f(color, coverage);
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  let direction = rayDirection(in.screen);
  let result = render(direction);
  let coverage = saturate(result.a);
  var light = result.rgb;
  var blur = 0.0; // the liquid and the vial are always in focus
  if (coverage < 1.0) {
    light = mix(room(scene.camera, direction, 0.0, true), light, coverage);
    let depth = roomDistance * dot(direction, scene.forward);
    blur = min(APERTURE * abs(1.0 - scene.focus / depth), APERTURE * 1.5) * (1.0 - coverage);
  }
  if (scene.glow > 0.0) {
    light += neonHalo(direction) * (1.0 - 0.75 * coverage);
  }
  return vec4f(light, blur); // lens.wgsl takes it from there
}
