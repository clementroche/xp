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
  dotsHeight: f32,
  dotsSpacing: f32,
}

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var smooth_sampler: sampler;
@group(0) @binding(2) var post_textures: texture_2d_array<f32>;
@group(0) @binding(3) var sign_texture: texture_2d<f32>;
@group(0) @binding(4) var terminal_texture: texture_2d<f32>;
@group(0) @binding(5) var<storage, read> points: array<vec4f>; // two per line, w is the colour

const PI = 3.14159265;
const GREEN = vec3f(0.184, 0.941, 0.0);

// Keep in sync with MATERIAL in level.js
const METAL = 0u;
const IS_GREEN = 1u;
const POST = 2u;
const SIGN = 3u;
const TERMINAL = 4u;
const BODY = 5u;
const PAPER = 7u;
const PHONE = 8u;

// The only light shines straight down
const LIGHT = vec3f(0.0, 1.0, 0.0);
const LIGHT_COLOR = GREEN * 0.5;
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
  out.world = position + instance.xyz;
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
  let post = textureSample(post_textures, smooth_sampler, in.uv, in.layer).rgb;
  let sign = textureSample(sign_texture, smooth_sampler, in.uv).rgb;
  let terminal = textureSample(terminal_texture, smooth_sampler, in.uv).rgb;
  let toEye = normalize(uniforms.eye - in.world);

  let feed = getFeed(in.world);

  switch in.material {
    case METAL: {
      return vec4f(getMetal(normalize(in.normal), toEye) * uniforms.solid, 1.0);
    }
    case IS_GREEN: {
      if (in.threshold > uniforms.green) {
        discard;
      }
      return vec4f(GREEN, 1.0);
    }
    case POST: {
      return vec4f(post, 1.0);
    }
    case SIGN: {
      return vec4f(sign * uniforms.solid, 1.0);
    }
    case TERMINAL: {
      return vec4f(terminal * uniforms.solid, 1.0);
    }
    case BODY: {
      var normal = normalize(facet);
      normal *= getSign(dot(normal, toEye));
      return vec4f(LIGHT_COLOR * saturate(dot(normal, LIGHT)), 1.0);
    }
    case PAPER: {
      return vec4f(vec3f(mix(0.84, 0.97, in.normal.y * 0.5 + 0.5)), 1.0);
    }
    case PHONE: {
      return vec4f(feed, 1.0);
    }
    default: {
      return vec4f(1.0);
    }
  }
}

// The screen of the phone: posts that scroll forever, as outlines
const FEED_SPEED = 0.35;
const FEED_STEP = 0.62; // between two posts

fn getBox(p: vec2f, size: vec2f) -> f32 {
  let d = abs(p) - size;
  return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0);
}

fn getFeed(world: vec3f) -> vec3f {
  let y = (world.y - uniforms.time * FEED_SPEED) / FEED_STEP;
  let p = vec2f(world.x, (fract(y) - 0.5) * FEED_STEP);
  let frame = abs(getBox(p, vec2f(0.34, 0.26)));
  let portrait = abs(length(p - vec2f(-0.25, 0.17)) - 0.045);
  let name = getBox(p - vec2f(0.0, 0.17), vec2f(0.14, 0.004));
  let picture = abs(getBox(p - vec2f(0.0, -0.06), vec2f(0.29, 0.14)));
  let distance = min(min(frame, portrait), min(name, picture));
  let pixel = length(fwidth(world.xy));
  return GREEN * (1.0 - smoothstep(0.004, 0.004 + pixel, distance));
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
}

const NEAR = 0.1;
const FORWARD = 0.9995; // drawn a bit closer than the surface that they are on

@vertex
fn lineVertex(
  @builtin(vertex_index) index: u32,
  @location(0) instance: vec4f, // where, and how visible trails are
) -> Line {
  const CORNERS = array(vec2f(0, -1), vec2f(1, -1), vec2f(0, 1), vec2f(0, 1), vec2f(1, -1), vec2f(1, 1));
  let corner = CORNERS[index % 6u];
  let first = points[index / 6u * 2u];
  let second = points[index / 6u * 2u + 1u];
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
  return out;
}

@fragment
fn lineFragment(in: Line) -> @location(0) vec4f {
  // Green, black, white
  if ((in.color == 0u && in.threshold > uniforms.green) || (in.color == 1u && in.threshold > uniforms.black)) {
    discard;
  }
  return vec4f(array(GREEN, vec3f(0.0), vec3f(1.0))[in.color], 1.0);
}

@fragment
fn trailFragment(in: Line) -> @location(0) vec4f {
  // It breaks apart, edge by edge, before it is gone
  if (in.threshold > in.alpha * 1.6) {
    discard;
  }
  let alpha = 0.2 + 0.6 * in.alpha;
  return vec4f(GREEN, 1.0) * alpha;
}

// ---- The light that a dash leaves on the ground, from the last position to the new one

const PATH_WIDTH = 0.36;

struct Path {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) alpha: f32,
}

