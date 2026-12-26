struct Scene {
  eye: vec3f,
  time: f32,
  lens: vec2f, // what a slope of 1 covers, in half screens
  opening: vec2f, // half the size of the window in the paper, in half screens
  resolution: vec2f,
  slide: f32, // where the window is, in half screens
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var smooth_sampler: sampler;
@group(1) @binding(0) var picture: texture_2d<f32>;

// Everything that is drawn: flat pictures in depth, back to front

struct Vertex {
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) tint: vec4f,
}

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) tint: vec4f, // rgb is mixed over the picture by a
  @location(2) @interpolate(flat) opacity: f32,
}

@vertex
fn picture_vertex(vertex: Vertex) -> Varyings {
  let place = vertex.position - scene.eye;
  // The alpha of the tint is the opacity, plus 2 to paint in one color
  let is_paint = vertex.tint.a >= 2.0;
  return Varyings(
    vec4f(place.xy * scene.lens, 0.0, -place.z),
    vertex.uv,
    vec4f(vertex.tint.rgb, f32(is_paint)),
    vertex.tint.a - select(0.0, 2.0, is_paint),
  );
}

@fragment
fn picture_fragment(in: Varyings) -> @location(0) vec4f {
  let color = textureSample(picture, smooth_sampler, in.uv);
  return mix(color, vec4f(in.tint.rgb, 1.0), in.tint.a) * in.opacity;
}

// The paper in front of the room, with a crooked window cut in it

const INK = vec3f(0.176);
const BORDER = 5.0; // pixels
const TOP_SLOPE = -0.0087; // half a degree
const BOTTOM_SLOPE = 0.035; // 2 degrees

fn permute(x: vec4f) -> vec4f {
  return ((x * 34.0 + 1.0) * x) % 289.0;
}

// Simplex noise, by Ian McEwan, Ashima Arts
fn noise(v: vec3f) -> f32 {
  let i0 = floor(v + dot(v, vec3f(1.0 / 3.0)));
  let x0 = v - i0 + dot(i0, vec3f(1.0 / 6.0));
  let g = step(x0.yzx, x0.xyz);
  let l = 1.0 - g;
  let i1 = min(g, l.zxy);
  let i2 = max(g, l.zxy);
  let x1 = x0 - i1 + 1.0 / 6.0;
  let x2 = x0 - i2 + 1.0 / 3.0;
  let x3 = x0 - 0.5;
  let i = i0 - floor(i0 / 289.0) * 289.0;
  let p = permute(permute(permute(i.z + vec4f(0.0, i1.z, i2.z, 1.0)) + i.y + vec4f(0.0, i1.y, i2.y, 1.0)) + i.x + vec4f(0.0, i1.x, i2.x, 1.0));
  let j = p - 49.0 * floor(p / 49.0);
  let xs = floor(j / 7.0);
  let ys = floor(j - 7.0 * xs);
  let x = (xs * 2.0 + 0.5) / 7.0 - 1.0;
  let y = (ys * 2.0 + 0.5) / 7.0 - 1.0;
  let h = 1.0 - abs(x) - abs(y);
  let b0 = vec4f(x.xy, y.xy);
  let b1 = vec4f(x.zw, y.zw);
  let sh = -step(h, vec4f(0.0));
  let a0 = b0.xzyw + (floor(b0) * 2.0 + 1.0).xzyw * sh.xxyy;
  let a1 = b1.xzyw + (floor(b1) * 2.0 + 1.0).xzyw * sh.zzww;
  let g0 = normalize(vec3f(a0.xy, h.x));
  let g1 = normalize(vec3f(a0.zw, h.y));
  let g2 = normalize(vec3f(a1.xy, h.z));
  let g3 = normalize(vec3f(a1.zw, h.w));
  var m = max(0.6 - vec4f(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), vec4f(0.0));
  m = m * m;
  return 42.0 * dot(m * m, vec4f(dot(g0, x0), dot(g1, x1), dot(g2, x2), dot(g3, x3)));
}

fn grain(pixel: vec2f) -> f32 {
  let p = fract(pixel * vec2f(0.1031, 0.1030));
  let q = p + dot(p, p.yx + 33.33);
  return fract((q.x + q.y) * q.x * 7.13) * 2.0 - 1.0;
}

@vertex
fn paper_vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(f32(index / 2) * 4.0 - 1.0, f32(index % 2) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment
fn paper_fragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let half_screen = scene.resolution * 0.5;
  // In pixels from the middle of the window
  let place = vec2f(pixel.x - half_screen.x * (1.0 + scene.slide), half_screen.y - pixel.y);
  let opening = scene.opening * half_screen;
  // How far inside the window
  let inside = min(
    opening.x - abs(place.x),
    min(opening.y + place.x * TOP_SLOPE - place.y, place.y + opening.y - place.x * BOTTOM_SLOPE),
  );

  // In units of the original, about 9 from top to bottom
  let p = (pixel.xy - half_screen) / half_screen.y * vec2f(4.37, -4.37);
  let light = vec3f(253.0, 249.0, 235.0) / 255.0;
  let dark = vec3f(234.0, 227.0, 205.0) / 255.0;
  let cloud = noise(vec3f(p.x * 0.1, p.y * 0.05 - scene.time * 0.1, scene.time * 0.1));
  let paper = (mix(vec3f(1.0), light, p.y) * 0.5 + grain(pixel.xy) * 0.4 + mix(light, dark, clamp(cloud, 0.0, 1.0)) * 10.5) / 11.0;

  let border = BORDER * scene.resolution.y / 1000.0;
  let is_paper = clamp(0.5 - inside, 0.0, 1.0);
  let opacity = clamp(border + 0.5 - inside, 0.0, 1.0);
  return vec4f(mix(INK, paper, is_paper), opacity);
}
