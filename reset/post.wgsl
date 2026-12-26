struct Uniforms {
  seed: f32,
  grain: f32, // pixels
  bloom: f32,
  fade: f32,
}

@group(0) @binding(0) var smooth_sampler: sampler;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var<uniform> uniforms: Uniforms;
@group(0) @binding(3) var glow: texture_2d<f32>;

override HORIZONTAL = true;

const NOISE = 0.1;
const RADIUS = 14;
const SIGMA = 5.0; // 20 pixels for a height of 1080

struct Screen {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn screenVertex(@builtin(vertex_index) index: u32) -> Screen {
  let uv = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return Screen(vec4f(uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0), uv);
}

// The brightest parts shine the most
@fragment
fn brightFragment(in: Screen) -> @location(0) vec4f {
  let texel = fwidth(in.uv) / 8.0;
  var color = vec3f(0.0);
  for (var y = -3.0; y <= 3.0; y += 2.0) {
    for (var x = -3.0; x <= 3.0; x += 2.0) {
      let c = textureSampleLevel(source, smooth_sampler, in.uv + vec2f(x, y) * texel, 0.0).rgb;
      color += c * smoothstep(0.0, 1.0, dot(c, vec3f(0.2126, 0.7152, 0.0722))) / 16.0;
    }
  }
  return vec4f(color, 1.0);
}

@fragment
fn blurFragment(in: Screen) -> @location(0) vec4f {
  let texel = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), HORIZONTAL) / vec2f(textureDimensions(source));
  var color = vec3f(0.0);
  var total = 0.0;
  for (var i = -RADIUS; i <= RADIUS; i++) {
    let weight = exp(-f32(i * i) / (2.0 * SIGMA * SIGMA));
    color += textureSampleLevel(source, smooth_sampler, in.uv + f32(i) * texel, 0.0).rgb * weight;
    total += weight;
  }
  return vec4f(color / total, 1.0);
}

fn random(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

@fragment
fn finalFragment(in: Screen) -> @location(0) vec4f {
  let noise = random(floor(in.position.xy / uniforms.grain) + uniforms.seed * 1000.0) - 0.5;
  let color = saturate(textureSampleLevel(source, smooth_sampler, in.uv, 0.0).rgb - noise * NOISE);
  let light = textureSampleLevel(glow, smooth_sampler, in.uv, 0.0).rgb * uniforms.bloom;
  return vec4f((color + light - color * light) * (1.0 - uniforms.fade), 1.0);
}
