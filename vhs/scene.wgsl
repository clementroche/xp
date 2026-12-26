// The logo of the channel, and solids of dark glass with white edges. Behind a face, rays go on through the solid:
// they bend, show the edges at the back, and come out on the headline or on the lights.

const GLASS = vec3f(1.42, 1.45, 1.49); // how much it bends red, green and blue
const BOUNCES = 3; // inside a solid
const SMOKE = 0.35; // light lost per unit of glass
const BACK = 0.4; // edges at the back, next to those in front

// Tubes on the ceiling and on the floor, only seen in the glass
const TUBES = vec3f(5.5, 3.0, 0.16); // how high, how far apart, half their width
const TUBE_LIGHT = vec2f(5.0, 1.6); // ceiling, floor

// The ring, in the space of the logo, which goes from 0 to 1
const RING_CENTER = vec2f(0.56, 0.5);
const RING_TILT = vec2f(0.966, 0.259); // cosine and sine
const RING_SIZE = vec2f(0.34, 0.225); // outside, inside
const RING_OPEN = 0.56; // how much it's turned to the camera
const RING_SPIN = 0.22; // turns per second, of its colours
const RING_FADE = 0.45; // how long the fade is, next to the whole ring

struct Scene {
  viewProjection: mat4x4f,
  headline: vec4f, // rotation around x, rotation around y, size
  line: f32, // half the width of an edge, in pixels
  camera: f32, // how far it is from the headline
  pixel: f32, // its size, at a distance of 1
  stamp: vec2f, // how much of its texture is on the screen
  opening: f32, // seconds since the channel has started
}

