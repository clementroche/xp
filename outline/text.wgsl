struct Letter {
  position: vec2f, // CSS pixels
  size: f32,
  angle: f32,
  cell: vec2f, // its corner in the texture
  seen: array<vec4f, 3>, // where to look for something in front of it: CSS pixels, then depth
}

struct Uniforms {
  size: vec2f, // CSS pixels
  counts: vec2f, // letters of the last shape, and of this one
  change: f32, // from one to the other, 0 to 1
  cell: f32, // of the texture
  cellSize: f32, // ems
  hidden: f32, // size of the letters behind the shape
  ink: vec3f,
  bend: f32, // of their way
  delay: f32, // of the last one to leave
}

struct Camera {
  eye: vec3f,
  focal: f32,
  right: vec3f,
  near: f32,
  up: vec3f,
  far: f32,
  forward: vec3f,
  size: vec2f,
  center: vec2f,
}

@group(0) @binding(0) var<uniform> camera: Camera;

// The shape is only in the depth
@vertex
fn vertexShape(@location(0) position: vec3f) -> @builtin(position) vec4f {
  let local = position - camera.eye;
  let depth = dot(local, camera.forward);
  let offset = camera.center * 2 / camera.size - 1;
  let screen = vec2f(dot(local, camera.right), dot(local, camera.up)) * camera.focal * 2 / camera.size;
  return vec4f(
    screen + vec2f(offset.x, -offset.y) * depth,
    camera.far * (depth - camera.near) / (camera.far - camera.near),
    depth,
  );
}

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var<storage, read> lastLetters: array<Letter>;
@group(0) @binding(2) var<storage, read> letters: array<Letter>;
@group(0) @binding(3) var lastDepth: texture_depth_2d;
@group(0) @binding(4) var depth: texture_depth_2d;
@group(0) @binding(5) var alphabet: texture_2d<f32>;
@group(0) @binding(6) var linear: sampler;

const LOOKS = 9;

fn isClear(map: texture_depth_2d, seen: vec3f) -> f32 {
  let size = vec2f(textureDimensions(map));
  let pixel = clamp(seen.xy / uniforms.size * size, vec2f(0), size - 1);
  return step(seen.z, textureLoad(map, vec2u(pixel), 0));
}

// How much of the letter nothing hides: it shrinks as it goes behind
fn visibility(map: texture_depth_2d, letter: Letter) -> f32 {
  var clear = 0.0;
  for (var i = 0; i < LOOKS; i++) {
    let along = f32(i) / f32(LOOKS - 1) * 2;
    let side = min(u32(along), 1);
    clear += isClear(map, mix(letter.seen[side].xyz, letter.seen[side + 1].xyz, along - f32(side)));
  }
  return mix(uniforms.hidden, 1, smoothstep(0.25, 0.9, clear / f32(LOOKS)));
}

struct Fragment {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

fn random(seed: f32) -> f32 {
  return fract(sin(seed * 12.9898) * 43758.5453);
}

@vertex
fn vertexLetter(@builtin(vertex_index) vertex: u32, @builtin(instance_index) index: u32) -> Fragment {
  let corner = vec2f(f32(vertex & 1), f32(vertex >> 1));
  var letter = letters[index];
  var size = 0.0;
  if (f32(index) < uniforms.counts.y) {
    size = letter.size * visibility(depth, letter);
  }

  if (uniforms.change < 1) {
    var before = lastLetters[index];
    var sizeBefore = 0.0;
    if (f32(index) < uniforms.counts.x) {
      sizeBefore = before.size * visibility(lastDepth, before);
    }
    // One without a pair stays in place, and so does a hidden one
    if (sizeBefore < 1) { before.position = letter.position; before.angle = letter.angle; }
    if (size < 1) { letter.position = before.position; letter.angle = before.angle; }

    let delay = random(f32(index)) * uniforms.delay;
    let linearTime = clamp((uniforms.change - delay) / (1 - uniforms.delay), 0, 1);
    let time = linearTime * linearTime * linearTime * (linearTime * (linearTime * 6 - 15) + 10);
    let way = letter.position - before.position;
    let bend = vec2f(-way.y, way.x) * (random(f32(index) + 0.5) - 0.5) * uniforms.bend;
    let turn = atan2(sin(letter.angle - before.angle), cos(letter.angle - before.angle));
    letter.position = before.position + way * time + bend * sin(time * 3.14159265);
    letter.angle = before.angle + turn * time;
    size = mix(sizeBefore, size, time);
    if (time < 0.5) { letter.cell = before.cell; }
  }

  let local = (corner - 0.5) * size * uniforms.cellSize;
  let c = cos(letter.angle);
  let s = sin(letter.angle);
  let position = letter.position + vec2f(local.x * c - local.y * s, local.x * s + local.y * c);
  let clip = position / uniforms.size * 2 - 1;
  return Fragment(vec4f(clip.x, -clip.y, 0, 1), letter.cell + corner * uniforms.cell);
}

@fragment
fn fragmentLetter(fragment: Fragment) -> @location(0) vec4f {
  return vec4f(uniforms.ink, textureSample(alphabet, linear, fragment.uv).a);
}
