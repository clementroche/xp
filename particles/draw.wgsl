const LIGHT = vec3f(-0.5, 0.62, 0.6);
const INKS = array(vec3f(0.0, 1.0, 1.0), vec3f(1.0, 0.0, 1.0), vec3f(1.0, 1.0, 0.0));

@group(0) @binding(1) var<storage, read> homes: array<vec4f>;
@group(0) @binding(2) var<storage, read> grains: array<Grain>;

struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) offset: vec2f, // from the center, in pixels
  @location(1) @interpolate(flat) radius: f32, // in pixels
  @location(2) @interpolate(flat) ink: vec3f,
  @location(3) @interpolate(flat) trail: vec2f, // from the center to where the grain was, in pixels
}

// Where a grain was when the shutter opened, in the world
fn getStart(grain: Grain) -> vec3f {
  let p = grain.position - grain.velocity * scene.blur;
  let angle = -scene.spin * scene.blur;
  let c = cos(angle);
  let s = sin(angle);
  return scene.rotation * vec3f(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
}

// In pixels, from the center of the screen
fn project(position: vec3f) -> vec2f {
  return position.xy / ((scene.distance - position.z) * scene.pixel);
}

@vertex
fn vertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> Vertex {
  let random = homes[i].w;
  let position = scene.rotation * grains[i].position;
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
  size *= max(0.0, 1.0 + swirl(homes[i].xyz * scene.noiseScale, scene.time).x * scene.sizeNoise);

  let depth = scene.distance - position.z;
  let radius = scene.radius * size / (scene.pixel * depth);
  let start = getStart(grains[i]);
  let center = project(position);
  var trail = project(start) - center;
  if (scene.distance - start.z < 0.3) { trail = vec2f(0.0); }

  // A rectangle around the whole path
  let trailLength = length(trail);
  let along = select(vec2f(1.0, 0.0), trail / max(trailLength, 1e-4), trailLength > 1e-4);
  let across = vec2f(-along.y, along.x);
  let quad = vec2f(f32(corner & 1u), f32(corner >> 1u));
  let margin = max(radius, 0.5) + 1.0;

  var out: Vertex;
  out.radius = radius;
  out.ink = abs(scene.additive - INKS[min(u32(fract(random * 7919.7) * 3.0), 2u)]);
  out.trail = trail;
  out.offset = along * mix(-margin, trailLength + margin, quad.x) + across * mix(-margin, margin, quad.y);
  out.clip = vec4f((center + out.offset) * scene.pixel * scene.scale, 0.0, 1.0);
  // Nothing to draw, or too close to the eye
  if (size < 0.02 || depth < 0.3) { out.clip = vec4f(0.0, 0.0, 2.0, 1.0); }
  return out;
}

@fragment
fn fragment(in: Vertex) -> @location(0) vec4f {
  // A grain smaller than a pixel gets lighter instead of flickering
  let radius = max(in.radius, 0.5);
  let t = saturate(dot(in.offset, in.trail) / max(dot(in.trail, in.trail), 1e-6));
  let edge = saturate(radius + 0.5 - length(in.offset - in.trail * t));
  // A moving grain spreads its color over its whole path, so it gets fainter. The square root keeps
  // fast ones in sight, a real shutter would make them fade more.
  let area = 3.1416 * radius;
  let exposure = sqrt(area / (area + 2.0 * length(in.trail)));
  let alpha = edge * min(1.0, pow(in.radius / radius, 2.0)) * exposure;
  // Inks multiply what is already there: two of them give blue, red or green, and all three give
  // black. Lights add up: two of them give yellow, cyan or magenta, and all three give white.
  let nothing = vec3f(1.0 - scene.additive);
  return vec4f(mix(nothing, in.ink, alpha), 1.0);
}
