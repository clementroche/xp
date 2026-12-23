// Damped wave equation in a volume around the liquid, which only shows where there is liquid. This
// way ripples don't care what shape it has, or that the shape changes.
// `previous` is only ever read at the cell being written, so it doubles as the output: two
// buffers, swapped after each step.

struct Params {
  size: vec3u, // in cells
  cell: f32,
  center: vec3f,
  radius: f32, // of the bump
  carry: f32,
  damping: f32,
  force: f32,
  speed: f32, // squared, in cells per step
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> touch: vec4f;
@group(1) @binding(0) var<storage, read> current: array<f32>;
@group(1) @binding(1) var<storage, read_write> previous: array<f32>;
@group(1) @binding(2) var output: texture_storage_3d<rgba16float, write>;

const PI = 3.141592653589793;

fn index(p: vec3u) -> u32 { return p.x + params.size.x * (p.y + params.size.y * p.z); }

@compute @workgroup_size(4, 4, 4)
fn step(@builtin(global_invocation_id) id: vec3u) {
  // the borders stay still
  if (any(id == vec3u(0)) || any(id >= params.size - 1)) {
    return;
  }

  let i = index(id);
  let sum = current[i - 1] + current[i + 1]
    + current[i - params.size.x] + current[i + params.size.x]
    + current[i - params.size.x * params.size.y] + current[i + params.size.x * params.size.y];
  let curvature = sum - 6.0 * current[i];
  var next = (2.0 * current[i] + curvature * params.speed) * params.carry - previous[i] * params.damping;

  let position = (vec3f(id) + 0.5 - vec3f(params.size) * 0.5) * params.cell + params.center;
  let phase = min(distance(position, touch.xyz) / params.radius, 1.0) * PI;
  next += (cos(phase) + 1.0) * params.force * touch.w;
  previous[i] = next;
}

// Textures can be sampled smoothly, buffers can't.
@compute @workgroup_size(4, 4, 4)
fn copy(@builtin(global_invocation_id) id: vec3u) {
  if (all(id < params.size)) {
    textureStore(output, id, vec4f(current[index(id)], 0.0, 0.0, 0.0));
  }
}
