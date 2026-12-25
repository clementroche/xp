// The picture, torn down to the paper, with a grey print of it further inside.
// Needs noise.wgsl.

@group(0) @binding(0) var linear: sampler;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var paper: texture_2d<f32>;
@group(0) @binding(3) var tear: texture_2d<f32>;

const LIMIT = 0.2; // the same as in tear.wgsl
const PRINT_RADIUS = 0.1; // of the height of the picture
const PAPER_RADIUS = 0.125;
const ROUGHNESS = 0.2; // of the edges
const NOISE_SCALE = 15.0;
const SHIFT = vec2f(0.01, -0.01); // of the grey print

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
  let depth = textureSample(tear, linear, uv).r;
  let color = textureSample(picture, linear, uv).rgb;
  let shifted = textureSample(picture, linear, uv + SHIFT).rgb;
  let sheet = textureSample(paper, linear, uv).rgb;
  let pixel = fwidth(uv.y);
  if (depth == 0) {
    return vec4f(color, 1);
  }

  let distance = (LIMIT - depth) * (1 + ROUGHNESS * vec2f(
    fbm(vec3f(uv * NOISE_SCALE, 1)),
    fbm(vec3f(uv * NOISE_SCALE, 0)),
  ));
  // Sharp at any size: the edges are one pixel wide
  let torn = saturate((vec2f(PRINT_RADIUS, PAPER_RADIUS) - distance) / pixel + 0.5);
  let print = dot(shifted, vec3f(0.299, 0.587, 0.114)) * sheet;
  return vec4f(mix(color, mix(sheet, print, torn.r), torn.g), 1);
}
