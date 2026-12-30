// The globe is a cube whose points are pushed to the real shape of the rock. Lengths are in radiuses of
// the Earth.
const RADIUS = 6371000.0; // of the Earth, in meters
const FLATTENING = 1.0 / 298.257; // the poles are 21 km closer to the center than the equator
const PI = 3.14159265;
const SHADOW_STEPS = 28;
const SKY_SIDES = 8;
const SKY_STEPS = 4;

struct Scene {
  rotation: mat3x3f, // from the globe to the world
  light: vec3f, // towards it, in the space of the globe
  exaggeration: f32, // of the relief
  color: vec3f,
  distance: f32, // from the eye to the center
  background: vec3f,
  pixel: f32, // size of a pixel at the center of the globe
  focal: vec2f,
  segments: f32, // on a side of a face of the cube
  shadow: f32, // from 0 to 1
  sky: f32, // from 0 to 1, how much hollows darken
  sun: f32,
  ambient: f32,
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var heights: texture_2d<f32>; // in meters
@group(0) @binding(2) var linear: sampler;

// From the center of the Earth to the rock, y goes to the north pole
fn getRadius(direction: vec3f, level: f32) -> f32 {
  let uv = vec2f(atan2(direction.x, direction.z) / (2.0 * PI) + 0.5, acos(clamp(direction.y, -1.0, 1.0)) / PI);
  let height = textureSampleLevel(heights, linear, uv, level).x;
  return 1.0 - FLATTENING * direction.y * direction.y + height * scene.exaggeration / RADIUS;
}

// The level of the texture whose texels are as big as this angle
fn getLevel(angle: f32) -> f32 {
  return max(0.0, log2(angle * f32(textureDimensions(heights).x) / (2.0 * PI)));
}

struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) position: vec3f, // in the space of the globe
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) face: u32) -> Vertex {
  let side = u32(scene.segments) + 1u;
  let place = (2.0 * vec2f(f32(index % side), f32(index / side)) - scene.segments) / scene.segments;
  // The tangent evens out the size of the cells
  let flat = select(tan(place * PI / 4.0), place, abs(place) == vec2f(1.0));
  let facing = select(-1.0, 1.0, face < 3u);
  var cube = vec3f(flat.x * facing, flat.y, facing);
  if (face % 3u == 1u) { cube = cube.zxy; }
  if (face % 3u == 2u) { cube = cube.yzx; }

  let direction = normalize(cube);
  var out: Vertex;
  out.position = direction * getRadius(direction, getLevel(PI / 2.0 / scene.segments));
  let world = scene.rotation * out.position;
  let depth = scene.distance - world.z;
  let near = 0.05;
  let far = scene.distance + 2.0;
  out.clip = vec4f(world.xy * scene.focal, (depth - near) * far / (far - near), depth);
  return out;
}

struct Frame {
  east: vec3f,
  north: vec3f,
}

fn getFrame(direction: vec3f) -> Frame {
  let axis = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(direction.y) > 0.99);
  let east = normalize(cross(axis, direction));
  return Frame(east, cross(direction, east));
}

fn getNormal(direction: vec3f, radius: f32, frame: Frame, reach: f32) -> vec3f {
  let level = getLevel(reach);
  let slope = vec2f(
    getRadius(normalize(direction + frame.east * reach), level) - getRadius(normalize(direction - frame.east * reach), level),
    getRadius(normalize(direction + frame.north * reach), level) - getRadius(normalize(direction - frame.north * reach), level),
  ) / (2.0 * reach);
  return normalize(direction * radius - frame.east * slope.x - frame.north * slope.y);
}

// Mountains cast real shadows: walk to the light and see how close the rock comes
fn getShadow(position: vec3f, normal: vec3f) -> f32 {
  let start = position + normal * 0.0015;
  var light = 1.0;
  var reach = 0.003;
  for (var i = 0; i < SHADOW_STEPS; i++) {
    let place = start + scene.light * reach;
    let height = length(place);
    let above = height - getRadius(place / height, getLevel(reach * 0.12));
    light = min(light, 0.5 + 0.5 * above / (reach * 0.06));
    if (light <= 0.0) { break; }
    reach *= 1.18;
  }
  light = saturate(light);
  return light * light * (3.0 - 2.0 * light);
}

// How much of the sky a place sees, from the highest rock on each side
fn getSky(direction: vec3f, radius: f32, frame: Frame) -> f32 {
  var hidden = 0.0;
  for (var side = 0; side < SKY_SIDES; side++) {
    let angle = f32(side) * 2.0 * PI / f32(SKY_SIDES);
    let toward = frame.east * cos(angle) + frame.north * sin(angle);
    var highest = 0.0;
    var reach = 0.008;
    for (var i = 0; i < SKY_STEPS; i++) {
      let other = normalize(direction + toward * reach);
      let rise = other * getRadius(other, getLevel(reach * 0.5)) - direction * radius;
      highest = max(highest, dot(rise, direction) / length(rise));
      reach *= 2.1;
    }
    hidden += highest;
  }
  return 1.0 - hidden / f32(SKY_SIDES);
}

@fragment
fn fragment(in: Vertex) -> @location(0) vec4f {
  let direction = normalize(in.position);
  let radius = getRadius(direction, 0.0);
  let position = direction * radius;
  let frame = getFrame(direction);
  let texel = 2.0 * PI / f32(textureDimensions(heights).x);
  let normal = getNormal(direction, radius, frame, max(texel, scene.pixel));

  let facing = dot(normal, scene.light);
  var sun = saturate(facing);
  if (sun > 0.0) { sun *= mix(1.0, getShadow(position, normal), scene.shadow); }
  let sky = mix(1.0, pow(getSky(direction, radius, frame), 2.0), scene.sky);
  // The rest of the light comes from the background, that is all around
  let around = mix(scene.background, vec3f(1.0), 0.35) * scene.ambient * sky * (0.75 + 0.25 * dot(normal, scene.light));
  let color = scene.color * (sun * scene.sun * mix(1.0, sky, 0.4) + around);
  return vec4f(pow(saturate(color), vec3f(1.0 / 2.2)), 1.0);
}
