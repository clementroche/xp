const LIGHT = vec3f(-0.5, 0.62, 0.6);
const INKS = array(vec3f(0.0, 1.0, 1.0), vec3f(1.0, 0.0, 1.0), vec3f(1.0, 1.0, 0.0));

@group(0) @binding(1) var<storage, read> homes: array<vec4f>;
@group(0) @binding(2) var<storage, read> grains: array<Grain>;

struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) offset: vec2f, // from the center, in pixels
  @location(1) @interpolate(flat) radius: f32, // in pixels
  @location(2) @interpolate(flat) ink: vec3f,
  @location(3) @interpolate(flat) opacity: f32,
}

// When the radius of a grain is 1. The position is in the world
fn getSize(i: u32, position: vec3f) -> f32 {
  let random = homes[i].w;
  let height = length(position);
  let normal = position / max(height, 1e-4);
  let airborne = smoothstep(0.02, 0.25, abs(height - 1.0));

  // Colors are never shaded: light only decides how many grains show. Inks fill the shadow, lights
  // fill the lit side
  let facing = dot(normal, normalize(LIGHT)) * 0.5 + 0.5;
  let light = mix(facing, 1.0 - facing, scene.additive);
  var tone = mix(1.0, 0.03, smoothstep(0.05, 0.95, light));

  // Seen from the side, the surface piles its grains up into an outline that flattens the
  // sphere. Fewer of them show there.
  let ray = normalize(position - vec3f(0.0, 0.0, scene.distance));
  tone *= min(1.0, abs(dot(normal, ray)) * 1.8);
  tone = mix(1.05, tone, scene.light); // above 1 so that every grain shows in full

  var size = smoothstep(random - 0.02, random + 0.03, tone);
  size = max(size, airborne);
  size *= 1.0 + (fract(random * 531.7) * 2.0 - 1.0) * scene.sizeRandom;
  // Noise makes patches of big and small grains that flow over the surface
  return size * max(0.0, 1.0 + swirl(homes[i].xyz * scene.noiseScale, scene.time).x * scene.sizeNoise);
}

// Red, green and blue are what cyan, magenta and yellow take away
fn getInk(i: u32) -> vec3f {
  return abs(scene.additive - INKS[min(u32(fract(homes[i].w * 7919.7) * 3.0), 2u)]);
}

// Land on the far side is faint, so that the near side reads as a map
fn getOpacity(position: vec3f) -> f32 {
  let eye = normalize(vec3f(0.0, 0.0, scene.distance) - position);
  return mix(scene.back, 1.0, smoothstep(-0.05, 0.15, dot(normalize(position), eye)));
}

// How much of a pixel a grain covers, at a distance from its center. A grain smaller than a pixel
// gets lighter instead of flickering
fn getCoverage(radius: f32, distance: f32) -> f32 {
  let shown = max(radius, 0.5);
  return saturate(shown + 0.5 - distance) * min(1.0, pow(radius / shown, 2.0));
}

@vertex
fn vertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> Vertex {
  let position = scene.rotation * grains[i].position;
  let size = getSize(i, position);
  let depth = scene.distance - position.z;
  let radius = scene.radius * size / (scene.pixel * depth);
  let quad = vec2f(f32(corner & 1u), f32(corner >> 1u)) * 2.0 - 1.0;

  var out: Vertex;
  out.radius = radius;
  out.ink = getInk(i);
  out.opacity = getOpacity(position);
  out.offset = quad * (radius + 1.0);
  let world = position.xy + out.offset * scene.pixel * depth;
  out.clip = vec4f(world * scene.scale, 0.0, depth);
  // Nothing to draw, or too close to the eye
  if (size < 0.02 || depth < 0.3) { out.clip = vec4f(0.0, 0.0, 2.0, 1.0); }
  return out;
}

@fragment
fn fragment(in: Vertex) -> @location(0) vec4f {
  let alpha = getCoverage(in.radius, length(in.offset)) * in.opacity;
  // Inks multiply what is already there: two of them give blue, red or green, and all three give
  // black. Lights add up: two of them give yellow, cyan or magenta, and all three give white.
  let nothing = vec3f(1.0 - scene.additive);
  return vec4f(mix(nothing, in.ink, alpha), 1.0);
}
