// Film grain, over the whole image

struct Film {
  amount: f32,
  size: f32, // of a speck, in pixels
  frame: f32, // the grain changes with it
}

@group(0) @binding(0) var<uniform> film: Film;
@group(0) @binding(1) var image: texture_2d<f32>;

// PCG3D, from Jarzynski and Olano, "Hash Functions for GPU Rendering", 2020
fn hash(seed: vec3u) -> vec3f {
  var v = seed * 1664525u + 1013904223u;
  v += v.yzx * v.zxy;
  v ^= v >> vec3u(16u);
  v += v.yzx * v.zxy;
  return vec3f(v) / 4294967295.0;
}

@vertex
fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32(i & 1u), f32(i >> 1u)) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let color = textureLoad(image, vec2i(position.xy), 0).rgb;
  let random = hash(vec3u(vec2u(position.xy / film.size), u32(film.frame)));
  // From -1 to 1, and mostly around 0
  let speck = (random.x + random.y + random.z) * 2.0 / 3.0 - 1.0;
  // Like on film, it shows more in the midtones than in black or white
  let light = dot(color, vec3f(0.2126, 0.7152, 0.0722));
  let strength = mix(0.4, 1.0, 4.0 * light * (1.0 - light));
  return vec4f(color + speck * strength * film.amount, 1.0);
}
