// Damped wave equation on a wrapped grid, one height per cell.
// next = (sum of neighbours / 2 - previous) * viscosity, plus a cosine bump under the pointer.
// `previous` is only ever read at the cell being written, so it doubles as the output:
// two buffers, swapped after each step.

override GRID: u32;

struct Params {
  pointer: vec2f, // uv on the sphere, far outside 0..1 when the pointer misses it
  radius: f32,
  viscosity: f32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(1) @binding(0) var<storage, read> current: array<f32>;
@group(1) @binding(1) var<storage, read_write> previous: array<f32>;

const PI = 3.141592653589793;
const FORCE = 0.28;

fn height(x: u32, y: u32) -> f32 {
  return current[(y % GRID) * GRID + x % GRID];
}

@compute @workgroup_size(8, 8)
fn step(@builtin(global_invocation_id) id: vec3u) {
  let x = id.x;
  let y = id.y;
  let i = y * GRID + x;

  let neighbours = height(x + 1, y) + height(x + GRID - 1, y) + height(x, y + 1) + height(x, y + GRID - 1);
  let next = (neighbours * 0.5 - previous[i]) * params.viscosity;

  let uv = (vec2f(id.xy) + 0.5) / f32(GRID);
  var offset = uv - params.pointer;
  offset.x -= round(offset.x); // the bump wraps around the sphere too
  let phase = min(length(offset) / params.radius, 1.0) * PI;

  previous[i] = next + (cos(phase) + 1.0) * FORCE;
}
