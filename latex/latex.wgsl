// Draws the latex and its vial on a triangle that covers the screen.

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
const TINT = vec3f(0.08, 0.076, 0.13);
const GLOW = vec3f(0.75, 0.3, 0.8);
const ABSORPTION = vec3f(11.0, 21.0, 9.5); // per unit of thickness
const BLEED = vec3f(0.5, 0.22, 0.36); // how far light wraps past the edge of the shadow
const REFLECTANCE = 0.06;

// The studio. Directions in the room, lights don't follow the camera or the pointer.
const KEY = vec3f(-0.3244, 0.8111, 0.4867); // large softbox, above
const BACK = vec3f(0.5571, 0.3714, -0.7428); // behind, shines through the latex
const KEY_COLOR = vec3f(1.0, 0.97, 0.95) * 1.9;
const BACK_COLOR = vec3f(0.85, 0.8, 1.0) * 2.6;
const SKY = vec3f(0.12, 0.125, 0.19);
const GROUND = vec3f(0.028, 0.02, 0.045);
const BACKGROUND = vec3f(10.0) / 255.0;
const BACKDROP = vec3f(0.0021); // the same, before tone mapping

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
  light += vec3f(0.75, 0.8, 1.0) * 3.0 * softbox(direction, LEFT, vec3f(0.3714, 0.0, 0.9285), vec2f(0.12, 1.1), blur);
  const RIGHT = vec3f(0.8944, 0.0, -0.4472);
  light += vec3f(1.0, 0.72, 0.85) * 3.5 * softbox(direction, RIGHT, vec3f(0.4472, 0.0, 0.8944), vec2f(0.22, 1.3), blur);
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

