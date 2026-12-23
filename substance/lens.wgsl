// Depth of field: blurs what liquid.wgsl drew, by how far it is from what the lens focuses on.

@group(0) @binding(0) var picture: texture_2d<f32>; // light, and radius of the blur
@group(0) @binding(1) var linear: sampler;

const TAPS = 56;
const GOLDEN_ANGLE = 2.39996323;
const BRIGHTEST = 4.0; // lamps would leave hard-edged discs otherwise

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32(index & 1), f32(index >> 1)) * 4.0 - 1.0, 0.0, 1.0);
}

fn toneMap(color: vec3f) -> vec3f {
  // ACES, fitted by Krzysztof Narkowicz
  let x = color * 0.8;
  return saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
}

@fragment
fn fragment(@builtin(position) clip: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(picture));
  let center = textureLoad(picture, vec2i(clip.xy), 0);
  let radius = center.a * min(size.x, size.y); // in pixels
  var light = center.rgb;

  if (radius > 0.5) {
    // samples spread evenly on a disc. Those sharper than their distance don't reach this pixel,
    // so the liquid and the vial never bleed on the room.
    light = min(light, vec3f(BRIGHTEST));
    var total = 1.0;
    for (var i = 1; i < TAPS; i++) {
      let away = sqrt(f32(i) / f32(TAPS)) * radius;
      let angle = f32(i) * GOLDEN_ANGLE;
      let tap = textureSampleLevel(picture, linear, (clip.xy + vec2f(cos(angle), sin(angle)) * away) / size, 0.0);
      let weight = smoothstep(away * 0.5, away, tap.a * min(size.x, size.y) + 0.5);
      light += min(tap.rgb, vec3f(BRIGHTEST)) * weight;
      total += weight;
    }
    light /= total;
  }

  let color = pow(toneMap(light), vec3f(1.0 / 2.2));
  // a bit of noise, dark gradients would show steps otherwise
  let grain = fract(52.9829189 * fract(dot(clip.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
  return vec4f(color + grain / 255.0, 1.0);
}
