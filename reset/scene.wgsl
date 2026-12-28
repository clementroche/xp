struct Uniforms {
  view: mat4x4f,
  projection: mat4x4f,
  eye: vec3f,
  time: f32,
  resolution: vec2f,
  lineWidth: f32, // in pixels
  // How much of each part has appeared, from 0 to 1
  green: f32,
  black: f32,
  solid: f32,
  algorithm: f32, // where it is, along z: it erases what is behind
}

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var smooth_sampler: sampler;
@group(0) @binding(2) var post_textures: texture_2d_array<f32>;
@group(0) @binding(3) var<storage, read> points: array<vec4f>; // two per line, w is the colour
@group(0) @binding(4) var<storage, read> wall: array<WallPlace>;

const PI = 3.14159265;
const GREEN = vec3f(0.184, 0.941, 0.0);
const NEON = vec3f(0.24, 1.0, 0.16); // with all colours, for the lens to take apart

const SPARK = vec3f(0.85, 1.0, 0.8);
const PINK = vec3f(1.0, 0.12, 0.38);
const RED = vec3f(1.0, 0.05, 0.12);

// Keep in sync with MATERIAL in level.js
const METAL = 0u;
const IS_GREEN = 1u;
const POST = 2u;
const BODY = 3u;
const LIKE = 5u;

// The only light shines straight down
const LIGHT = vec3f(0.0, 1.0, 0.0);
const LIGHT_COLOR = GREEN * 0.5;
const METAL_STRENGTH = 0.35;
const ROUGHNESS = 0.3;

fn hash3(p: vec3f) -> f32 {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973) * 7.0);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// When a point appears. Between two points it changes gradually, so shapes grow from their corners.
fn getThreshold(position: vec3f) -> f32 {
  return 0.1 + 0.8 * hash3(position);
}

fn isErased(z: f32) -> bool {
  return z > uniforms.algorithm;
}

// Feeds come out of a machine and go into another one: what they carry is cut in the middle of both.
// Keep in sync with CENTER in lanes.js
// The agent is larger than a machine, so it is cut where it goes in.
fn isInMachine(x: f32, isAgent: bool) -> bool {
  return abs(x + 0.5) > select(7.0, 6.5, isAgent);
}

// Likes turn around themselves
fn getTurned(position: vec3f) -> vec3f {
  let angle = uniforms.time * 2.0;
  return vec3f(position.x * cos(angle) + position.z * sin(angle), position.y, position.z * cos(angle) - position.x * sin(angle));
}

// ---- Solids

struct Solid {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) threshold: f32,
  @location(4) @interpolate(flat) material: u32,
  @location(5) @interpolate(flat) layer: u32,
}

@vertex
fn solidVertex(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) material: f32,
  @location(4) instance: vec4f, // where, and which post
) -> Solid {
  var out: Solid;
  out.world = select(position, getTurned(position), u32(material) == LIKE) + instance.xyz;
  out.clip = uniforms.projection * uniforms.view * vec4f(out.world, 1.0);
  out.normal = normal;
  out.uv = vec2f(uv.x, 1.0 - uv.y);
  out.threshold = getThreshold(position);
  out.material = u32(material);
  out.layer = u32(instance.w);
  return out;
}

// GGX, for a metal without anything to reflect but the light
fn getMetal(normal: vec3f, toEye: vec3f) -> vec3f {
  let alpha2 = pow(ROUGHNESS, 4.0);
  let nl = saturate(dot(normal, LIGHT));
  let nv = saturate(dot(normal, toEye));
  let nh = saturate(dot(normal, normalize(LIGHT + toEye)));
  let d = nh * nh * (alpha2 - 1.0) + 1.0;
  let distribution = alpha2 / (PI * d * d);
  let visibility = 0.5 /
    max(nl * sqrt(alpha2 + (1.0 - alpha2) * nv * nv) + nv * sqrt(alpha2 + (1.0 - alpha2) * nl * nl), 1e-6);
  return LIGHT_COLOR * PI * nl * distribution * visibility;
}

