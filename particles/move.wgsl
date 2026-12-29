const REACH = 0.24; // radius of the pointer
const BLAST_REACH = 0.75;

@group(0) @binding(1) var<storage, read> homes: array<vec4f>; // w is a random number
@group(0) @binding(2) var<storage, read_write> grains: array<Grain>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&grains)) { return; }

  let normal = homes[i].xyz;
  let random = homes[i].w;
  let other = fract(random * 917.31); // a second random number, unrelated to the first
  var position = grains[i].position;
  var velocity = grains[i].velocity;

  // Each grain wanders on the surface, on a path of its own that never repeats
  let phase = fract(random * vec3f(311.7, 733.3, 1521.9)) * 6.2832;
  let pace = 0.6 + fract(other * vec3f(53.1, 97.7, 171.3)) * 0.8;
  let turn = scene.wanderTime * pace;
  let stray = (sin(turn + phase) + 0.5 * sin(turn.yzx * 2.3 + phase.zxy)) * scene.wander;
  let ground = normalize(normal + stray);

  // The surface ripples, and a few loose grains hover above it
  let field = swirl(normal, scene.time);
  let loose = pow(other, 24.0) * scene.dust;
  let home = ground * (1.0 + loose * (0.12 + 0.1 * field.x)) + field * (scene.ripple + 0.07 * loose);

  // Each grain comes home at its own pace
  var force = (home - position) * mix(9.0, 26.0, random) - velocity * mix(3.6, 6.0, other);

  // Airborne grains drift with the field
  let height = smoothstep(0.03, 0.5, distance(position, home));
  force += swirl(position * 0.8, scene.time * 1.5 + 7.0) * height * 2.2;

  // The pointer brushes the near side only
  let along = dot(position - scene.eye, scene.ray);
  let away = position - scene.eye - scene.ray * along;
  let gap = length(away);
  let near = smoothstep(0.1, -0.15, dot(position, scene.ray));
  let push = exp(-gap * gap / (REACH * REACH)) * near * scene.touching;
  let speed = min(length(scene.wind), 8.0);
  force += push * (away / max(gap, 0.02) * (2.5 + speed * 5.0)
    + scene.wind * (2.0 + 5.0 * random)
    + normal * speed * 6.0 * other);

  velocity += force * scene.delta;

  // A click throws grains away from where it lands
  let throwAway = position - scene.blast * 0.75;
  let far = distance(position, scene.blast);
  let blast = exp(-far * far / (BLAST_REACH * BLAST_REACH)) * scene.blastForce;
  velocity += (normalize(throwAway + vec3f(1e-4)) + field * 0.25) * blast * mix(0.25, 1.0, random * other + 0.2);

  grains[i].position = position + velocity * scene.delta;
  grains[i].velocity = velocity;
}
