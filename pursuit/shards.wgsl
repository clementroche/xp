// Each shard is blown away from its place in the statue, then pulled back to the centre, where it
// drifts and tumbles in noise. On every beat, all of them burst out and leap to another place in the
// noise.

struct Params {
  time: f32,
  easing: f32,
  age: f32, // of the explosion, in seconds
  pulse: f32,
  beats: f32,
}

struct Shard {
  offset: vec3f,
  angle: f32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> pivots: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> shards: array<Shard>;

const TAU = 6.283185307179586;
const CENTRE = vec3f(0.0, 0.8, 0.0);
const CLOUD_SIZE = 0.55;
const BLAST_TIME = 0.4; // seconds before the shards are pulled back
const BLAST_DRAG = 6.0; // how suddenly they slow down

fn hash(p: vec3f) -> vec3f {
  var q = vec3u(vec3i(p)) * vec3u(1597334673u, 3812015801u, 2798796415u);
  let n = (q.x ^ q.y ^ q.z) * vec3u(1597334673u, 3812015801u, 2798796415u);
  return vec3f(n) / f32(0xffffffffu) * 2.0 - 1.0;
}

// Simplex noise, between -1 and 1
fn noise(p: vec3f) -> f32 {
  let cell = floor(p + dot(p, vec3f(1.0 / 3.0)));
  let a = p - cell + dot(cell, vec3f(1.0 / 6.0));
  let e = step(vec3f(0.0), a - a.yzx);
  let i1 = e * (1.0 - e.zxy);
  let i2 = 1.0 - e.zxy * (1.0 - e);
  let b = a - i1 + 1.0 / 6.0;
  let c = a - i2 + 1.0 / 3.0;
  let d = a - 0.5;
  let w = pow(max(0.6 - vec4f(dot(a, a), dot(b, b), dot(c, c), dot(d, d)), vec4f(0.0)), vec4f(4.0));
  let gradients = vec4f(
    dot(a, hash(cell)),
    dot(b, hash(cell + i1)),
    dot(c, hash(cell + i2)),
    dot(d, hash(cell + 1.0)),
  );
  return clamp(dot(w, gradients) * 52.0, -1.0, 1.0);
}

@compute @workgroup_size(64)
fn update(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&shards)) {
    return;
  }
  if (params.age == 0.0) {
    shards[i] = Shard();
    return;
  }

  // A random point on a sphere
  let random = fract(pivots[i].w * vec2f(1.0, 4096.0));
  let z = random.y * 2.0 - 1.0;
  let home = vec3f(sqrt(1.0 - z * z) * vec2f(cos(random.x * TAU), sin(random.x * TAU)), z);

  let t = params.time;
  let leap = t + params.beats * 0.7;
  let drift = vec3f(
    noise(vec3f(leap, home.yz * 2.5)),
    noise(vec3f(home.x * 2.5, leap, home.z * 2.5)),
    noise(vec3f(home.xy * 2.5, leap)),
  );
  // Pulled together at the centre of the statue, away from it on a beat
  let reach = 0.25 + 0.55 * fract(random.x * 13.0) + params.pulse * (0.4 + 0.8 * fract(random.x * 7.0));
  let goal = CENTRE + (home * reach + drift * 0.35) * CLOUD_SIZE - pivots[i].xyz;
  if (params.age < BLAST_TIME) {
    // The closer to the centre, the harder it is blown
    let away = pivots[i].xyz - CENTRE;
    let direction = normalize(away + home * 0.25);
    let speed = (1.0 + 0.9 * fract(random.x * 5.0)) / (0.6 + 0.5 * length(away));
    shards[i].offset = direction * speed * (1.0 - exp(-BLAST_DRAG * params.age));
  } else {
    let pull = smoothstep(BLAST_TIME, BLAST_TIME + 0.6, params.age);
    shards[i].offset = mix(shards[i].offset, goal, params.easing * pull);
  }
  let spin = 1.0 - exp(-2.5 * params.age);
  shards[i].angle = 5.0 * noise(home * 0.5 + vec3f(t, 0.0, 17.0)) * spin;
}