@fragment
fn solidFragment(in: Solid) -> @location(0) vec4f {
  // Each triangle of the agent is flat
  let facet = cross(dpdx(in.world), dpdy(in.world));
  let post = textureSample(post_textures, smooth_sampler, in.uv, in.layer);
  let toEye = normalize(uniforms.eye - in.world);

  if (isErased(in.world.z) || (in.material != IS_GREEN && isInMachine(in.world.x, in.material == BODY))) {
    discard;
  }
  switch in.material {
    case METAL: {
      return vec4f(getMetal(normalize(in.normal), toEye) * METAL_STRENGTH * uniforms.solid, 1.0);
    }
    case IS_GREEN: {
      if (in.threshold > uniforms.green) {
        discard;
      }
      // Black glass, whose edges shine
      return vec4f(GREEN * (0.03 + 0.07 * saturate(in.normal.y)), 1.0);
    }
    case POST: {
      // A screen, with a reflection that goes by. What blinks has no alpha.
      let sweep = pow(saturate(sin(in.uv.x * 2.0 - in.uv.y - uniforms.time * 1.3 + f32(in.layer))), 24.0);
      let blink = mix(0.35 + 1.5 * getBlink(), 1.0, post.a);
      return vec4f(post.rgb * (0.95 + 0.5 * sweep) * blink, 1.0);
    }
    case BODY: {
      var normal = facet / max(length(facet), 1e-9);
      normal *= getSign(dot(normal, toEye));
      return vec4f(LIGHT_COLOR * saturate(dot(normal, LIGHT)), 1.0);
    }
    case LIKE: {
      return vec4f(PINK * 0.35, 1.0);
    }
    default: {
      return vec4f(1.0);
    }
  }
}

fn getBlink() -> f32 {
  return smoothstep(-0.4, 0.4, sin(uniforms.time * 7.0));
}

fn getSign(x: f32) -> f32 {
  return select(-1.0, 1.0, x >= 0.0);
}

// ---- Lines, as thin rectangles that face the camera

struct Line {
  @builtin(position) clip: vec4f,
  @location(0) threshold: f32,
  @location(1) @interpolate(flat) color: u32,
  @location(2) @interpolate(flat) alpha: f32,
  @location(3) place: vec2f, // x and z
}

const NEAR = 0.1;
const EDGE_LINE = 1u;
const LIKE_LINE = 3u;
const AGENT_LINE = 4u;
const ANY_LINE = 8u; // from there, a packed colour
const FORWARD = 0.9995; // drawn a bit closer than the surface that they are on

@vertex
fn lineVertex(
  @builtin(vertex_index) index: u32,
  @location(0) instance: vec4f, // where, and how visible trails are
) -> Line {
  const CORNERS = array(vec2f(0, -1), vec2f(1, -1), vec2f(0, 1), vec2f(0, 1), vec2f(1, -1), vec2f(1, 1));
  let corner = CORNERS[index % 6u];
  var first = points[index / 6u * 2u];
  var second = points[index / 6u * 2u + 1u];
  if (u32(first.w) == LIKE_LINE) {
    first = vec4f(getTurned(first.xyz), first.w);
    second = vec4f(getTurned(second.xyz), second.w);
  }
  var a = (uniforms.view * vec4f(first.xyz + instance.xyz, 1.0)).xyz * FORWARD;
  var b = (uniforms.view * vec4f(second.xyz + instance.xyz, 1.0)).xyz * FORWARD;

  // The part behind the camera is cut
  var out: Line;
  if (max(-a.z, -b.z) <= NEAR) {
    out.clip = vec4f(0.0, 0.0, 2.0, 1.0);
    return out;
  }
  if (-a.z < NEAR) {
    a = mix(a, b, (-NEAR - a.z) / (b.z - a.z));
  } else if (-b.z < NEAR) {
    b = mix(b, a, (-NEAR - b.z) / (a.z - b.z));
  }

  let start = uniforms.projection * vec4f(a, 1.0);
  let end = uniforms.projection * vec4f(b, 1.0);
  let along = (end.xy / end.w - start.xy / start.w) * uniforms.resolution;
  let direction = along / max(length(along), 1e-6);
  let across = vec2f(-direction.y, direction.x);
  out.clip = select(start, end, corner.x > 0.5);
  out.clip += vec4f(across * corner.y * uniforms.lineWidth / uniforms.resolution * out.clip.w, 0.0, 0.0);
  out.threshold = getThreshold(select(first.xyz, second.xyz, corner.x > 0.5));
  out.color = u32(first.w);
  out.alpha = instance.w;
  out.place = select(first.xz, second.xz, corner.x > 0.5) + instance.xz;
  return out;
}