// How much latex light has to cross to come out here.
fn thickness(p: vec3f, direction: vec3f) -> f32 {
  const STEPS = 7;
  var inside = 0.0;
  var before = 0.0;
  for (var i = 1; i <= STEPS; i++) {
    let t = 1.3 * pow(f32(i) / f32(STEPS), 1.8);
    let d = latex(p + direction * t, false);
    inside += (t - before) * smoothstep(1.0, -1.0, d / max((t - before) * 0.7, 0.015));
    before = t;
  }
  return inside;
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

// Without gloss where latex touches the glass: there is no air in between to reflect anything.
fn shadeLatex(p: vec3f, n: vec3f, v: vec3f, gloss: f32) -> vec3f {
  // never fully sideways, outlines would sparkle
  let facing = max(dot(n, v), 0.2);
  let open = occlusion(p, n);

  // scattered under the surface: each colour wraps around by its own distance
  let wrap = (dot(n, KEY) + BLEED) / (1.0 + BLEED);
  let lit = max(wrap, vec3f(0.0)) * wrap;
  let keyShadow = shadow(p + n * 0.02, KEY, 0.35);
  // shadows let the longest scattering colours in first
  let softened = pow(vec3f(keyShadow), 1.0 - BLEED);
  let ambient = mix(GROUND, SKY, n.y * 0.5 + 0.5) * 1.6 * mix(TINT, vec3f(1.0), open * 0.5) * open;
  var color = TINT * (KEY_COLOR * lit * softened + ambient);

  // through the latex: from the light behind, and straight ahead for the thin parts
  let inside = p - n * 0.015;
  let through = exp(-ABSORPTION * thickness(inside, normalize(BACK - n * 0.3)));
  let depth = exp(-ABSORPTION * thickness(inside, -v) * 1.4);
  let halo = pow(saturate(dot(-v, normalize(BACK + n * 0.35)) * 0.5 + 0.5), 2.0);
  color += GLOW * BACK_COLOR * through * (0.1 + 0.6 * halo) * 0.34;
  color += GLOW * depth * 0.03;

  // glossy skin
  let r = reflect(-v, n);
  let fresnel = REFLECTANCE + (1.0 - REFLECTANCE) * pow(1.0 - facing, 5.0);
  let mirrored = mix(0.15, 1.0, shadow(p + n * 0.02, r, 0.12)) * mix(open, 1.0, 0.4) * gloss;
  return color * (1.0 - fresnel * gloss) + studio(r, 0.07) * fresnel * mirrored;
}

// The metal cap, with the rubber stopper under it.
fn metalDistance(p: vec3f) -> f32 {
  let q = profile(p) - vec2f(0.0, scene.cap);
  let ring = box(q - vec2f(0.0, 1.37), vec2f(0.62, 0.2), 0.05);
  let rim = box(q - vec2f(0.0, 1.58), vec2f(0.56, 0.05), 0.03);
  let hollow = box(q - vec2f(0.0, 1.2), vec2f(0.55, 0.24), 0.02);
  let button = box(q - vec2f(0.0, 1.66), vec2f(0.24, 0.1), 0.04); // carved out, shows the rubber
  return max(smin(ring, rim, 0.04), -min(hollow, button));
}
fn rubberDistance(p: vec3f) -> f32 {
  let q = profile(p) - vec2f(0.0, scene.cap);
  return min(box(q - vec2f(0.0, 1.5), vec2f(0.53, 0.06), 0.02), box(q - vec2f(0.0, 1.27), vec2f(0.31, 0.24), 0.04));
}
fn capDistance(p: vec3f) -> f32 {
  if (scene.cap > 8.0) {
    return FAR;
  }
  return min(metalDistance(p), rubberDistance(p));
}
fn capNormal(p: vec3f) -> vec3f {
  const E = vec2f(0.003, 0.0);
  return normalize(vec3f(
    capDistance(p + E.xyy) - capDistance(p - E.xyy),
    capDistance(p + E.yxy) - capDistance(p - E.yxy),
    capDistance(p + E.yyx) - capDistance(p - E.yyx),
  ));
}
fn glassNormal(p: vec3f) -> vec3f {
  const E = vec2f(0.003, 0.0);
  return normalize(vec3f(
    glassDistance(p + E.xyy) - glassDistance(p - E.xyy),
    glassDistance(p + E.yxy) - glassDistance(p - E.yxy),
    glassDistance(p + E.yyx) - glassDistance(p - E.yyx),
  ));
}

fn shadeCap(p: vec3f, v: vec3f) -> vec3f {
  let n = capNormal(p);
  let facing = max(dot(n, v), 0.2);
  let light = mix(GROUND, SKY, n.y * 0.5 + 0.5) + KEY_COLOR * max(dot(n, KEY), 0.0);
  let sheen = pow(1.0 - facing, 5.0);
  if (rubberDistance(p) < metalDistance(p)) {
    return light * vec3f(0.03, 0.028, 0.035) + studio(reflect(-v, n), 0.5) * mix(0.03, 0.4, sheen);
  }
  // spun aluminium: reflections smeared around the axis
  let brushed = normalize(n + vec3f(0.0, 0.012 * sin(p.y * 420.0), 0.0));
  return light * 0.16 + studio(reflect(-v, brushed), 0.4) * mix(vec3f(0.5, 0.5, 0.53), vec3f(1.0), sheen);
}

// How far a ray goes before it meets the vial or its cap, FAR when it doesn't.
fn findVial(origin: vec3f, direction: vec3f) -> Hit {
  // a cylinder around it, to skip most rays
  let a = dot(direction.xz, direction.xz);
  let b = dot(origin.xz, direction.xz);
  let c = dot(origin.xz, origin.xz) - 0.8 * 0.8;
  let inside = b * b - a * c;
  var grazed = Hit(vec3f(0.0), FAR, 0.0);
  if (inside < 0.0) {
    return grazed;
  }
  var t = max((-b - sqrt(inside)) / a, 0.0);
  let end = (-b + sqrt(inside)) / a;
  for (var i = 0; i < 80 && t < end; i++) {
    let p = origin + direction * t;
    let d = min(glassDistance(p), capDistance(p));
    let coverage = 0.5 - d / (scene.pixel * max(t, 4.0));
    if (coverage > grazed.coverage) {
      grazed = Hit(p, t, coverage);
    }
    if (d < 0.0008) {
      return Hit(p, t, 1.0);
    }
    t += d * 0.95;
  }
  return grazed;
}

// Text printed on the vial, read from bottom to top. Returns how much ink there is.
fn ink(p: vec3f) -> f32 {
  let around = atan2(p.x, p.z) * 0.76;
  let uv = vec2f((p.y + 1.62) / 2.3, around / 0.575 + 0.5);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || length(p.xz) < 0.7) {
    return 0.0;
  }
  return textureSampleLevel(label, linear, uv, 0.0).r;
}

