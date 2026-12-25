// The picture, torn down to the paper, with a grey print of it further inside.
// Needs noise.wgsl.

@group(0) @binding(0) var linear: sampler;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var paper: texture_2d<f32>;
@group(0) @binding(3) var map: texture_2d<f32>;

const SHIFT = vec2f(0.01, -0.01); // of the grey print, which slides back as it heals
const DRAG = 0.05; // how far the flow drags the picture
const PAPER_THRESHOLD = 0.15; // of the flow, where it starts to tear
const PRINT_THRESHOLD = 0.3;
const SOFTNESS = 0.02;
const ROUGHNESS = 0.5;
const NOISE_SCALE = 15.0;

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Varyings {
  let uv = vec2f(f32((index << 1) & 2), f32(index & 2));
  return Varyings(vec4f(uv.x * 2 - 1, 1 - uv.y * 2, 0, 1), uv);
}

fn tearPicture(color: vec3f, sheet: vec3f, print: f32, paper: f32) -> vec4f {
  let grey = dot(color, vec3f(0.299, 0.587, 0.114)) * sheet;
  return vec4f(mix(color, mix(sheet, grey, print), paper), 1);
}

@fragment
fn cursormap(@location(0) uv: vec2f) -> @location(0) vec4f {
  let tear = textureSample(map, linear, uv).rg;
  let color = textureSample(picture, linear, uv + tear.r * SHIFT).rgb;
  let sheet = textureSample(paper, linear, uv).rgb;
  let amount = saturate(tear * tear * 10);
  return tearPicture(color, sheet, amount.r, amount.g);
}

// The edges stay sharp and close in as the flow fades
@fragment
fn flowmap(@location(0) uv: vec2f) -> @location(0) vec4f {
  let flow = textureSample(map, linear, uv).rgb;
  let color = textureSample(picture, linear, uv - flow.rg * DRAG).rgb;
  let sheet = textureSample(paper, linear, uv).rgb;
  if (flow.b < PAPER_THRESHOLD / 2) {
    return vec4f(color, 1);
  }

  let strength = flow.b * (1 + ROUGHNESS * vec2f(
    fbm(vec3f(uv * NOISE_SCALE, 1)),
    fbm(vec3f(uv * NOISE_SCALE, 0)),
  ));
  let threshold = vec2f(PRINT_THRESHOLD, PAPER_THRESHOLD);
  let amount = smoothstep(threshold, threshold + SOFTNESS, strength);
  return tearPicture(color, sheet, amount.r, amount.g);
}