@fragment
fn lineFragment(in: Line) -> @location(0) vec4f {
  if (isErased(in.place.y) || (in.color != EDGE_LINE && isInMachine(in.place.x, in.color == AGENT_LINE))) {
    discard;
  }
  // Grids, edges, then what is white and the likes, which are always there
  if ((in.color == 0u && in.threshold > uniforms.green) || (in.color == 1u && in.threshold > uniforms.black)) {
    discard;
  }
  if (in.color >= ANY_LINE) {
    let packed = in.color - ANY_LINE;
    let color = vec3f(vec3u(packed >> 11u, (packed >> 5u) & 63u, packed & 31u)) / vec3f(31.0, 63.0, 31.0);
    return vec4f(color * 2.2, 1.0);
  }
  return vec4f(array(GREEN * 1.1, NEON * 2.6, vec3f(1.4), PINK * 3.0, vec3f(1.4))[in.color], 1.0);
}

@fragment
fn trailFragment(in: Line) -> @location(0) vec4f {
  // It breaks apart, edge by edge, before it is gone
  if (isErased(in.place.y) || in.threshold > in.alpha * 1.6) {
    discard;
  }
  let alpha = 0.2 + 0.6 * in.alpha;
  return vec4f(NEON * 1.5, 1.0) * alpha;
}

// ---- The wall of light behind the agent

struct WallPlace {
  position: vec3f,
  life: f32, // from 1 to 0
  side: vec2f, // half of its thickness
  distance: f32, // from the agent
  unused: f32,
}

struct Wall {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f, // how far from the agent, and how high
  @location(1) life: f32,
  @location(2) @interpolate(flat) is_top: u32,
}

const WALL_HEIGHT = 0.55;

@vertex
fn wallVertex(@builtin(vertex_index) index: u32) -> Wall {
  const CORNERS = array(vec2f(0, 0), vec2f(1, 0), vec2f(0, 1), vec2f(0, 1), vec2f(1, 0), vec2f(1, 1));
  let corner = CORNERS[index % 6u];
  let face = index / 6u % 3u; // left, right, top
  let place = wall[index / 18u + u32(corner.x)];
  let is_top = face == 2u;
  let side = select(f32(face), corner.y, is_top) * 2.0 - 1.0;
  let up = select(corner.y, 1.0, is_top);
  // Its end sinks into the ground
  let height = WALL_HEIGHT * smoothstep(0.0, 0.3, place.life);
  let world = place.position + vec3f(place.side.x * side, 0.01 + up * height, place.side.y * side);
  return Wall(uniforms.projection * uniforms.view * vec4f(world, 1.0), vec2f(place.distance, up), place.life, u32(is_top));
}

@fragment
fn wallFragment(in: Wall) -> @location(0) vec4f {
  let pixel = fwidth(in.uv.y);
  // Reflections that drift inside the glass
  let drift = snoise(vec3f(in.uv.x * 0.7, in.uv.y * 1.2 - in.uv.x * 0.3, uniforms.time * 0.4));
  let reflection = pow(saturate(1.0 - abs(drift)), 10.0) * 0.35;
  let glass = 0.09 + 0.2 * pow(saturate(1.0 - in.uv.y), 3.0) + reflection;
  let edge = max(smoothstep(0.93 - pixel, 0.93 + pixel, in.uv.y), 1.0 - smoothstep(0.03, 0.03 + 2.0 * pixel, in.uv.y));
  // It starts behind the agent, not inside
  let shown = smoothstep(0.05, 0.4, in.uv.x) * smoothstep(0.0, 0.5, in.life);
  if (in.is_top == 1u) {
    return vec4f(SPARK * 2.5, 1.0) * shown;
  }
  return mix(vec4f(GREEN, 1.0) * glass, vec4f(GREEN * 2.0, 1.0) * 0.9, edge) * shown;
}