struct Solid {
  rotation: vec4f,
  position: vec4f,
  planes: vec4f, // the first one, how many
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<storage, read> solids: array<Solid>;
@group(0) @binding(2) var headline: texture_2d<f32>;
@group(0) @binding(3) var trilinear: sampler;
@group(0) @binding(4) var<storage, read> planes: array<vec4f>; // normal, distance

struct SolidVaryings {
  @builtin(position) clip: vec4f,
  @location(0) position: vec3f, // both in the space of the solid
  @location(1) @interpolate(flat) normal: vec3f,
  @location(2) @interpolate(flat) index: u32,
}

fn rotate(q: vec4f, v: vec3f) -> vec3f {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

fn unrotate(q: vec4f, v: vec3f) -> vec3f {
  return rotate(vec4f(-q.xyz, q.w), v);
}

@vertex
fn solidVertex(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @builtin(instance_index) index: u32,
) -> SolidVaryings {
  let solid = solids[index];
  let world = rotate(solid.rotation, position) + solid.position.xyz;
  return SolidVaryings(scene.viewProjection * vec4f(world, 1.0), position, normal, index);
}

// How much of a pixel is on an edge, for a ray that meets a face at this point. An edge is where
// another plane cuts the one of the face.
fn edges(solid: Solid, normal: vec3f, point: vec3f, ray: vec3f, pixel: f32) -> f32 {
  var line = 0.0;
  for (var i = u32(solid.planes.x); i < u32(solid.planes.x + solid.planes.y); i++) {
    let plane = planes[i];
    let across = plane.xyz - dot(plane.xyz, normal) * normal;
    let size = length(across);
    // The face itself, or the opposite one
    if (size < 0.001) { continue; }
    let away = across / size;
    let distance = (plane.w - dot(plane.xyz, point)) / size;
    // A pixel covers more of a face that is seen from the side
    let slant = length(away - normal * dot(ray, away) / dot(ray, normal));
    let pixels = distance / (pixel * slant);
    line = max(line, 1.0 - smoothstep(scene.line - 0.5, scene.line + 0.5, pixels));
  }
  return line;
}

// Below 0 inside a hexagon of this size
fn hexagon(p: vec2f, size: f32) -> f32 {
  let q = abs(p);
  return max(q.x * 0.866 + q.y * 0.5, q.y) - size * 0.866;
}

fn ringDistance(p: vec2f) -> f32 {
  let flat = vec2f(p.x, p.y / RING_OPEN);
  // The hole is off the centre, for a side to look closer
  return max(hexagon(flat, RING_SIZE.x), -hexagon(flat + vec2f(0.02, 0.012), RING_SIZE.y));
}

// Red, yellow, green and blue, all around
fn wheel(turn: f32) -> vec3f {
  let colors = array(vec3f(0.95, 0.08, 0.1), vec3f(0.95, 0.85, 0.12), vec3f(0.08, 0.68, 0.2), vec3f(0.1, 0.16, 0.8));
  let place = fract(turn) * 4.0;
  let i = u32(place) % 4u;
  return mix(colors[i], colors[(i + 1u) % 4u], smoothstep(0.1, 0.9, fract(place)));
}

// `pixel` is the size of one, in the same space as `uv`. Its alpha is already multiplied.
fn logo(uv: vec2f, pixel: f32) -> vec4f {
  let time = scene.opening;
  let offset = (uv - RING_CENTER) * vec2f(1.0, -1.0);
  let p = vec2f(dot(offset, RING_TILT), dot(offset, vec2f(-RING_TILT.y, RING_TILT.x)));
  var color = vec4f(0.0);

  // A line of light crosses from the left to the right
  let head = mix(-0.7, 0.9, smoothstep(0.0, 1.5, time));
  let tail = mix(-1.0, 0.9, smoothstep(1.3, 2.6, time));
  let line = smoothstep(1.5, 0.5, abs(p.y) / pixel) * smoothstep(0.0, 0.25, head - p.x)
    * smoothstep(0.0, 0.25, p.x - tail);
  color = vec4f(vec3f(1.0, 0.95, 0.8) * line, line);

  // Then the colours of the ring fade in along it, from its left corner and over the top
  let turn = atan2(p.y / RING_OPEN, p.x) / 6.283185;
  let reached = smoothstep(1.7, 3.9, time) * (1.0 + RING_FADE);
  let visible = smoothstep(0.0, RING_FADE, reached - fract(0.5 - turn));
  if (visible > 0.0) {
    let distance = ringDistance(p);
    let slope = vec2f(ringDistance(p + vec2f(0.001, 0.0)), ringDistance(p + vec2f(0.0, 0.001))) - distance;
    let covered = saturate(0.5 - distance / max(length(slope) * 1000.0 * pixel, 0.00001));
    color = mix(color, vec4f(wheel(turn - time * RING_SPIN), 1.0), covered * visible);
  }

  // Each word comes in its turn
  let level = log2(max(f32(textureDimensions(headline).x) * pixel, 1.0));
  let letters = textureSampleLevel(headline, trilinear, uv, level);
  let first = letters.a - max(letters.g, letters.b);
  let shown = max(first, 0.0) * smoothstep(0.8, 1.6, time)
    + letters.g * smoothstep(3.4, 3.6, time)
    + letters.b * smoothstep(3.7, 4.3, time);
  let amount = shown / max(letters.a, 0.001);
  return vec4f(vec3f(letters.r * amount), shown) + color * (1.0 - shown);
}

fn fresnel(cosine: f32) -> f32 {
  return 0.04 + 0.96 * pow(1.0 - saturate(cosine), 5.0);
}

// What a ray sees once it's out, in the space of the world
fn surroundings(origin: vec3f, ray: vec3f, pixel: f32) -> vec3f {
  var light = vec3f(0.0);

  // The same turn as the headline, the other way
  let s = sin(scene.headline.xy);
  let c = cos(scene.headline.xy);
  let toHeadline = mat3x3f(
    vec3f(c.y, 0.0, s.y),
    vec3f(s.y * s.x, c.x, -c.y * s.x),
    vec3f(-s.y * c.x, s.x, c.y * c.x),
  );
  let start = toHeadline * origin;
  let along = toHeadline * ray;
  let far = -start.z / along.z;
  if (far > 0.0) {
    let uv = (start.xy + along.xy * far) / scene.headline.z * vec2f(1.0, -1.0) + 0.5;
    if (all(uv == saturate(uv))) {
      light = logo(uv, pixel / scene.headline.z).rgb;
    }
  }

  let isUp = ray.y > 0.0;
  let height = select(-TUBES.x, TUBES.x, isUp);
  let hit = origin + ray * (height - origin.y) / (ray.y + select(-0.001, 0.001, isUp));
  let offset = abs(fract(hit.x / TUBES.y) - 0.5) * TUBES.y;
  let tube = 1.0 - smoothstep(TUBES.z * 0.5, TUBES.z * 1.5, offset);
  // As long as the room
  let ends = 1.0 - smoothstep(5.0, 9.0, length(hit.xz));
  return light + tube * ends * select(TUBE_LIGHT.y, TUBE_LIGHT.x, isUp);
}

// What is seen through a face, for one colour
fn glass(solid: Solid, start: vec3f, normal: vec3f, view: vec3f, bend: f32, pixel: f32) -> vec3f {
  var ray = refract(view, normal, 1.0 / bend);
  var point = start;
  var strength = 1.0;
  var light = vec3f(0.0);
  for (var bounce = 0; bounce < BOUNCES; bounce++) {
    // The first plane that it goes out by
    var travel = 1e6;
    var exit = vec3f(0.0);
    for (var i = u32(solid.planes.x); i < u32(solid.planes.x + solid.planes.y); i++) {
      let plane = planes[i];
      let speed = dot(plane.xyz, ray);
      if (speed < 0.0001) { continue; }
      let distance = max((plane.w - dot(plane.xyz, point)) / speed, 0.0);
      if (distance < travel) {
        travel = distance;
        exit = plane.xyz;
      }
    }
    point += ray * travel;
    strength *= exp(-SMOKE * travel);
    light += strength * BACK * edges(solid, exit, point, ray, pixel);

    // Some of it goes out, unless it comes too much from the side, and the rest stays in
    let out = refract(ray, -exit, bend);
    if (any(out != vec3f(0.0))) {
      let reflected = fresnel(dot(out, exit));
      let origin = rotate(solid.rotation, point) + solid.position.xyz;
      let seen = surroundings(origin, rotate(solid.rotation, out), pixel);
      light += strength * (1.0 - reflected) * seen;
      strength *= reflected;
    }
    ray = reflect(ray, exit);
  }
  return light;
}

@fragment
fn solidFragment(in: SolidVaryings) -> @location(0) vec4f {
  let solid = solids[in.index];
  let camera = unrotate(solid.rotation, vec3f(0.0, 0.0, scene.camera) - solid.position.xyz);
  let offset = in.position - camera;
  let view = normalize(offset);
  let pixel = scene.pixel * length(offset);

  let line = edges(solid, in.normal, in.position, view, pixel);
  let reflected = fresnel(-dot(view, in.normal));
  let through = vec3f(
    glass(solid, in.position, in.normal, view, GLASS.r, pixel).r,
    glass(solid, in.position, in.normal, view, GLASS.g, pixel).g,
    glass(solid, in.position, in.normal, view, GLASS.b, pixel).b,
  );
  let origin = rotate(solid.rotation, in.position) + solid.position.xyz;
  let mirrored = surroundings(origin, rotate(solid.rotation, reflect(view, in.normal)), pixel);
  return vec4f(mix(mix(through, mirrored, reflected), vec3f(1.0), line), 1.0);
}

struct HeadlineVaryings {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn headlineVertex(@builtin(vertex_index) index: u32) -> HeadlineVaryings {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let flat = (corner - 0.5) * scene.headline.z;
  let s = sin(scene.headline.xy);
  let c = cos(scene.headline.xy);
  // Around y, then around x
  let turned = vec3f(flat.x * c.y, flat.y, -flat.x * s.y);
  let position = vec3f(
    turned.x,
    turned.y * c.x - turned.z * s.x,
    turned.y * s.x + turned.z * c.x,
  );
  return HeadlineVaryings(
    scene.viewProjection * vec4f(position, 1.0),
    vec2f(corner.x, 1.0 - corner.y),
  );
}

// Its alpha is already multiplied
@fragment
fn headlineFragment(in: HeadlineVaryings) -> @location(0) vec4f {
  let pixel = max(length(dpdx(in.uv)), length(dpdy(in.uv)));
  return logo(in.uv, pixel);
}

// The date, that the camera wrote on the tape. It takes the place of the headline in the bindings.
@vertex
fn stampVertex(@builtin(vertex_index) index: u32) -> HeadlineVaryings {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let clip = vec4f(corner.x * 2.0 - 1.0, 1.0 - corner.y * 2.0, 0.0, 1.0);
  return HeadlineVaryings(clip, corner * scene.stamp);
}

@fragment
fn stampFragment(in: HeadlineVaryings) -> @location(0) vec4f {
  return textureSampleLevel(headline, trilinear, in.uv, 0.0);
}