const NOTHING = 0;
const LATEX = 1;
const CAP = 2;
const GLASS = 1.5; // refractive index
const GLASS_TINT = vec3f(0.5, 0.28, 0.32); // absorbed per unit of thickness

// Follows light backwards from the eye: through each wall of glass, bending on the way, until it
// reaches something opaque or leaves.
fn render(start: vec3f) -> vec4f {
  var origin = scene.camera;
  var direction = start;
  var through = vec3f(1.0);
  var color = vec3f(0.0);
  var coverage = 1.0;

  // what the ray ends on
  var end = NOTHING;
  var p = vec3f(0.0);
  var n = vec3f(0.0);
  var gloss = 1.0;

  for (var wall = 0; wall < 4; wall++) {
    let vial = findVial(origin, direction);
    let hit = trace(origin, direction, vial.distance);
    p = vial.position;
    if (hit.coverage >= 1.0 || (vial.coverage < 1.0 && wall == 0 && hit.coverage > vial.coverage)) {
      p = hit.position;
      coverage = hit.coverage;
      end = LATEX;
      break;
    }
    if (vial.coverage < 1.0) {
      // it leaves, or only touches the outline
      if (wall == 0 && vial.coverage > 0.0) {
        return vec4f(studio(reflect(direction, glassNormal(p)), 0.05) * 0.4, vial.coverage);
      }
      break;
    }
    if (capDistance(p) < glassDistance(p)) {
      end = CAP;
      break;
    }

    // into the glass
    n = glassNormal(p);
    let facing = max(-dot(direction, n), 0.12);
    let fresnel = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
    let printed = ink(p) * step(0.0, -dot(direction, vec3f(p.x, 0.0, p.z)));
    let light = mix(GROUND, SKY, n.y * 0.5 + 0.5) * 2.0 + KEY_COLOR * (max(dot(n, KEY), 0.0) + 0.12) * 0.6;
    color += through * studio(reflect(direction, n), 0.04) * fresnel;
    color += through * 0.78 * light * printed * (1.0 - fresnel);
    through *= (1.0 - fresnel) * (1.0 - printed);
    direction = refract(direction, n, 1.0 / GLASS);

    var t = 0.004;
    for (var i = 0; i < 28; i++) {
      let d = -glassDistance(p + direction * t);
      if (d < 0.0006) {
        break;
      }
      t += d;
    }
    p += direction * t;
    through *= exp(-GLASS_TINT * t);

    // and out of it, either into latex or into air
    n = -glassNormal(p);
    if (latex(p + direction * 0.012, false) < 0.004) {
      gloss = 0.0;
      end = LATEX;
      break;
    }
    let bent = refract(direction, n, GLASS);
    if (dot(bent, bent) < 0.5) {
      // trapped, the light keeps running inside the wall. Follow it once.
      direction = reflect(direction, n);
      through *= 0.7;
      origin = p + direction * 0.09;
      continue;
    }
    color += through * studio(reflect(direction, n), 0.05) * 0.04;
    direction = bent;
    origin = p + direction * 0.006;
  }

  if (end == LATEX) {
    if (gloss > 0.0) {
      n = surfaceNormal(p);
    }
    color += through * shadeLatex(p, n, -direction, gloss);
  } else if (end == CAP) {
    color += through * shadeCap(p, -direction);
  } else {
    color += through * BACKDROP;
  }
  return vec4f(color, coverage);
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  let result = render(rayDirection(in.screen));
  let color = pow(toneMap(result.rgb), vec3f(1.0 / 2.2));
  // a bit of noise, dark gradients would show steps otherwise
  let grain = fract(52.9829189 * fract(dot(in.clip.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
  return vec4f(mix(BACKGROUND, color, saturate(result.a)) + grain / 255.0, 1.0);
}
