// The picture: glazed porcelain, raw porcelain where it broke, gold, and a table of dark wood.

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) place: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat) layer: u32,
  @location(4) @interpolate(flat) part: u32,
}

@vertex
fn bowl_vertex(
  @location(0) position: vec3f,
  @location(1) u: f32,
  @location(2) normal: vec3f,
  @location(3) v: f32,
  @builtin(instance_index) instance: u32,
) -> Varyings {
  let part = instance / 4u;
  let place = scene.parts[part].to_world * vec4f(position, 1.0);
  return Varyings(
    scene.camera * place,
    place.xyz,
    (scene.parts[part].to_world * vec4f(normal, 0.0)).xyz,
    vec2f(u, v),
    instance % 4u,
    part,
  );
}

// The distance goes with the colour, for the blur of the lens.
// Bright colours are squeezed so that the edges are averaged well, the lens undoes it.
fn finish(color: vec3f, place: vec3f) -> vec4f {
  let distance = length(place - scene.eye);
  return vec4f(color / (1.0 + max(color.r, max(color.g, color.b))), 1.0 - scene.focus / distance);
}

// Turns a slope on the disk into a normal. The disk is bent into the bowl, so its axes are only close to right.
fn tilt(normal: vec3f, part: u32, uv: vec2f, slope: vec2f) -> vec3f {
  let disk = uv * 2.0 - 1.0;
  let r = max(length(disk), 1e-4);
  let out = disk / r;
  let around = (scene.parts[part].to_world * vec4f(-out.y, 0.0, out.x, 0.0)).xyz;
  let up = cross(around, normal);
  let radial = up * sign(dot(up, (scene.parts[part].to_world * vec4f(out.x, 0.6, out.y, 0.0)).xyz));
  let s = radial * dot(slope, out) + around * dot(slope, vec2f(-out.y, out.x));
  return normalize(normal - s);
}

// The outside was hammered: soft dents, next to each other
fn get_dents(p: vec2f) -> f32 {
  let cell = floor(p);
  var near = 9.0;
  var second = 9.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let corner = cell + vec2f(f32(x), f32(y));
      let to = corner + 0.2 + 0.6 * hash(corner) - p;
      let d = dot(to, to);
      if (d < near) { second = near; near = d; } else if (d < second) { second = d; }
    }
  }
  return smoothstep(0.0, 0.7, sqrt(second) - sqrt(near)) * -0.5 + near * 0.35;
}

fn get_height(layer: u32, uv: vec2f) -> f32 {
  let p = (uv * 2.0 - 1.0) * ARC;
  let r = length(p) / ARC;
  // No glaze is perfectly flat
  var height = 0.0035 * noise(p * 0.8) + 0.0009 * noise(p * 2.7 + 4.0) + 0.00006 * noise(p * 17.0);
  if (layer == OUTSIDE) {
    let dents = smoothstep(0.34, 0.4, r) * smoothstep(0.95, 0.9, r);
    height += 0.02 * dents * get_dents(vec2f(atan2(p.y, p.x) * (3.0 + 5.0 * r) , r * ARC * 1.35));
    height += 0.0028 * dents * textureSampleLevel(outside_ink, smooth_sampler, uv, detail).r;
  } else {
    height += 0.0006 * textureSampleLevel(inside_ink, smooth_sampler, uv, detail).r;
  }
  return height;
}

fn shade_gold(place: vec3f, normal: vec3f, view: vec3f, uv: vec2f, light: vec3f) -> vec3f {
  let p = uv * 2.0 * ARC;
  // Powder pressed on lacquer: small dents over a soft shine
  let grain = vec3f(noise(p * 38.0), noise(p * 38.0 + 11.0), noise(p * 38.0 + 23.0)) * 0.016
    + vec3f(noise(p * 9.0), noise(p * 9.0 + 5.0), noise(p * 9.0 + 17.0)) * 0.05;
  let n = normalize(normal + grain);
  let bounce = reflect(-view, n);
  let color = mix(vec3f(1.0, 0.71, 0.29), vec3f(1.0, 0.95, 0.85), pow(1.0 - max(dot(n, view), 0.0), 5.0));
  let shine = look(place + normal * 0.03, normalize(bounce + normal * 0.02), 0.16, true);
  return color * (shine * 0.9 + light * 0.5);
}

