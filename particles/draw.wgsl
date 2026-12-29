const LIGHT = vec3f(-0.5, 0.62, 0.6);
const RADIUS = 0.0056; // wide enough for neighbors to overlap, that is where inks mix
const INKS = array(vec3f(0.0, 1.0, 1.0), vec3f(1.0, 0.0, 1.0), vec3f(1.0, 1.0, 0.0));

@group(0) @binding(1) var<storage, read> homes: array<vec4f>;
@group(0) @binding(2) var<storage, read> grains: array<Grain>;

struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) offset: vec2f, // from the center, in pixels
  @location(1) @interpolate(flat) radius: f32, // in pixels
  @location(2) @interpolate(flat) ink: vec3f,
}

@vertex
fn vertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> Vertex {
  let random = homes[i].w;
  let position = scene.rotation * grains[i].position;
  let height = length(position);
  let normal = position / max(height, 1e-4);
  let airborne = smoothstep(0.02, 0.25, abs(height - 1.0));

  // Inks are never shaded: light only decides how many grains show
  let light = dot(normal, normalize(LIGHT)) * 0.5 + 0.5;
  let tone = mix(1.0, 0.1, pow(light, 1.3));
  var size = smoothstep(random - 0.04, random + 0.08, tone);
  size = max(size, airborne) * mix(0.75, 1.15, fract(random * 531.7));

  // The sphere hides the grains behind it
  let eye = vec3f(0.0, 0.0, scene.distance);
  let ray = normalize(position - eye);
  let beyond = dot(position, ray);
  let offCenter = length(position - ray * beyond);
  let hidden = smoothstep(0.0, 0.08, beyond) * smoothstep(1.0, 0.985, offCenter);
  size *= 1.0 - hidden * (1.0 - smoothstep(0.1, 0.4, height - 1.0));

  let depth = scene.distance - position.z;
  let radius = RADIUS * size / (scene.pixel * depth);
  let quad = vec2f(f32(corner & 1u), f32(corner >> 1u)) * 2.0 - 1.0;

  var out: Vertex;
  out.radius = radius;
  out.ink = INKS[min(u32(fract(random * 7919.7) * 3.0), 2u)];
  out.offset = quad * (radius + 1.0);
  let world = position.xy + out.offset * scene.pixel * depth;
  out.clip = vec4f(world * scene.scale, 0.0, depth);
  // Nothing to draw, or too close to the eye
  if (size < 0.02 || depth < 0.3) { out.clip = vec4f(0.0, 0.0, 2.0, 1.0); }
  return out;
}

@fragment
fn fragment(in: Vertex) -> @location(0) vec4f {
  // A grain smaller than a pixel gets lighter instead of flickering
  let radius = max(in.radius, 0.5);
  let edge = saturate(radius + 0.5 - length(in.offset));
  let alpha = edge * min(1.0, pow(in.radius / radius, 2.0));
  // What is already there gets multiplied by this, so each ink takes its own light away:
  // two of them give blue, red or green, and all three give black
  return vec4f(mix(vec3f(1.0), in.ink, alpha), 1.0);
}
