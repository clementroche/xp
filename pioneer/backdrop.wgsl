// The skies behind the plaque and its scenes, each painted once into a texture. After the airbrushed covers and
// studio backdrops of the popular science of the 1980s.

@group(0) @binding(0) var<uniform> index: vec4f;

const SIZE = vec2f(2.8, 1.6); // of the painting, in heights of the screen

const NIGHT = vec3f(0.0012, 0.0016, 0.004);
const TEAL = vec3f(0.018, 0.13, 0.155);
const BLUE = vec3f(0.03, 0.075, 0.19);
const WINE = vec3f(0.17, 0.013, 0.016);
const RUST = vec3f(0.42, 0.1, 0.016);
const GOLD = vec3f(1.0, 0.62, 0.2);
const CREAM = vec3f(1.0, 0.86, 0.62);

fn hash(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6 - 15) + 10);
  return mix(
    mix(hash(i), hash(i + vec2f(1, 0)), u.x),
    mix(hash(i + vec2f(0, 1)), hash(i + vec2f(1, 1)), u.x),
    u.y,
  );
}

fn clouds(start: vec2f) -> f32 {
  var p = start;
  var sum = 0.0;
  var strength = 0.5;
  for (var i = 0; i < 6; i++) {
    sum += noise(p) * strength;
    p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + 17;
    strength *= 0.5;
  }
  return sum;
}

// Clouds pulled by other clouds, like paint blown across the canvas
fn billows(p: vec2f) -> f32 {
  let pull = vec2f(clouds(p + 3), clouds(p + 41));
  return clouds(p + (pull - 0.5) * 2.4);
}

fn ellipse(p: vec2f, center: vec2f, size: vec2f, angle: f32) -> vec2f {
  let v = p - center;
  let c = cos(angle);
  let s = sin(angle);
  return vec2f(c * v.x + s * v.y, c * v.y - s * v.x) / size;
}

fn glow(v: vec2f) -> f32 {
  return exp(-dot(v, v));
}

// One star at most in each cell
fn stars(p: vec2f, cell: f32, amount: f32, size: f32) -> vec3f {
  let i = floor(p / cell);
  let seed = i + cell * 977;
  if (hash(seed) > amount) {
    return vec3f(0);
  }
  let place = (i + 0.2 + 0.6 * vec2f(hash(seed + 5), hash(seed + 9))) * cell;
  let bright = pow(hash(seed + 13), 5.0);
  let v = (p - place) / (size * (0.6 + bright));
  let tint = mix(vec3f(0.6, 0.85, 1.1), vec3f(1.15, 0.75, 0.42), smoothstep(0.35, 0.65, hash(seed + 21)));
  return tint * exp(-dot(v, v)) * (0.12 + 1.3 * bright);
}

fn dust(p: vec2f, density: f32) -> vec3f {
  return stars(p, 0.008, 0.25 * density, 0.0009)
    + stars(p + 3.1, 0.019, 0.4 * density, 0.0013)
    + stars(p + 7.7, 0.05, 0.4, 0.0019);
}

// A star with rays, as drawn with a ruler
fn sparkle(p: vec2f, center: vec2f, size: f32, color: vec3f) -> vec3f {
  let v = (p - center) / size;
  let far = length(v);
  let rays = exp(-abs(v.x) * 70 / (1 + far)) * exp(-abs(v.y) * 3.2)
    + exp(-abs(v.y) * 70 / (1 + far)) * exp(-abs(v.x) * 3.2);
  return color * (rays * 0.7 + exp(-far * far * 900) * 2 + exp(-far * 9) * 0.35);
}

fn sparkles(p: vec2f, seed: f32) -> vec3f {
  var sum = vec3f(0);
  for (var i = 0.0; i < 9; i += 1) {
    let at = vec2f(hash(vec2f(i, seed)), hash(vec2f(seed, i + 30))) - 0.5;
    let size = 0.03 + 0.07 * pow(hash(vec2f(i, seed + 60)), 3.0);
    let color = mix(vec3f(0.5, 0.85, 1.0), CREAM, step(0.5, hash(vec2f(i + 90, seed))));
    sum += sparkle(p, at * SIZE * vec2f(0.95, 0.95), size, color);
  }
  return sum;
}

fn nebula(p: vec2f, color: vec3f, shape: f32, seed: f32) -> vec3f {
  let b = billows(p * 1.7 + seed);
  let thick = pow(smoothstep(0.3, 0.76, b), 1.6) * shape;
  return color * thick * (0.55 + 1.7 * smoothstep(0.5, 0.8, b));
}

