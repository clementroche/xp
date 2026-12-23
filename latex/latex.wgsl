// Draws the blob on a triangle that covers the screen.

struct Varyings {
  @builtin(position) clip: vec4f,
  @location(0) screen: vec2f,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Varyings {
  let screen = vec2f(f32(index & 1), f32(index >> 1)) * 4.0 - 1.0;
  return Varyings(vec4f(screen, 0.0, 1.0), screen);
}

fn surfaceNormal(p: vec3f) -> vec3f {
  const E = 0.006;
  const A = vec3f(1.0, -1.0, -1.0);
  const B = vec3f(-1.0, -1.0, 1.0);
  const C = vec3f(-1.0, 1.0, -1.0);
  const D = vec3f(1.0, 1.0, 1.0);
  return normalize(
    A * latex(p + A * E, true) + B * latex(p + B * E, true) + C * latex(p + C * E, true) + D * latex(p + D * E, true),
  );
}

// What the latex is made of. Light fades inside of it, blue and red last the longest: thin parts
// glow, thick ones are deep.
const TINT = vec3f(0.46, 0.41, 0.31); // natural latex, milky ivory
const GLOW = vec3f(0.85, 0.66, 0.36); // what it scatters inside
const ABSORPTION = vec3f(2.8, 3.7, 6.2); // per unit of thickness, dense so only thin parts glow
const BLEED = vec3f(0.6, 0.42, 0.22); // how far light wraps past the edge of the shadow
const REFLECTANCE = 0.04;

// The studio. Directions in the room, lights don't follow the camera or the pointer.
const KEY = vec3f(-0.3244, 0.8111, 0.4867); // large softbox, above
const BACK = vec3f(0.5571, 0.3714, -0.7428); // behind, shines through the latex
const KEY_COLOR = vec3f(1.0, 0.97, 0.95) * 1.9;
const BACK_COLOR = vec3f(1.0, 0.98, 0.94) * 1.8;
const SKY = vec3f(0.24, 0.245, 0.25);
const GROUND = vec3f(0.07, 0.066, 0.06);
const BACKGROUND = vec3f(10.0) / 255.0; // same as the page and as Cobo

// A rectangular light seen in a direction, its edges softened by the roughness of the surface.
fn softbox(direction: vec3f, center: vec3f, side: vec3f, size: vec2f, blur: f32) -> f32 {
  let facing = dot(direction, center);
  if (facing <= 0.0) {
    return 0.0;
  }
  let p = direction / facing - center;
  let q = size - abs(vec2f(dot(p, side), dot(p, cross(center, side))));
  let edge = smoothstep(vec2f(-blur), vec2f(blur), q);
  return edge.x * edge.y;
}

// The room, as mirrored by the latex.
fn studio(direction: vec3f, blur: f32) -> vec3f {
  var light = mix(GROUND, SKY, smoothstep(-0.6, 0.9, direction.y));
  // overhead softbox, tall strip on the left, dimmer one behind on the right
  light += vec3f(1.0, 0.97, 0.94) * 14.0 * softbox(direction, KEY, normalize(cross(KEY, vec3f(0.0, 0.0, 1.0))), vec2f(0.55, 0.3), blur);
  const LEFT = vec3f(-0.9285, 0.0, 0.3714);
  light += vec3f(0.95, 0.98, 1.0) * 3.0 * softbox(direction, LEFT, vec3f(0.3714, 0.0, 0.9285), vec2f(0.12, 1.1), blur);
  const RIGHT = vec3f(0.8944, 0.0, -0.4472);
  light += vec3f(1.0, 0.95, 0.88) * 3.0 * softbox(direction, RIGHT, vec3f(0.4472, 0.0, 0.8944), vec2f(0.22, 1.3), blur);
  return light;
}

// How much of a wide light gets through, from 0 to 1.
fn shadow(origin: vec3f, direction: vec3f, softness: f32) -> f32 {
  var light = 1.0;
  var t = 0.05;
  for (var i = 0; i < 14 && t < 3.5; i++) {
    let d = latex(origin + direction * t, false);
    light = min(light, 0.5 + 0.5 * d / (softness * t));
    if (light <= 0.0) {
      break;
    }
    t += clamp(d, 0.06, 0.5);
  }
  light = saturate(light);
  return light * light * (3.0 - 2.0 * light);
}

// Light scattered inside the latex. It follows the view ray through the volume: at every step, light
// comes from the wall behind and from all around, and fades with all the latex it went through.
fn scattered(p: vec3f, direction: vec3f) -> vec3f {
  const STEPS = 6;
  const AHEAD = 0.4;
  var light = vec3f(0.0);
  var travelled = 0.0;
  var before = 0.0;
  for (var i = 1; i <= STEPS; i++) {
    let t = 1.5 * pow(f32(i) / f32(STEPS), 1.7);
    let step = t - before;
    let q = p + direction * (before + step * 0.5);
    before = t;
    let depth = -latex(q, false);
    let inside = smoothstep(-1.0, 1.0, depth / max(step * 0.7, 0.02));
    if (inside <= 0.0) {
      continue;
    }
    travelled += step * inside * 0.5;
    // distance to the light's side, guessed from the depth a bit further that way
    let ahead = -latex(q + BACK * AHEAD, false);
    let closer = saturate((depth - ahead) / AHEAD * 0.5 + 0.5);
    let crossed = AHEAD * saturate(depth / max(depth - ahead, 1e-3));
    let path = select(crossed, AHEAD + ahead * mix(4.5, 1.0, closer), ahead > 0.0);
    let back = exp(-ABSORPTION * (travelled + path));
    let around = exp(-ABSORPTION * (travelled + max(depth, 0.0) * 1.3));
    light += (BACK_COLOR * back * 1.1 + SKY * around * 0.12) * inside * step;
    travelled += step * inside * 0.5;
  }
  // and what comes straight through
  return light * GLOW + BACK_COLOR * GLOW * exp(-ABSORPTION * travelled * 1.6) * 0.4;
}

fn occlusion(p: vec3f, n: vec3f) -> f32 {
  var hidden = 0.0;
  for (var i = 1; i <= 4; i++) {
    let t = 0.09 * f32(i * i) * 0.5;
    hidden += max(t - latex(p + n * t, false), 0.0) / t * 0.32;
  }
  return exp(-hidden);
}

fn toneMap(color: vec3f) -> vec3f {
  // ACES, fitted by Krzysztof Narkowicz
  let x = color * 0.8;
  return saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
}

// Wide highlight of a rough layer (GGX), it gives rubber its satin look.
fn sheen(n: vec3f, v: vec3f, l: vec3f, roughness: f32) -> f32 {
  let h = normalize(l + v);
  let a = roughness * roughness;
  let facing = saturate(dot(n, h));
  let d = facing * facing * (a * a - 1.0) + 1.0;
  return a * a / (3.14159 * d * d) * smoothstep(-0.1, 0.4, dot(n, l));
}

fn shadeLatex(p: vec3f, n: vec3f, v: vec3f) -> vec3f {
  // never fully sideways, outlines would sparkle
  let facing = max(dot(n, v), 0.2);
  let open = occlusion(p, n);

  // scattered under the surface: each colour wraps around by its own distance
  let wrap = (dot(n, KEY) + BLEED) / (1.0 + BLEED);
  let lit = max(wrap, vec3f(0.0)) * wrap;
  let keyShadow = shadow(p + n * 0.02, KEY, 0.35);
  // shadows let the longest scattering colours in first
  let softened = pow(vec3f(keyShadow), 1.0 - BLEED);
  // light that comes from everywhere reaches hollows too, once scattered
  let ambient = mix(GROUND, SKY, n.y * 0.5 + 0.5) * pow(vec3f(open), 1.0 - BLEED);
  var color = TINT * (KEY_COLOR * lit * softened + ambient) * 0.9;

  color += scattered(p - n * 0.01, normalize(refract(-v, n, 1.0 / 1.4)));

  // satin rubber under a glossy skin
  let satin = KEY_COLOR * sheen(n, v, KEY, 0.58) * keyShadow + BACK_COLOR * sheen(n, v, BACK, 0.5) * 0.5;
  color += satin * vec3f(1.0, 0.95, 0.85) * 0.06;

  // glossy skin
  let r = reflect(-v, n);
  let fresnel = REFLECTANCE + (1.0 - REFLECTANCE) * pow(1.0 - facing, 5.0);
  let mirrored = mix(0.15, 1.0, shadow(p + n * 0.02, r, 0.12)) * mix(open, 1.0, 0.4);
  return color * (1.0 - fresnel) + mix(studio(r, 0.05), studio(r, 0.35), 0.45) * fresnel * mirrored;
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  let direction = rayDirection(in.screen);
  let hit = trace(scene.camera, direction, FAR);
  // the background is a colour, not a light: tone mapping would darken it
  var color = BACKGROUND;
  if (hit.coverage > 0.0) {
    let shaded = shadeLatex(hit.position, surfaceNormal(hit.position), -direction);
    color = mix(BACKGROUND, pow(toneMap(shaded), vec3f(1.0 / 2.2)), saturate(hit.coverage));
  }
  // a bit of noise, dark gradients would show steps otherwise
  let grain = fract(52.9829189 * fract(dot(in.clip.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
  return vec4f(color + grain / 255.0, 1.0);
}
