// Adds segments to a map of the plaque: how far each point is from the closest groove. Kept as a
// distance, the grooves stay sharp however close the camera gets.

struct Map {
  half: vec2f, // half of what it covers, in mm
  center: vec2f,
  range: f32, // mm that the map covers, half of them on each side of the edge of a groove
}

@group(0) @binding(0) var<uniform> map: Map;

struct Segment {
  @location(0) a: vec3f, // position and radius
  @location(1) b: vec3f,
}

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) point: vec2f,
  @location(1) @interpolate(flat) a: vec3f,
  @location(2) @interpolate(flat) b: vec3f,
  @location(3) @interpolate(flat) heat: f32,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, segment: Segment) -> Varyings {
  return place(index, segment, 1);
}

@vertex
fn heatedVertex(
  @builtin(vertex_index) index: u32,
  segment: Segment,
  @location(2) heat: f32,
) -> Varyings {
  return place(index, segment, heat);
}

fn place(index: u32, segment: Segment, heat: f32) -> Varyings {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u)) * 2 - 1;
  let line = segment.b.xy - segment.a.xy;
  let size = length(line);
  let along = select(vec2f(1, 0), line / size, size > 1e-4);
  let across = vec2f(-along.y, along.x);
  let margin = max(segment.a.z, segment.b.z) + map.range / 2;
  let point = (segment.a.xy + segment.b.xy) / 2
    + along * corner.x * (size / 2 + margin)
    + across * corner.y * margin;
  return Varyings(vec4f((point - map.center) / map.half, 0, 1), point, segment.a, segment.b, heat);
}

fn depthInside(point: vec2f, a: vec3f, b: vec3f) -> f32 {
  let line = b.xy - a.xy;
  let t = saturate(dot(point - a.xy, line) / max(dot(line, line), 1e-8));
  return mix(a.z, b.z, t) - distance(point, a.xy + line * t);
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  return vec4f(0.5 + depthInside(in.point, in.a, in.b) / map.range);
}

// The metal is bright where it has just been cut
@fragment
fn fresh(in: Varyings) -> @location(0) vec4f {
  return vec4f(1 - smoothstep(0.2, 0.7, -depthInside(in.point, in.a, in.b)));
}

// Both, for the lines that move
@fragment
fn heated(in: Varyings) -> @location(0) vec4f {
  let depth = depthInside(in.point, in.a, in.b);
  return vec4f(0.5 + depth / map.range, in.heat * (1 - smoothstep(0.05, 0.25, -depth)), 0, 0);
}

@vertex
fn everywhere(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(f32(index & 1u) * 4 - 1, f32(index >> 1u) * 4 - 1, 0, 1);
}

@fragment
fn fade() -> @location(0) vec4f {
  return vec4f(0);
}
