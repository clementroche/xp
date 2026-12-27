// The lens: blurs what is not in focus, lets the brightest parts glow, and turns light into colours.

struct Lens {
  resolution: vec2f,
  time: f32,
  aperture: f32, // in pixels, the most it blurs
  fade: f32,
}

@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var smooth_sampler: sampler;
@group(0) @binding(2) var<uniform> lens: Lens;
@group(0) @binding(3) var glow: texture_2d<f32>;

@vertex
fn screen_vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(f32(index / 2u) * 4.0 - 1.0, f32(index % 2u) * 4.0 - 1.0, 0.0, 1.0);
}

fn get_blur(focus: f32) -> f32 {
  return min(abs(focus) * lens.aperture, lens.aperture * 0.5);
}

fn read(uv: vec2f) -> vec4f {
  let light = textureSampleLevel(picture, smooth_sampler, uv, 0.0);
  return vec4f(light.rgb / max(1.0 - max(light.r, max(light.g, light.b)), 0.005), light.a);
}

@fragment
fn blur_fragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let uv = pixel.xy / lens.resolution;
  let middle = read(uv);
  let own = get_blur(middle.a);
  // The biggest blur around, so the points are not spread further than they have to
  var reach = own;
  for (var i = 0; i < 12; i++) {
    let radius = f32(1 + i % 3) / 3.0 * lens.aperture * 0.5;
    let angle = f32(i) * 2.399963;
    let near = get_blur(textureSampleLevel(picture, smooth_sampler, uv + vec2f(cos(angle), sin(angle)) * radius / lens.resolution, 0.0).a);
    if (near > radius - 1.0) { reach = max(reach, near); }
  }
  if (reach < 0.6) { return middle; }
  // Each point gives its light to all the disk it is blurred on
  let area = reach * reach / 40.0;
  var sum = vec4f(middle.rgb, 1.0) * max(area, 0.05) / max(own * own, 0.5);
  let turn = fract(52.9829189 * fract(dot(pixel.xy, vec2f(0.06711056, 0.00583715)))) * 6.283;
  for (var i = 0; i < 40; i++) {
    let radius = sqrt((f32(i) + 0.5) / 40.0) * reach;
    let angle = f32(i) * 2.399963 + turn;
    let near = read(uv + vec2f(cos(angle), sin(angle)) * radius / lens.resolution);
    // What is behind does not spill over what is in front
    let size = select(get_blur(near.a), min(get_blur(near.a), own), near.a > middle.a);
    let weight = smoothstep(-0.7, 0.7, size - radius) * area / max(size * size, 0.5);
    sum += vec4f(near.rgb, 1.0) * weight;
  }
  return vec4f(sum.rgb / sum.a, 1.0);
}

override DIRECTION: f32 = 0.0;

@fragment
fn glow_fragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(picture));
  let uv = pixel.xy / floor(lens.resolution / 4.0);
  let way = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), DIRECTION == 0.0) * select(1.0, 4.0, DIRECTION == 0.0) / size;
  var sum = vec4f(0.0);
  for (var i = -12; i <= 12; i++) {
    let weight = exp(-f32(i * i) / 50.0);
    var light = textureSampleLevel(picture, smooth_sampler, uv + way * f32(i) * 1.5, 0.0).rgb;
    if (DIRECTION == 0.0) { light = max(light - 0.9, vec3f(0.0)); light /= 1.0 + 0.15 * max(light.r, max(light.g, light.b)); }
    sum += vec4f(light, 1.0) * weight;
  }
  return vec4f(sum.rgb / sum.a, 1.0);
}

// Filmic: whites roll off without turning flat, colours lose strength as they get bright
fn develop(light: vec3f) -> vec3f {
  let a = mat3x3f(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * light;
  let b = (a * (a + 0.0245786) - 0.000090537) / (a * (0.983729 * a + 0.4329510) + 0.238081);
  let color = mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * b;
  return pow(clamp(color, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
}

@fragment
fn develop_fragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let uv = pixel.xy / lens.resolution;
  var light = textureSampleLevel(picture, smooth_sampler, uv, 0.0).rgb;
  light += textureSampleLevel(glow, smooth_sampler, uv, 0.0).rgb * 0.16;
  let corner = uv - 0.5;
  light *= 1.0 - 0.75 * dot(corner, corner);
  var color = develop(light * 1.55);
  let grain = fract(sin(dot(pixel.xy + fract(lens.time) * 61.7, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5;
  color += grain * 0.022 * (1.0 - 0.6 * color);
  return vec4f(color * lens.fade, 1.0);
}
