// Draws the porcelain flat, to know which point of it each point of the light maps is.

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) place: vec3f,
  @location(1) normal: vec3f,
  @location(2) @interpolate(flat) part: f32,
}

override SIZE: f32 = 512.0;

@vertex
fn unfold_vertex(
  @location(0) position: vec3f,
  @location(1) u: f32,
  @location(2) normal: vec3f,
  @location(3) v: f32,
  @builtin(instance_index) instance: u32,
) -> Varyings {
  let layer = instance % 4u;
  let part = f32(instance / 4u);
  var uv = vec2f(u, v);
  if (layer == 2u) {
    let strip = floor(v * 0.5);
    uv.y = (3.0 + (v - strip * 2.0) * 10.0 + strip * 16.0) / SIZE;
  }
  return Varyings(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), position, normal, part);
}

struct Texel {
  @location(0) place: vec4f,
  @location(1) normal: vec4f,
}

@fragment
fn unfold_fragment(in: Varyings) -> Texel {
  return Texel(vec4f(in.place, in.part + 1.0), vec4f(normalize(in.normal), 0.0));
}