// A spiral seen from just above its plane
fn galaxy(p: vec2f, center: vec2f, size: f32) -> vec3f {
  let v = ellipse(p, center, vec2f(size, size * 0.24), -0.05);
  let far = length(v);
  let angle = atan2(v.y, v.x);
  let rough = billows(v * 2.6 + 9) - 0.5;
  let fine = clouds(v * 11) - 0.5;
  let turn = 2 * angle + 4.6 * log(far + 0.04) + rough * 1.9;
  let arms = pow(0.5 + 0.5 * cos(turn), 1.7);
  let lanes = pow(0.5 + 0.5 * cos(turn + 1.5), 7.0);
  let fade = exp(-far * 1.25) * (1 - smoothstep(1.3, 2.7, far));
  var color = mix(vec3f(0.95, 0.62, 0.26), vec3f(0.17, 0.5, 0.66), smoothstep(0.1, 0.55, far));
  color = mix(color, vec3f(0.16, 0.2, 0.5), smoothstep(0.7, 1.6, far));
  var light = color * fade * (0.16 + 1.7 * arms * (1 + fine * 1.5)) * (1 - 0.6 * lanes);
  light += stars(v * vec2f(1, 0.35), 0.022, 0.65, 0.0035) * arms * fade * 2.4;
  // The middle swells above the plane
  let core = p - center;
  light += CREAM * exp(-length(core / vec2f(size * 0.16, size * 0.06)) * 1.9) * 1.7;
  light += GOLD * exp(-length(core / vec2f(size * 0.4, size * 0.15)) * 1.8) * 0.55;
  return light;
}

struct Ball {
  p: vec3f, // on its surface, z to the viewer
  cover: f32,
  light: f32,
  rim: f32,
  halo: f32,
}

fn ball(p: vec2f, center: vec2f, radius: f32, sun: vec3f) -> Ball {
  let v = (p - center) / radius;
  let far = length(v);
  let z = sqrt(max(1 - far * far, 0));
  let n = vec3f(v, z);
  let light = smoothstep(-0.12, 0.95, dot(n, normalize(sun)));
  let side = saturate(dot(v / max(far, 1e-4), normalize(sun.xy)) * 0.7 + 0.3);
  return Ball(
    n,
    1 - smoothstep(-0.0012, 0.0012, (far - 1) * radius),
    light,
    pow(1 - z, 3.0) * side,
    exp(-max(far - 1, 0) * 13) * side,
  );
}

fn over(sky: vec3f, b: Ball, surface: vec3f, air: vec3f) -> vec3f {
  let lit = surface * b.light + air * b.rim * 0.9;
  return mix(sky + air * b.halo * 0.35, lit, b.cover);
}

fn jupiter(sky: vec3f, p: vec2f, center: vec2f, radius: f32) -> vec3f {
  let b = ball(p, center, radius, vec3f(0.75, 0.35, 0.55));
  let t = 0.22;
  let q = vec2f(b.p.x * cos(t) + b.p.y * sin(t), b.p.y * cos(t) - b.p.x * sin(t));
  let along = asin(clamp(q.x / max(sqrt(1 - q.y * q.y), 0.05), -1, 1));
  let warp = billows(vec2f(along * 2.4, q.y * 9)) - 0.5;
  let y = q.y + warp * 0.075;
  let belts = 0.5 + 0.5 * sin(y * 19 + sin(y * 7) * 2);
  let threads = clouds(vec2f(along * 2.5 + warp * 2, y * 46));
  var color = mix(vec3f(0.95, 0.72, 0.46), vec3f(0.52, 0.17, 0.05), pow(belts, 1.6));
  color = mix(color, vec3f(1.0, 0.88, 0.7), smoothstep(0.45, 0.75, threads) * 0.55);
  color *= 0.75 + threads * 0.5;
  let spot = length(vec2f(along - 0.28, (q.y + 0.34) * 1.9)) + warp * 0.05;
  color = mix(vec3f(0.62, 0.1, 0.03), color, smoothstep(0.13, 0.21, spot));
  return over(sky, b, color * 0.95, vec3f(0.9, 0.42, 0.16));
}

// Half of a ring is in front of its planet
fn saturn(start: vec3f, p: vec2f, center: vec2f, radius: f32) -> vec3f {
  let tilt = 0.3;
  let b = ball(p, center, radius, vec3f(0.8, 0.35, 0.5));
  let v = ellipse(p, center, vec2f(radius, radius * 0.3), tilt);
  let far = length(v);
  let u = (far - 1.28) / 1.0;
  let threads = 0.55 + 0.45 * noise(vec2f(u * 46, 3)) * (0.6 + 0.8 * noise(vec2f(u * 11, 8)));
  let gap = 1 - smoothstep(0.012, 0.03, abs(u - 0.62));
  let edge = 0.006 / radius;
  var alpha = smoothstep(0.0, 0.05 + edge, u) * (1 - smoothstep(0.96 - edge, 1.0, u));
  alpha *= threads * (1 - 0.9 * gap);
  // The planet throws its shadow on the back
  let hidden = smoothstep(0.55, 1.0, abs(v.y + v.x * 0.18)) + step(0.0, v.x) + step(v.y, 0.0);
  let ring = mix(vec3f(0.5, 0.3, 0.16), vec3f(1.0, 0.82, 0.56), threads) * mix(0.12, 0.8, saturate(hidden));
  let q = b.p.y * cos(tilt) - b.p.x * sin(tilt);
  let y = q + (clouds(b.p.xy * 3) - 0.5) * 0.03 + b.p.z * 0.25;
  let belts = 0.5 + 0.5 * sin(y * 24 + sin(y * 9));
  let body = mix(vec3f(0.98, 0.76, 0.42), vec3f(0.62, 0.34, 0.13), belts * 0.75);
  var color = mix(start, ring, alpha);
  color = over(color, b, body, vec3f(0.85, 0.5, 0.2));
  return mix(color, ring, alpha * step(v.y, 0.0));
}

