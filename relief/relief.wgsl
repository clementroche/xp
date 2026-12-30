// A grid of longitudes and latitudes, pushed to the real shape of the rock. It is rolled into a globe or
// laid flat into a map. Lengths are in radiuses of the Earth.
const RADIUS = 6371000.0; // of the Earth, in meters
const FLATTENING = 1.0 / 298.257; // the poles are 21 km closer to the center than the equator
const PI = 3.14159265;
const SHADOW_STEPS = 28;
const SKY_SIDES = 8;
const SKY_STEPS = 4;
const GRID = vec2u(1536, 768); // cells, same as in main.js
const MAX_LATITUDE = 1.4818; // of the flat map, 84.9 degrees as in main.js
const GRATICULE = 15.0; // degrees between two lines of the grid

struct Scene {
  rotation: mat3x3f, // from the globe to the world
  light: vec3f, // towards it, in the world
  exaggeration: f32, // of the relief
  color: vec3f,
  distance: f32, // from the eye to the center
  background: vec3f,
  pixel: f32, // size of a pixel on the ground, in the middle of the screen
  focal: vec2f,
  center: vec2f, // longitude and height in the flat map of what is in the middle of the screen
  flatness: f32, // 0 for the globe and 1 for the flat map
  isMap: f32, // 0 for clay and 1 for the lines of a map
  ratio: f32, // pixels of the screen in a pixel of the page
  interval: f32, // between two contours, in meters
  detail: f32, // how much of the next contours shows, halfway between these, from 0 to 1
  smoothing: f32, // of the contours, in levels of the texture
  shading: f32, // of the map, from 0 to 1
  shadow: f32, // from 0 to 1
  sky: f32, // from 0 to 1, how much hollows darken
  sun: f32,
  ambient: f32,
  screen: vec2f, // size of the canvas, in pixels
  // The inks of the map, and how wide their lines are in pixels of the page
  contour: vec4f,
  index: vec4f,
  coast: vec4f,
  grid: vec4f,
  plate: vec4f,
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var heights: texture_2d<f32>; // in meters
@group(0) @binding(2) var linear: sampler;

fn getPlace(direction: vec3f) -> vec2f {
  return vec2f(atan2(direction.x, direction.z) / (2.0 * PI) + 0.5, acos(clamp(direction.y, -1.0, 1.0)) / PI);
}

// y goes to the north pole, and z to where the equator meets the meridian of Greenwich
fn getDirection(angles: vec2f) -> vec3f {
  return vec3f(cos(angles.y) * sin(angles.x), sin(angles.y), cos(angles.y) * cos(angles.x));
}

fn toRadius(direction: vec3f, height: f32) -> f32 {
  return 1.0 - FLATTENING * direction.y * direction.y + height * scene.exaggeration / RADIUS;
}

// From the center of the Earth to the rock
fn getRadius(direction: vec3f, level: f32) -> f32 {
  return toRadius(direction, textureSampleLevel(heights, linear, getPlace(direction), level).x);
}

// The level of the texture whose texels are as big as this angle
fn getLevel(angle: f32) -> f32 {
  return max(0.0, log2(angle * f32(textureDimensions(heights).x) / (2.0 * PI)));
}

// The weights of a cubic B-spline
fn getWeights(t: f32) -> vec4f {
  let s = 1.0 - t;
  return vec4f(s * s * s, 4.0 - 6.0 * t * t + 3.0 * t * t * t, 4.0 - 6.0 * s * s + 3.0 * s * s * s, t * t * t) / 6.0;
}

// How fast they change
fn getSlopes(t: f32) -> vec4f {
  let s = 1.0 - t;
  return vec4f(-s * s, 3.0 * t * t - 4.0 * t, 4.0 * s - 3.0 * s * s, t * t) / 2.0;
}

// The height, then how much it changes with the longitude and with the latitude. Straight blends would give contours with corners. The sampler is not used, as its blends are too
// coarse for lines this thin
fn getSmoothLevel(place: vec2f, level: i32) -> vec3f {
  let size = vec2i(textureDimensions(heights, level));
  let texel = place * vec2f(size) - 0.5;
  let corner = vec2i(floor(texel));
  let t = fract(texel);
  let columns = getWeights(t.x);
  let rows = getWeights(t.y);
  let columnSlopes = getSlopes(t.x);
  let rowSlopes = getSlopes(t.y);
  var height = vec3f();
  for (var y = 0; y < 4; y++) {
    var row = vec4f();
    for (var x = 0; x < 4; x++) {
      let at = corner + vec2i(x, y) - 1;
      row[x] = textureLoad(heights, vec2i((at.x + size.x) % size.x, clamp(at.y, 0, size.y - 1)), level).x;
    }
    let along = dot(row, columns);
    height += vec3f(along * rows[y], dot(row, columnSlopes) * rows[y], along * rowSlopes[y]);
  }
  return height * vec3f(1.0, f32(size.x) / (2.0 * PI), -f32(size.y) / PI);
}

fn getSmoothHeight(direction: vec3f) -> vec3f {
  let level = clamp(getLevel(scene.pixel * scene.ratio) + scene.smoothing, 0.0, 8.0);
  let place = getPlace(direction);
  return mix(getSmoothLevel(place, i32(level)), getSmoothLevel(place, i32(level) + 1), fract(level));
}

// The rock, or its smooth version that the contours follow
fn getGround(direction: vec3f, level: f32) -> f32 {
  if (scene.isMap > 0.5) { return toRadius(direction, getSmoothHeight(direction).x); }
  return getRadius(direction, level);
}

// From an angle around the axis, counted from the middle of the screen, and a latitude
fn project(turn: f32, latitude: f32, lift: f32) -> vec4f {
  let direction = getDirection(vec2f(scene.center.x + turn, latitude));
  let radius = getGround(direction, getLevel(PI / f32(GRID.y)));
  let globe = scene.rotation * (direction * (radius + lift));
  // The projection of Mercator, that keeps shapes
  let plane = vec3f(turn, asinh(tan(clamp(latitude, -MAX_LATITUDE, MAX_LATITUDE))) - scene.center.y, 1.0 + lift);
  let world = mix(globe, plane, scene.flatness);
  let depth = scene.distance - world.z;
  let near = 0.05;
  let far = scene.distance + 2.0;
  return vec4f(world.xy * scene.focal, (depth - near) * far / (far - near), depth);
}

struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) angles: vec2f, // longitude and latitude
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Vertex {
  let side = GRID.x + 1u;
  let cell = vec2f(f32(index % side), f32(index / side)) / vec2f(GRID);
  let turn = (cell.x * 2.0 - 1.0) * PI;
  let latitude = (cell.y - 0.5) * PI;
  return Vertex(project(turn, latitude, 0.0), vec2f(scene.center.x + turn, latitude));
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
fn getShadow(position: vec3f, normal: vec3f, toLight: vec3f) -> f32 {
  let start = position + normal * 0.0015;
  var light = 1.0;
  var reach = 0.003;
  for (var i = 0; i < SHADOW_STEPS; i++) {
    let place = start + toLight * reach;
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

fn getClay(direction: vec3f, color: vec3f, background: vec3f) -> vec3f {
  let radius = getRadius(direction, 0.0);
  let position = direction * radius;
  let frame = getFrame(direction);
  let texel = 2.0 * PI / f32(textureDimensions(heights).x);
  let normal = getNormal(direction, radius, frame, max(texel, scene.pixel));

  // On the globe the light comes from one place. On the flat map, from the same side everywhere
  let globeLight = scene.light * scene.rotation;
  let flatLight = frame.east * scene.light.x + frame.north * scene.light.y + direction * scene.light.z;
  let toLight = normalize(mix(globeLight, flatLight, scene.flatness));

  let facing = dot(normal, toLight);
  var sun = saturate(facing);
  if (sun > 0.0) { sun *= mix(1.0, getShadow(position, normal, toLight), scene.shadow); }
  let sky = mix(1.0, pow(getSky(direction, radius, frame), 2.0), scene.sky);
  // The rest of the light comes from the background, that is all around
  let around = mix(background, vec3f(1.0), 0.35) * scene.ambient * sky * (0.75 + 0.25 * facing);
  return color * (sun * scene.sun * mix(1.0, sky, 0.4) + around);
}

// How much ink a pixel gets from lines at each whole value. `change` is how much the value changes from
// a pixel to the next. Lines closer than their width turn into an even tint
fn getLines(value: f32, change: f32, width: f32) -> f32 {
  let gap = abs(value - round(value)) / max(change, 1e-5);
  let line = saturate(width * scene.ratio * 0.5 + 0.5 - gap);
  let tint = min(width * scene.ratio * change, 0.4);
  return mix(line, tint, smoothstep(0.25, 0.5, change));
}

// Inks are blended as they are seen, like the colors of a page
fn getMap(angles: vec2f, direction: vec3f) -> vec3f {
  let ground = getSmoothHeight(direction);
  let height = ground.x;
  // From a pixel to the next. fwidth(height) would be the same for four pixels, and lines would be jagged
  let change = length(vec2f(dot(ground.yz, dpdx(angles)), dot(ground.yz, dpdy(angles))));
  let degrees = angles * 180.0 / PI / GRATICULE;
  let turn = fwidth(degrees);

  var color = scene.color;
  // Meridians stop before they meet
  let meridians = getLines(degrees.x, turn.x, scene.grid.w) * step(abs(direction.y), 0.9665);
  color = mix(color, scene.grid.rgb, max(meridians, getLines(degrees.y, turn.y, scene.grid.w)));

  // One contour in four is thicker. When the view gets closer, contours appear between the others
  let interval = scene.interval;
  let extra = getLines(height * 2.0 / interval, change * 2.0 / interval, scene.contour.w) * scene.detail;
  let contours = max(extra, getLines(height / interval, change / interval, scene.contour.w));
  color = mix(color, scene.contour.rgb, contours);
  let far = getLines(height / interval / 4.0, change / interval / 4.0, scene.index.w);
  let close = getLines(height / interval / 2.0, change / interval / 2.0, scene.index.w);
  color = mix(color, scene.index.rgb, max(far, close * scene.detail));

  // Sea level
  let coast = saturate(scene.coast.w * scene.ratio * 0.5 + 0.5 - abs(height) / max(change, 1e-3));
  return mix(color, scene.coast.rgb, coast);
}

@fragment
fn fragment(in: Vertex) -> @location(0) vec4f {
  let direction = getDirection(in.angles);
  let toScreen = vec3f(1.0 / 2.2);
  if (scene.isMap < 0.5) {
    return vec4f(pow(saturate(getClay(direction, scene.color, scene.background)), toScreen), 1.0);
  }
  var color = getMap(in.angles, direction);
  if (scene.shading > 0.0) {
    let light = pow(saturate(getClay(direction, vec3f(1.0), vec3f(1.0))), toScreen);
    color *= mix(vec3f(1.0), light, scene.shading);
  }
  return vec4f(color, 1.0);
}

struct PlateVertex {
  @builtin(position) clip: vec4f,
  @location(0) along: f32, // in pixels of the page
  @location(1) across: f32, // in pixels
}

// The borders of the tectonic plates, short pieces of line with a longitude, a latitude and how far
// along the border they are at each end
@vertex
fn plateVertex(
  @builtin(vertex_index) index: u32,
  @location(0) start: vec3f,
  @location(1) end: vec3f,
) -> PlateVertex {
  let turns = vec2f(start.x, end.x) - scene.center.x;
  let wrapped = turns - round(turns / (2.0 * PI)) * 2.0 * PI;
  let a = project(wrapped.x, start.y, 0.002);
  let b = project(wrapped.y, end.y, 0.002);
  let way = (b.xy / b.w - a.xy / a.w) * scene.screen;
  let side = normalize(vec2f(-way.y, way.x) + vec2f(1e-6, 0.0));

  let isEnd = index % 2u == 1u;
  let edge = scene.plate.w * scene.ratio * 0.5 + 0.5;
  let across = select(-edge, edge, index >= 2u);
  var out: PlateVertex;
  let clip = select(a, b, isEnd);
  // A bit closer to the eye than the ground, so that small bumps don't cut it
  out.clip = vec4f(clip.xy + side * across * 2.0 / scene.screen * clip.w, clip.z - 0.0015 * clip.w, clip.w);
  // A piece that goes around the back of the map would cross it all
  if (abs(wrapped.x - wrapped.y) > PI) { out.clip = vec4f(0.0, 0.0, -1.0, 1.0); }
  out.along = select(start.z, end.z, isEnd) / (scene.pixel * scene.ratio);
  out.across = across;
  return out;
}

// A dash, a gap, a dot and a gap
@fragment
fn plateFragment(in: PlateVertex) -> @location(0) vec4f {
  let place = in.along - floor(in.along / 20.0) * 20.0;
  let dash = saturate(min(place, 11.0 - place) * scene.ratio + 0.5);
  let dot = saturate(min(place - 14.5, 17.0 - place) * scene.ratio + 0.5);
  let width = saturate(scene.plate.w * scene.ratio * 0.5 + 0.5 - abs(in.across));
  return vec4f(scene.plate.rgb, max(dash, dot) * width);
}
