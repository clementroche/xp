// The picture, torn down to the paper, with a grey print of it further inside.

@group(0) @binding(0) var linear: sampler;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var paper: texture_2d<f32>;
@group(0) @binding(3) var tearMap: texture_2d<f32>;

const SHIFT = vec2f(0.01, -0.01); // of the grey print, which slides back as it heals

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Varyings {
  let uv = vec2f(f32((index << 1) & 2), f32(index & 2));
  return Varyings(vec4f(uv.x * 2 - 1, 1 - uv.y * 2, 0, 1), uv);
}

@fragment
fn fragment(@location(0) uv: vec2f) -> @location(0) vec4f {
  let tear = textureSample(tearMap, linear, uv).rg;
  let color = textureSample(picture, linear, uv + tear.r * SHIFT).rgb;
  let sheet = textureSample(paper, linear, uv).rgb;
  let print = dot(color, vec3f(0.299, 0.587, 0.114)) * sheet;

  let amount = saturate(tear * tear * 10);
  return vec4f(mix(color, mix(sheet, print, amount.r), amount.g), 1);
}