@vertex
fn pathVertex(@builtin(vertex_index) index: u32, @location(0) instance: vec4f) -> Path {
  const CORNERS = array(vec2f(0, -1), vec2f(1, -1), vec2f(0, 1), vec2f(0, 1), vec2f(1, -1), vec2f(1, 1));
  let corner = CORNERS[index % 6u];
  let start = points[index / 6u * 2u].xyz;
  let end = points[index / 6u * 2u + 1u].xyz;
  let along = (end - start).xz;
  let across = vec2f(-along.y, along.x) / max(length(along), 1e-6) * corner.y * PATH_WIDTH / 2.0;
  let world = mix(start, end, corner.x) + vec3f(across.x, 0.03, across.y);
  return Path(uniforms.projection * uniforms.view * vec4f(world, 1.0), corner, instance.w);
}

@fragment
fn pathFragment(in: Path) -> @location(0) vec4f {
  // Its end catches up with the agent
  let shown = smoothstep(0.0, 0.3, in.uv.x * 0.7 + in.alpha * 1.3 - 0.7);
  let edge = smoothstep(0.78, 0.85, abs(in.uv.y));
  return vec4f(GREEN, 1.0) * mix(0.3, 1.0, edge) * shown * sqrt(in.alpha);
}

// ---- Dots on the ground, that wave like a sheet

const DOTS_SIZE = 50.0;
const DOTS_CELLS = 100u;
const DOTS_RADIUS = 0.2;
const DOTS_HEIGHT = 0.1;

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

struct Dots {
  @builtin(position) clip: vec4f,
  @location(0) ground: vec2f,
}

@vertex
fn dotsVertex(@builtin(vertex_index) index: u32) -> Dots {
  const CORNERS = array(vec2u(0, 0), vec2u(1, 0), vec2u(0, 1), vec2u(0, 1), vec2u(1, 0), vec2u(1, 1));
  let cell = vec2u(index / 6u % DOTS_CELLS, index / 6u / DOTS_CELLS) + CORNERS[index % 6u];
  let size = DOTS_SIZE / f32(DOTS_CELLS);
  // It follows the camera, one cell at a time so the waves stay in place
  let center = floor(uniforms.eye.xz / size) * size;
  var out: Dots;
  out.ground = center + vec2f(cell) * size - DOTS_SIZE / 2.0;
  let wave = snoise(vec3f(out.ground * 0.2, uniforms.time * 0.2)) * DOTS_HEIGHT;
  out.clip = uniforms.projection * uniforms.view * vec4f(out.ground.x, uniforms.dotsHeight + wave, out.ground.y, 1.0);
  return out;
}

@fragment
fn dotsFragment(in: Dots) -> @location(0) vec4f {
  let diagonal = vec2f(in.ground.x + in.ground.y, in.ground.y - in.ground.x) * sqrt(0.5) / uniforms.dotsSpacing;
  let distance = length(fract(diagonal) * 2.0 - 1.0);
  let blur = 2.0 * max(length(dpdx(diagonal)), length(dpdy(diagonal)));
  let edge = blur * 0.5;
  let shape = 1.0 - smoothstep(DOTS_RADIUS - edge, DOTS_RADIUS + edge, distance);
  // Far away they are smaller than a pixel, and only their average is left
  let average = PI * DOTS_RADIUS * DOTS_RADIUS / 4.0;
  let alpha = mix(shape, average, smoothstep(0.6, 1.4, blur)) * uniforms.green;
  return vec4f(GREEN * alpha, alpha);
}

// ---- Checkpoints, four walls of light

struct Checkpoint {
  @builtin(position) clip: vec4f,
  @location(0) height: f32,
  @location(1) color: vec3f,
}

const CHECKPOINT_SIZE = 0.95;

@vertex
fn checkpointVertex(
  @builtin(vertex_index) index: u32,
  @location(0) instance: vec4f, // where, and how green
) -> Checkpoint {
  const CORNERS = array(vec2f(-0.5, -0.5), vec2f(0.5, -0.5), vec2f(-0.5, 0.5), vec2f(-0.5, 0.5), vec2f(0.5, -0.5), vec2f(0.5, 0.5));
  const TURNS = array(vec2f(1, 0), vec2f(0, 1), vec2f(-1, 0), vec2f(0, -1));
  let corner = CORNERS[index % 6u];
  let turn = TURNS[index / 6u];
  let local = vec3f(corner.x * turn.x + 0.5 * turn.y, corner.y, 0.5 * turn.x - corner.x * turn.y);
  var out: Checkpoint;
  out.clip = uniforms.projection * uniforms.view * vec4f(instance.xyz + local * CHECKPOINT_SIZE, 1.0);
  out.height = corner.y;
  out.color = mix(vec3f(1.0), vec3f(0.0, 1.0, 0.0), instance.w);
  return out;
}

@fragment
fn checkpointFragment(in: Checkpoint) -> @location(0) vec4f {
  let alpha = saturate(-in.height * sqrt(2.0)) * uniforms.solid;
  return vec4f(in.color * alpha, alpha);
}
