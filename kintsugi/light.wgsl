// Fills the light maps. For each of their points, a ray goes to the window, another to the lamp, and one
// anywhere, that finds the light of the other surfaces. Averaged on many frames, then smoothed.

@group(1) @binding(0) var places: texture_2d_array<f32>; // in the bowl, and the part plus 1
@group(1) @binding(1) var normals: texture_2d_array<f32>;
@group(1) @binding(2) var<storage, read_write> sums: array<vec4f>; // and the number of frames

fn next(seed: ptr<function, u32>) -> f32 {
  *seed = *seed * 747796405u + 2891336453u;
  let word = ((*seed >> ((*seed >> 28u) + 4u)) ^ *seed) * 277803737u;
  return f32((word >> 22u) ^ word) / 4294967296.0;
}

@compute @workgroup_size(8, 8)
fn light(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(places).x;
  let at = vec2u(id.x, id.y * scene.stride + scene.frame % scene.stride);
  let layer = id.z;
  if (any(at >= vec2u(size))) { return; }
  var position: vec3f;
  var normal: vec3f;
  if (layer == TABLE) {
    let place = ((vec2f(at) + 0.5) / f32(size) - 0.5) * TABLE_SIZE;
    position = vec3f(place.x, 0.0, place.y);
    normal = vec3f(0.0, 1.0, 0.0);
  } else {
    let texel = textureLoad(places, at, layer, 0);
    if (texel.a < 0.5) { return; }
    let part = scene.parts[u32(texel.a - 0.5)];
    position = (part.to_world * vec4f(texel.xyz, 1.0)).xyz;
    normal = normalize((part.to_world * vec4f(textureLoad(normals, at, layer, 0).xyz, 0.0)).xyz);
  }

  // The same steps for all the frames, from a place that changes with the point
  var seed = (at.x + at.y * size + layer * size * size) * 9781u + 1u;
  let turn = f32(scene.frame / scene.stride);
  let shift = array(
    vec2f(next(&seed), next(&seed)),
    vec2f(next(&seed), next(&seed)),
    vec2f(next(&seed), next(&seed)),
  );
  let origin = position + normal * 0.015;
  var light = vec3f(0.0);
  for (var i = 0u; i < PANELS; i++) {
    let panel = get_panel(i);
    let random = fract(shift[i] + turn * vec2f(0.7548776662, 0.5698402910)) * 2.0 - 1.0;
    let to = panel.center + panel.right * random.x + panel.up * random.y - origin;
    let distance = length(to);
    let direction = to / distance;
    let area = cross(panel.right, panel.up) * 4.0;
    let facing = dot(direction, normal) * abs(dot(direction, area));
    if (dot(direction, normal) <= 0.0) { continue; }
    if (trace(origin, direction, distance, true).triangle != NOTHING) { continue; }
    let average = select(exp(-1.2 * dot(random, random)), 0.8 + 0.12 * random.y, i == 0u);
    light += panel.color * average * facing / (distance * distance * PI);
  }
  let random = fract(shift[2] + turn * vec2f(0.7548776662, 0.5698402910));
  let angle = random.x * 2.0 * PI;
  let z = 1.0 - 2.0 * random.y;
  let ball = vec3f(cos(angle) * sqrt(1.0 - z * z), sin(angle) * sqrt(1.0 - z * z), z);
  let direction = normalize(normal * 1.001 + ball);
  light += min(look(origin, direction, 0.0, false), vec3f(4.0));

  let index = at.x + at.y * size + layer * size * size;
  let sum = sums[index];
  let count = min(sum.a, scene.history - 1.0) + 1.0;
  sums[index] = vec4f(mix(sum.rgb, light, 1.0 / count), count);
}
