// Damped wave equation running directly on the vertices of the sphere, one height per vertex.
// Neighbours are weighted by where they really are, so ripples spread evenly in all directions
// and the mesh doesn't show through.
// `previous` is only ever read at the vertex being written, so it doubles as the output:
// two buffers, swapped after each step.

struct Params {
  pointer: vec3f, // direction from the centre of the sphere, zero when the pointer misses it
  radius: f32,    // of the bump, in radians
  carry: f32,
  damping: f32,
  force: f32,
  speed: f32, // squared, in radians per step
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read> neighbours: array<array<u32, 6>>;
@group(0) @binding(3) var<storage, read> stencils: array<array<vec4f, 6>>; // slope, curvature
@group(1) @binding(0) var<storage, read> current: array<f32>;
@group(1) @binding(1) var<storage, read_write> previous: array<f32>;

const PI = 3.141592653589793;

@compute @workgroup_size(64)
fn step(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&current)) {
    return;
  }

  // 12 vertices only have 5 neighbours, their last slot points back to themselves
  var curvature = 0.0;
  for (var k = 0u; k < 6; k++) {
    curvature += (current[neighbours[i][k]] - current[i]) * stencils[i][k].w;
  }
  let next = (2.0 * current[i] + curvature * params.speed) * params.carry - previous[i] * params.damping;

  // chord length is close enough to the angle at this size, and precise near zero
  let phase = min(distance(positions[i].xyz, params.pointer) / params.radius, 1.0) * PI;

  previous[i] = next + (cos(phase) + 1.0) * params.force;
}
