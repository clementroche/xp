// Smooths the light maps, less and less as they become clean, and fills around the parts.

override STEP: i32 = 1;
override IS_FIRST: bool = true;

@group(0) @binding(0) var places: texture_2d_array<f32>;
@group(0) @binding(1) var normals: texture_2d_array<f32>;
@group(0) @binding(2) var<storage, read> sums: array<vec4f>;
@group(0) @binding(3) var source: texture_2d_array<f32>;
@group(0) @binding(4) var to: texture_storage_2d_array<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn smooth_light(@builtin(global_invocation_id) id: vec3u) {
  let size = i32(textureDimensions(places).x);
  let at = vec2i(id.xy);
  let layer = i32(id.z);
  let is_table = layer == 3;
  let own = select(textureLoad(places, at, min(layer, 2), 0), vec4f(0.0, 0.0, 0.0, 1.0), is_table);
  let normal = select(textureLoad(normals, at, min(layer, 2), 0).xyz, vec3f(0.0), is_table);
  var sum = vec4f(0.0);
  var frames = 0.0;
  if (IS_FIRST) { frames = sums[at.x + at.y * size + layer * size * size].a; }
  else { frames = textureLoad(source, at, layer, 0).a; }
  // How much the neighbours count
  let blur = 1.0 / (1.0 + frames * frames * 0.00012);
  let reach = select(2, 1, layer == 2);
  for (var y = -reach; y <= reach; y++) {
    for (var x = -reach; x <= reach; x++) {
      let near = at + vec2i(x, y) * STEP;
      if (any(near < vec2i(0)) || any(near >= vec2i(size))) { continue; }
      let place = select(textureLoad(places, near, min(layer, 2), 0), vec4f(0.0, 0.0, 0.0, 1.0), is_table);
      if (place.a < 0.5 || (own.a > 0.5 && place.a != own.a)) { continue; }
      var weight = exp(-f32(x * x + y * y) * 0.35);
      if (own.a > 0.5 && !is_table) {
        weight *= pow(max(dot(normal, textureLoad(normals, near, layer, 0).xyz), 0.0), 24.0);
        weight *= select(blur, 1.0, x == 0 && y == 0);
      } else if (is_table) {
        weight *= select(blur, 1.0, x == 0 && y == 0);
      }
      var light: vec3f;
      if (IS_FIRST) { light = sums[near.x + near.y * size + layer * size * size].rgb; }
      else { light = textureLoad(source, near, layer, 0).rgb; }
      sum += vec4f(light, 1.0) * weight;
    }
  }
  textureStore(to, at, layer, vec4f(sum.rgb / max(sum.a, 1e-5), frames));
}
