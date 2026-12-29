// Motion blur: the previous frame stays, a bit fainter, and the current one is written on top.

struct Blur {
  background: vec3f,
  opacity: f32, // of the previous frame
  additive: f32,
}

@group(0) @binding(0) var<uniform> blur: Blur;
@group(0) @binding(1) var current: texture_2d<f32>;
@group(0) @binding(2) var previous: texture_2d<f32>;

struct Pixel {
  @location(0) screen: vec4f,
  @location(1) kept: vec4f, // the previous frame of the next one
}

@vertex
fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32(i & 1u), f32(i >> 1u)) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fragment(@builtin(position) position: vec4f) -> Pixel {
  let pixel = vec2i(position.xy);
  let grains = saturate(textureLoad(current, pixel, 0).rgb);
  let trail = mix(blur.background, textureLoad(previous, pixel, 0).rgb, blur.opacity);
  // The brightest wins for lights, the darkest for inks. Adding them up would burn whatever stays
  // still, frame after frame.
  let color = vec4f(select(min(grains, trail), max(grains, trail), blur.additive > 0.5), 1.0);
  return Pixel(color, color);
}
