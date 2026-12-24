// Bloom over five sizes, then colours that drift apart towards the edges of the screen.

@group(0) @binding(0) var linear: sampler;
@group(1) @binding(0) var source: texture_2d<f32>;
@group(2) @binding(0) var bloom1: texture_2d<f32>;
@group(2) @binding(1) var bloom2: texture_2d<f32>;
@group(2) @binding(2) var bloom3: texture_2d<f32>;
@group(2) @binding(3) var bloom4: texture_2d<f32>;
@group(2) @binding(4) var bloom5: texture_2d<f32>;

override RADIUS = 3.0;
override HORIZONTAL = true;

const BLOOM = 0.75;
const SHIFT = 1.0 / 40.0;
const KNEE = 0.7;

struct Varyings {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn fullscreen(@builtin(vertex_index) index: u32) -> Varyings {
  let uv = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return Varyings(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), uv);
}

// The width of the kernel is in texels of the target, the source can be twice as large.
@fragment
fn blur(in: Varyings) -> @location(0) vec4f {
  let texel = fwidth(in.uv) * select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), HORIZONTAL);
  var sum = textureSampleLevel(source, linear, in.uv, 0.0).rgb;
  var weights = 1.0;
  for (var i = 1.0; i < RADIUS; i += 1.0) {
    let weight = exp(-0.5 * i * i / (RADIUS * RADIUS));
    sum += textureSampleLevel(source, linear, in.uv + texel * i, 0.0).rgb * weight;
    sum += textureSampleLevel(source, linear, in.uv - texel * i, 0.0).rgb * weight;
    weights += 2.0 * weight;
  }
  return vec4f(sum / weights, 1.0);
}

fn image(uv: vec2f) -> vec3f {
  let glow = textureSampleLevel(bloom1, linear, uv, 0.0).rgb
    + textureSampleLevel(bloom2, linear, uv, 0.0).rgb * 0.8
    + textureSampleLevel(bloom3, linear, uv, 0.0).rgb * 0.6
    + textureSampleLevel(bloom4, linear, uv, 0.0).rgb * 0.4
    + textureSampleLevel(bloom5, linear, uv, 0.0).rgb * 0.2;
  return textureSampleLevel(source, linear, uv, 0.0).rgb + glow * BLOOM;
}

@fragment
fn composite(in: Varyings) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(source));
  let direction = in.uv - 0.5;
  let shift = 0.7 * length(direction) * direction * size * SHIFT;
  let color = vec3f(
    image(in.uv - shift / size.x).r,
    image(in.uv).g,
    image(in.uv + shift / size.y).b,
  );
  // The glow on top of a highlight would clip to a flat yellow
  let peak = max(max(color.r, color.g), max(color.b, 1e-4));
  let limited = KNEE + (1.0 - KNEE) * (1.0 - exp((KNEE - peak) / (1.0 - KNEE)));
  return vec4f(color * select(1.0, limited / peak, peak > KNEE), 1.0);
}