@fragment
fn bowl_fragment(in: Varyings) -> @location(0) vec4f {
  let view = normalize(scene.eye - in.place);
  var normal = normalize(in.normal);
  let light = get_porcelain_light(in.layer, in.uv, in.part);
  let p = (in.uv * 2.0 - 1.0) * ARC;
  let crack = textureSampleLevel(crack_map, smooth_sampler, in.uv, 0.0).rg;
  let uv_width = length(fwidth(in.uv));
  let crack_width = fwidth(crack.r);
  let steps = vec2f(length(dpdx(in.uv)), length(dpdy(in.uv))) * f32(textureDimensions(inside_ink).x);
  detail = max(log2(sqrt(steps.x * steps.y)) - 0.2, 0.0);

  if (in.layer == EDGE) {
    // Raw porcelain is as fine as sugar. The glaze shows as a thin line on both sides.
    let q = vec2f(in.uv.x * 15.5, in.uv.y * 0.36);
    let grain = noise(q * 60.0) * 0.5 + noise(q * 130.0) * 0.5;
    let wide = fractal(q * vec2f(3.0, 9.0));
    let side = min(in.uv.y, 1.0 - in.uv.y) * 0.36;
    let glaze = smoothstep(0.022, 0.012, side);
    var color = vec3f(0.80, 0.785, 0.765) * (1.0 + 0.045 * grain + 0.05 * wide);
    let edge = select(vec3f(0.62, 0.66, 0.68), vec3f(0.25, 0.32, 0.45), in.uv.y > 0.5);
    color = mix(color, edge, glaze * 0.65);
    let bounce = reflect(-view, normalize(normal + 0.12 * vec3f(grain, wide, -grain)));
    let fresnel = 0.03 + 0.4 * pow(1.0 - max(dot(normal, view), 0.0), 5.0);
    let shine = get_light(in.place, bounce, 0.5) * fresnel * mix(0.35, 1.0, glaze);
    return finish(color * light + shine, in.place);
  }

  // From the relief
  let e = clamp(uv_width * 0.7, 0.0006, 0.004);
  let gold = get_gold(in.uv);
  let base = get_height(in.layer, in.uv);
  var slope = vec2f(get_height(in.layer, in.uv + vec2f(e, 0.0)) - base, get_height(in.layer, in.uv + vec2f(0.0, e)) - base);
  let bead = vec2f(get_gold(in.uv + vec2f(e, 0.0)).y - gold.y, get_gold(in.uv + vec2f(0.0, e)).y - gold.y);
  slope /= e * 2.0 * ARC;
  let r = length(in.uv * 2.0 - 1.0);
  let smooth_normal = tilt(normal, in.part, in.uv, slope * smoothstep(0.985, 0.95, r));

  // Under the glaze
  let color = get_color(in.layer, in.uv);
  detail = 2.5;
  let brown = smoothstep(-0.004, 0.004, r - RIM);
  let facing = max(dot(smooth_normal, view), 0.0);
  let f0 = mix(vec3f(0.045), vec3f(0.16, 0.115, 0.075), brown);
  let fresnel = f0 + (1.0 - f0) * pow(1.0 - facing, 5.0) * 0.9;
  // The light maps do not know the relief
  let relief = clamp(1.0 + 1.3 * dot(smooth_normal - normal, normalize(vec3f(-58.0, 47.0, 20.0))), 0.5, 1.6);
  var result = color * light * relief * (1.0 - fresnel);

  // The glaze is a mirror
  let bounce = reflect(-view, smooth_normal);
  let lifted = normalize(bounce + normal * max(0.0, 0.01 - dot(bounce, normal)));
  let streak = noise(vec2f(atan2(p.y, p.x) * 120.0, r * 20.0));
  result += fresnel * look(in.place + normal * 0.02, lifted, mix(0.004, 0.07 + 0.03 * streak, brown), true);

  // Where the pieces meet: a dark hairline, and small chips in the glaze
  let chip = smoothstep(0.004, 0.0, crack.r - 0.03 * smoothstep(0.35, 0.8, fractal(vec2f(crack.g * 95.0, f32(in.layer) * 9.0))));
  result = mix(result, vec3f(0.80, 0.785, 0.765) * light, chip * (1.0 - brown * 0.6));
  let width = max(0.005, crack_width * 0.6);
  let line = scene.joined * smoothstep(width * 2.0, width * 0.4, crack.r) * min(1.0, 0.01 / width);
  result *= 1.0 - 0.8 * line;

  if (gold.x > 0.001) {
    let bent = tilt(normal, in.part, in.uv, bead / (e * 2.0 * ARC));
    result = mix(result, shade_gold(in.place, bent, view, in.uv, light), gold.x);
  } else {
    // The gold hides a bit of light next to it
    let amount = textureSampleLevel(gold_map, smooth_sampler, vec2f(crack.g, 0.5), 0.0).r;
    result *= 1.0 - 0.35 * amount * smoothstep(0.22, 0.12, crack.r);
  }
  return finish(result, in.place);
}

// The table

struct TableVaryings {
  @builtin(position) position: vec4f,
  @location(0) place: vec3f,
}

@vertex
fn table_vertex(@builtin(vertex_index) index: u32) -> TableVaryings {
  let corner = vec2f(f32(index % 2u), f32(index / 2u)) * 2.0 - 1.0;
  // A bit lower than it is, so that it does not show through the foot of the bowl
  let place = vec3f(corner.x * 260.0, -0.02, corner.y * 260.0);
  return TableVaryings(scene.camera * vec4f(place, 1.0), place);
}

@fragment
fn table_fragment(in: TableVaryings) -> @location(0) vec4f {
  let place = in.place.xz;
  let view = normalize(scene.eye - in.place);
  let light = get_irradiance(TABLE, table_uv(clamp(place, vec2f(-47.0), vec2f(47.0))), 0u);
  let away = length(place);
  let falloff = 1.0 / (1.0 + pow(max(away - 40.0, 0.0) / 26.0, 2.0));
  let color = get_table_color(place);
  let e = 0.03;
  let grain = get_table_color(place + vec2f(0.0, e)).g - color.g;
  let normal = normalize(vec3f(noise(place * 0.35) * 0.004, 1.0, -grain * 0.9 + noise(place * 0.35 + 9.0) * 0.004));
  let facing = max(dot(normal, view), 0.0);
  let fresnel = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
  let polish = 0.6 + 0.1 * fractal(place * 0.22) - 6.0 * color.g;
  // Rough: some rays around the mirror, the same for each pixel
  var shine = vec3f(0.0);
  let turn = hash(floor(in.position.xy)) * 6.283;
  for (var i = 0; i < 2; i++) {
    let angle = turn.x + f32(i) * PI;
    let spread = vec3f(cos(angle), 0.0, sin(angle)) * 0.018 * sqrt(turn.y / 6.283 * 0.5 + f32(i) * 0.5);
    shine += look(in.place + vec3f(0.0, 0.01, 0.0), reflect(-view, normalize(normal + spread)), 0.09, true) * 0.5;
  }
  return finish((color * light + shine * fresnel * polish) * falloff, in.place);
}
