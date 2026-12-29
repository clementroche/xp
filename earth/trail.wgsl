// Each grain remembers its last places, and a ribbon that fades goes through them. This code comes
// after draw.wgsl.

const MAX_POINTS = 65; // same as in main.js

struct Trail {
  // From the grain to the end of its trail. Each point is between two places, x and y, z is how far
  // from the first to the second, and w is how much of the grain's color is left.
  points: array<vec4f, MAX_POINTS>,
  background: vec3f,
  slot: f32, // where to write the current place
}

@group(0) @binding(3) var<uniform> trail: Trail;
@group(0) @binding(4) var<storage, read_write> written: array<vec4f>;
@group(0) @binding(5) var<storage, read> places: array<vec4f>; // in the world, so that the spin shows

@compute @workgroup_size(64)
fn remember(@builtin(global_invocation_id) id: vec3u) {
  let count = arrayLength(&grains);
  if (id.x >= count) { return; }
  written[u32(trail.slot) * count + id.x] = vec4f(scene.rotation * grains[id.x].position, 1.0);
}

// Below 0 is where the grain is now
fn getPlace(i: u32, slot: f32) -> vec3f {
  if (slot < 0.0) { return scene.rotation * grains[i].position; }
  return places[u32(slot) * arrayLength(&grains) + i].xyz;
}

fn getDepth(position: vec3f) -> f32 {
  return max(scene.distance - position.z, 0.3);
}

fn getPoint(i: u32, index: i32) -> vec3f {
  let point = trail.points[clamp(index, 0, MAX_POINTS - 1)];
  return mix(getPlace(i, point.x), getPlace(i, point.y), point.z);
}

// In pixels, from the center of the screen
fn project(position: vec3f) -> vec2f {
  return position.xy / (getDepth(position) * scene.pixel);
}

struct Ribbon {
  @builtin(position) clip: vec4f,
  @location(0) side: f32, // from the middle, in pixels
  @location(1) radius: f32, // in pixels
  @location(2) opacity: f32,
  @location(3) @interpolate(flat) ink: vec3f,
}

@vertex
fn trailVertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> Ribbon {
  let index = i32(corner / 2u);
  let position = getPoint(i, index);
  let along = project(getPoint(i, index - 1)) - project(getPoint(i, index + 1));
  let length = length(along);
  let direction = select(vec2f(1.0, 0.0), along / max(length, 1e-4), length > 1e-3);

  let head = scene.rotation * grains[i].position;
  let size = getSize(i, head);

  var out: Ribbon;
  out.radius = scene.radius * size / (scene.pixel * getDepth(position));
  out.opacity = trail.points[index].w * getOpacity(position);
  out.ink = getInk(i);
  out.side = (f32(corner & 1u) * 2.0 - 1.0) * (max(out.radius, 0.5) + 1.0);
  let place = project(position) + vec2f(-direction.y, direction.x) * out.side;
  out.clip = vec4f(place * scene.pixel * scene.scale, 0.0, 1.0);
  if (size < 0.02 || scene.distance - head.z < 0.3) { out.clip = vec4f(0.0, 0.0, 2.0, 1.0); }
  return out;
}

// The brightest wins for lights, the darkest for inks: thousands of trails that add up would burn
@fragment
fn trailFragment(in: Ribbon) -> @location(0) vec4f {
  let alpha = getCoverage(in.radius, abs(in.side)) * in.opacity;
  let lights = trail.background + in.ink * alpha;
  let inks = trail.background * mix(vec3f(1.0), in.ink, alpha);
  return vec4f(mix(inks, lights, scene.additive), 1.0);
}