fn paint(p: vec2f) -> vec3f {
  let low = clouds(p * 1.3 + 60);
  var sky = NIGHT;
  switch u32(index.x) {
    case 0u: {
      // A cloud of gold dust around an old star
      let center = vec2f(-0.3, 0.24);
      let v = ellipse(p, center, vec2f(0.75, 0.42), 0.35);
      let near = glow(v);
      sky += nebula(p, RUST, near * 0.9 + 0.05, 4) + nebula(p + 5, WINE, 0.35 + low * 0.5, 8);
      sky += GOLD * exp(-length(ellipse(p, center, vec2f(0.12, 0.085), 0.35)) * 1.7) * 1.3;
      let gold = dust(p, 1.4 + near * 2.4) + stars(p + 11, 0.011, 0.75 * near, 0.0016) * 2;
      sky += gold * mix(vec3f(1), vec3f(1.5, 0.8, 0.4), near) + sparkles(p, 3);
      break;
    }
    case 1u: {
      // The band of the galaxy
      let across = ellipse(p, vec2f(0, 0.2), vec2f(3, 0.2), 0.42);
      let band = exp(-pow(across.y + (low - 0.5) * 1.4, 2.0));
      let dark = smoothstep(0.48, 0.66, billows(p * 2.6 + 80)) * band;
      sky += nebula(p, TEAL * 1.6, band, 21) + nebula(p + 9, WINE, 0.5 * (1 - band) + 0.1, 30);
      sky += CREAM * 0.12 * band * band;
      sky = sky * (1 - 0.75 * dark) + dust(p, 0.9 + band * 3) * (1 - 0.6 * dark) + sparkles(p, 7);
      break;
    }
    case 2u: {
      sky += nebula(p, WINE, 0.55, 45) + nebula(p + 4, BLUE * 0.8, 0.5 * low, 51);
      sky += dust(p, 1.1) + sparkles(p, 12);
      sky = jupiter(sky, p, vec2f(-0.62, 0.16), 0.43);
      break;
    }
    case 3u: {
      sky += nebula(p, BLUE * 0.55, 0.5, 61) + dust(p, 1) + sparkles(p, 19);
      sky += galaxy(p, vec2f(0.32, 0.17), 0.78);
      break;
    }
    case 4u: {
      sky += nebula(p, TEAL, 0.65, 72) + nebula(p + 7, WINE, 0.4 * low, 79);
      sky += dust(p, 1.1) + sparkles(p, 27);
      sky = saturn(sky, p, vec2f(-0.44, 0.17), 0.2);
      break;
    }
    case 6u: {
      // The plaque alone, far from a small Sun
      let sun = vec2f(-0.71, 0.3);
      let across = ellipse(p, vec2f(0.1, -0.05), vec2f(3, 0.3), 0.6);
      let band = exp(-pow(across.y + (low - 0.5) * 1.6, 2.0));
      sky += nebula(p, BLUE * 0.5, band * 0.8 + 0.12, 112) + nebula(p + 8, TEAL * 0.42, band * 0.6, 118);
      sky += nebula(p + 3, WINE * 0.4, 0.55 * (1 - band), 125);
      sky += dust(p, 0.8 + band * 1.4) + sparkles(p, 41);
      sky += sparkle(p, sun, 0.26, CREAM) + GOLD * exp(-length(p - sun) * 9) * 0.22;
      break;
    }
    default: {
      let left = smoothstep(0.5, -0.7, p.x + (low - 0.5) * 0.8);
      sky += nebula(p, vec3f(0.018, 0.11, 0.075), left, 90) + nebula(p + 2, WINE * 1.5, 1 - left, 97);
      sky += nebula(p + 6, RUST * 0.8, glow(ellipse(p, vec2f(0.5, 0.25), vec2f(0.5, 0.3), 0.5)), 104);
      sky += dust(p, 1.5) + sparkles(p, 33);
    }
  }
  return sky;
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(f32(index & 1u) * 4 - 1, f32(index >> 1u) * 4 - 1, 0, 1);
}

// Colors are halved, for the texture to hold lights brighter than white
@fragment
fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = (position.xy / index.yz - 0.5) * SIZE * vec2f(1, -1);
  return vec4f(paint(p) * 0.5, 1);
}
