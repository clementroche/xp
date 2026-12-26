struct Uniforms {
  seed: f32,
  grain: f32, // pixels
  bloom: f32,
  fade: f32,
  dark: f32, // 1 for the factory, 0 for the white introduction
  shock: f32, // from 1 to 0 after a hit
}

@group(0) @binding(0) var smooth_sampler: sampler;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var<uniform> uniforms: Uniforms;
@group(0) @binding(3) var glow: texture_2d<f32>;

const NOISE = 0.1;
// In pixels, for a height of 1080
const FRINGE = 2.2;
const SHOCK_FRINGE = 16.0;
const BLUR = 5.0;
const BLUR_SAMPLES = 8;

struct Screen {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn screenVertex(@builtin(vertex_index) index: u32) -> Screen {
  let uv = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return Screen(vec4f(uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0), uv);
}

// One pixel that is not a number would turn the whole bloom black. Its bits tell, comparisons may be optimised away.
fn getSource(uv: vec2f) -> vec3f {
  let color = textureSampleLevel(source, smooth_sampler, uv, 0.0).rgb;
  let is_number = (bitcast<vec3u>(color) & vec3u(0x7f800000u)) != vec3u(0x7f800000u);
  return clamp(select(vec3f(0.0), color, is_number), vec3f(0.0), vec3f(64.0));
}

// The bloom is a chain of smaller and smaller pictures, each one blurred by the way down and the way up.
// After Jorge Jimenez, Next Generation Post Processing in Call of Duty: Advanced Warfare.
@fragment
fn downFragment(in: Screen) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(source));
  let uv = in.uv;
  var color = getSource(uv) * 0.125;
  for (var i = 0u; i < 4u; i++) {
    let corner = vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0;
    let side = select(vec2f(corner.x, 0.0), vec2f(0.0, corner.x), i > 1u);
    color += getSource(uv + corner * t) * 0.125;
    color += getSource(uv + corner * 2.0 * t) * 0.03125;
    color += getSource(uv + side * 2.0 * t) * 0.0625;
  }
  return vec4f(color, 1.0);
}

@fragment
fn upFragment(in: Screen) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(source));
  var color = vec3f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      color += getSource(in.uv + vec2f(f32(x), f32(y)) * t) * f32((2 - abs(x)) * (2 - abs(y))) / 16.0;
    }
  }
  return vec4f(color, 1.0);
}

fn random(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// Light that is too strong for the screen burns to white
fn getBurnt(color: vec3f) -> vec3f {
  let most = max(max(color.r, color.g), color.b);
  return mix(color / max(most, 1.0), vec3f(1.0), 1.0 - exp(-max(most - 1.4, 0.0) * 0.5));
}

@fragment
fn finalFragment(in: Screen) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(source));
  let pixel = size.y / 1080.0 / size;
  let center = in.uv - 0.5;

  // The lens: its colours come apart, and what is far from the agent is out of focus
  let fringe = center * 2.0 * (FRINGE + SHOCK_FRINGE * uniforms.shock) * pixel;
  let blur = BLUR * smoothstep(0.2, 0.62, length(center * vec2f(0.75, 1.15))) * uniforms.dark * pixel;
  var color = vec3f(0.0);
  for (var i = 0; i < BLUR_SAMPLES; i++) {
    let angle = f32(i) * 2.399963;
    let uv = in.uv + vec2f(cos(angle), sin(angle)) * sqrt((f32(i) + 0.5) / f32(BLUR_SAMPLES)) * blur;
    color += vec3f(getSource(uv + fringe).r, getSource(uv).g, getSource(uv - fringe).b) / f32(BLUR_SAMPLES);
  }
  color += textureSampleLevel(glow, smooth_sampler, in.uv, 0.0).rgb * uniforms.bloom;
  color = getBurnt(color) * (1.0 - 0.9 * uniforms.dark * dot(center, center));

  let noise = random(floor(in.position.xy / uniforms.grain) + uniforms.seed * 1000.0) - 0.5;
  return vec4f(saturate(color - noise * NOISE) * (1.0 - uniforms.fade), 1.0);
}