// ---- The sea: a circuit board without end, that waves like a sheet

const SEA_CELLS = 180u;
const SEA_CELL = 0.5; // near the camera
const SEA_NEAR = 50.0; // cells on each side, then each one is larger than the last
const SEA_GROWTH = 1.13;
const SEA_HEIGHT = 0.1;

fn permute(x: vec4f) -> vec4f {
  let y = (x * 34.0 + 1.0) * x;
  return y - floor(y / 289.0) * 289.0;
}

// Simplex noise by Ian McEwan, Ashima Arts
fn snoise(v: vec3f) -> f32 {
  let i0 = floor(v + dot(v, vec3f(1.0 / 3.0)));
  let x0 = v - i0 + dot(i0, vec3f(1.0 / 6.0));
  let g = step(x0.yzx, x0.xyz);
  let l = 1.0 - g;
  let i1 = min(g.xyz, l.zxy);
  let i2 = max(g.xyz, l.zxy);
  let x1 = x0 - i1 + 1.0 / 6.0;
  let x2 = x0 - i2 + 1.0 / 3.0;
  let x3 = x0 - 0.5;
  let i = i0 - floor(i0 / 289.0) * 289.0;
  let p = permute(permute(permute(
    i.z + vec4f(0.0, i1.z, i2.z, 1.0)) +
    i.y + vec4f(0.0, i1.y, i2.y, 1.0)) +
    i.x + vec4f(0.0, i1.x, i2.x, 1.0));
  let ns = vec3f(2.0 / 7.0, 0.5 / 7.0 - 1.0, 1.0 / 7.0);
  let j = p - 49.0 * floor(p * ns.z * ns.z);
  let xs = floor(j * ns.z);
  let ys = floor(j - 7.0 * xs);
  let x = xs * ns.x + ns.y;
  let y = ys * ns.x + ns.y;
  let h = 1.0 - abs(x) - abs(y);
  let b0 = vec4f(x.xy, y.xy);
  let b1 = vec4f(x.zw, y.zw);
  let s0 = floor(b0) * 2.0 + 1.0;
  let s1 = floor(b1) * 2.0 + 1.0;
  let sh = -step(h, vec4f(0.0));
  let a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  let a1 = b1.xzyw + s1.xzyw * sh.zzww;
  let p0 = normalize(vec3f(a0.xy, h.x));
  let p1 = normalize(vec3f(a0.zw, h.y));
  let p2 = normalize(vec3f(a1.xy, h.z));
  let p3 = normalize(vec3f(a1.zw, h.w));
  var m = max(0.6 - vec4f(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), vec4f(0.0));
  m *= m;
  return 42.0 * dot(m * m, vec4f(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

// Up to the horizon, 535 away
fn getSeaOffset(cells: vec2f) -> vec2f {
  let beyond = max(abs(cells) - SEA_NEAR, vec2f(0.0));
  let far = (pow(vec2f(SEA_GROWTH), beyond) - 1.0) / (SEA_GROWTH - 1.0);
  return sign(cells) * (min(abs(cells), vec2f(SEA_NEAR)) + far) * SEA_CELL;
}

struct Sea {
  @builtin(position) clip: vec4f,
  @location(0) ground: vec2f,
}

@vertex
fn seaVertex(@builtin(vertex_index) index: u32) -> Sea {
  const CORNERS = array(vec2u(0, 0), vec2u(1, 0), vec2u(0, 1), vec2u(0, 1), vec2u(1, 0), vec2u(1, 1));
  let cell = vec2u(index / 6u % SEA_CELLS, index / 6u / SEA_CELLS) + CORNERS[index % 6u];
  // It follows the camera, one cell at a time so the waves stay in place
  let center = floor(uniforms.eye.xz / SEA_CELL) * SEA_CELL;
  let offset = getSeaOffset(vec2f(cell) - f32(SEA_CELLS / 2u));
  var out: Sea;
  out.ground = center + offset;
  // Flat where the cells are too large for waves
  let calm = 1.0 - smoothstep(15.0, 25.0, max(abs(offset.x), abs(offset.y)));
  let wave = snoise(vec3f(out.ground * 0.2, uniforms.time * 0.2)) * SEA_HEIGHT * calm;
  out.clip = uniforms.projection * uniforms.view * vec4f(out.ground.x, wave, out.ground.y, 1.0);
  return out;
}

fn hash2(p: vec2f) -> vec2f {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

struct Circuit {
  distance: f32, // to the closest trace
  along: f32, // where on that trace
  trace: f32, // a random number for each trace
  zone: f32, // and for each zone between them
}

// The borders of a Voronoi diagram, whose distances are along the axes: they only turn by 45 degrees.
fn getCircuit(p: vec2f) -> Circuit {
  let cell = floor(p);
  var closest = 1e6;
  var home: vec2f;
  var homeCell: vec2f;
  for (var i = 0; i < 9; i++) {
    let c = cell + vec2f(f32(i % 3), f32(i / 3)) - 1.0;
    let site = c + 0.15 + 0.7 * hash2(c);
    let d = abs(p - site);
    if (max(d.x, d.y) < closest) {
      closest = max(d.x, d.y);
      home = site;
      homeCell = c;
    }
  }
  let homeSlope = getSlope(p - home);
  var out = Circuit(1e6, 0.0, 0.0, hash2(homeCell + 7.0).x);
  for (var i = 0; i < 9; i++) {
    let c = cell + vec2f(f32(i % 3), f32(i / 3)) - 1.0;
    if (all(c == homeCell)) {
      continue;
    }
    let site = c + 0.15 + 0.7 * hash2(c);
    let d = abs(p - site);
    let slope = length(getSlope(p - site) - homeSlope);
    let distance = (max(d.x, d.y) - closest) / max(slope, 0.01);
    if (distance >= out.distance) {
      continue;
    }
    // The same way from both sides of the trace
    let across = (site - home) * getSign(site.x - home.x);
    out.distance = distance;
    out.along = dot(p, normalize(vec2f(-across.y, across.x)));
    out.trace = hash2(c + homeCell).x;
  }
  return out;
}

fn getSlope(d: vec2f) -> vec2f {
  return select(vec2f(0.0, getSign(d.y)), vec2f(getSign(d.x), 0.0), abs(d.x) > abs(d.y));
}

// How much of a pixel a trace covers
fn getTrace(distance: f32, width: f32, pixel: f32) -> f32 {
  return saturate((width - distance) / pixel + 0.5) * min(2.0 * width / pixel, 1.0);
}

// A dot of light with a tail, now and then
fn getSpark(circuit: Circuit, speed: f32, length: f32) -> f32 {
  let turn = circuit.along * 0.25 + uniforms.time * speed * (0.6 + circuit.trace) + circuit.trace * 17.0;
  let isOn = step(0.45, hash2(vec2f(floor(turn), circuit.trace * 91.0)).x);
  let x = fract(turn);
  return isOn * smoothstep(1.0 - length, 1.0, x) * smoothstep(1.0, 0.985, x);
}

@fragment
fn seaFragment(in: Sea) -> @location(0) vec4f {
  let p = in.ground;
  let pixel = max(length(dpdx(p)), length(dpdy(p)));

  // Wide traces with parallel tracks, whose power comes and goes
  let large = getCircuit(p / 5.0);
  let d = large.distance * 5.0;
  var light = 0.75 * getTrace(d, 0.045, pixel);
  light += 0.55 * getTrace(abs(d - 0.1), 0.014, pixel);
  light += 0.45 * getTrace(abs(d - 0.155), 0.014, pixel);
  light += 0.14 * getTrace(abs(d - 0.24), 0.04, pixel);
  light += 0.07 * getTrace(abs(d - 0.36), 0.03, pixel);
  light *= 0.7 + 0.3 * sin(uniforms.time * 0.6 + large.trace * 40.0);

  // Finer networks, brighter in the zones that are awake
  let awake = smoothstep(0.3, 1.0, 0.5 + 0.5 * sin(uniforms.time * 0.35 + large.zone * 40.0));
  let medium = getCircuit(p / 1.5 + 31.0);
  let small = getCircuit(p / 0.5 + 57.0);
  let mediumTrace = getTrace(medium.distance * 1.5, 0.012, pixel) * (1.0 - smoothstep(0.15, 0.5, pixel));
  let smallTrace = getTrace(small.distance * 0.5, 0.005, pixel) * (1.0 - smoothstep(0.05, 0.17, pixel));
  light += (0.2 + 0.5 * awake) * mediumTrace * step(0.25, medium.trace);
  light += (0.12 + 0.4 * awake) * smallTrace * step(0.2, small.trace);
  let facet = smoothstep(0.8, 1.0, sin(uniforms.time * 0.5 + medium.zone * 60.0));
  light += awake * (0.04 + 0.12 * facet);

  var spark = getSpark(large, 0.22, 0.16) * getTrace(d, 0.05, pixel);
  spark += getSpark(medium, 0.3, 0.12) * mediumTrace;
  spark += 0.7 * getSpark(small, 0.4, 0.2) * smallTrace;

  let horizon = 1.0 - smoothstep(60.0, 450.0, length(in.ground - uniforms.eye.xz));
  let shown = horizon * uniforms.green;
  return mix(vec4f(GREEN, 1.0) * saturate(light) * 0.7, vec4f(SPARK * 4.0, 1.0), saturate(spark)) * shown;
}

// ---- The algorithm: a red wall that erases the world behind the agent

struct Algorithm {
  @builtin(position) clip: vec4f,
  @location(0) place: vec2f,
}

const ALGORITHM_HEIGHT = 1.7;
const ALGORITHM_WIDTH = 40.0;

@vertex
fn algorithmVertex(@builtin(vertex_index) index: u32) -> Algorithm {
  const CORNERS = array(vec2f(-0.5, 0), vec2f(0.5, 0), vec2f(-0.5, 1), vec2f(-0.5, 1), vec2f(0.5, 0), vec2f(0.5, 1));
  let place = CORNERS[index] * vec2f(ALGORITHM_WIDTH, ALGORITHM_HEIGHT);
  let world = vec3f(place, uniforms.algorithm);
  return Algorithm(uniforms.projection * uniforms.view * vec4f(world, 1.0), place);
}

@fragment
fn algorithmFragment(in: Algorithm) -> @location(0) vec4f {
  let height = in.place.y / ALGORITHM_HEIGHT;
  // It scans line by line, in columns of bits that come and go
  let column = floor(in.place.x / 0.12);
  let bit = floor(in.place.y / 0.12 - uniforms.time * (2.0 + 4.0 * hash2(vec2f(column, 3.0)).x));
  let isOn = step(0.6, hash2(vec2f(column, bit)).y);
  let line = 0.5 + 0.5 * sin(in.place.y * 90.0 + uniforms.time * 12.0);
  let edge = 1.0 - smoothstep(0.0, 0.03, abs(in.place.y - 1.0));
  let fade = pow(saturate(1.0 - height), 1.5) * smoothstep(0.5 * ALGORITHM_WIDTH, 7.0, abs(in.place.x));
  let alpha = (0.16 + 0.1 * line + 0.4 * isOn) * fade;
  return vec4f(RED * 1.6, 1.0) * alpha + vec4f(RED * 5.0, 1.0) * edge * fade * 1.4;
}
