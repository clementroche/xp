// The headline, and solids that are black with white edges.

struct Scene {
  viewProjection: mat4x4f,
  headline: vec4f, // rotation around x, rotation around y, size
  line: f32, // half the width of an edge, in pixels
}

struct Solid {
  rotation: vec4f,
  position: vec4f,
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<storage, read> solids: array<Solid>;
@group(0) @binding(2) var headline: texture_2d<f32>;
@group(0) @binding(3) var trilinear: sampler;

struct SolidVaryings {
  @builtin(position) clip: vec4f,
  @location(0) sides: vec3f,
}

@vertex
fn solidVertex(
  @location(0) position: vec3f,
  @location(1) sides: vec3f,
  @builtin(instance_index) index: u32,
) -> SolidVaryings {
  let solid = solids[index];
  let t = 2.0 * cross(solid.rotation.xyz, position);
  let rotated = position + solid.rotation.w * t + cross(solid.rotation.xyz, t);
  return SolidVaryings(scene.viewProjection * vec4f(rotated + solid.position.xyz, 1.0), sides);
}

@fragment
fn solidFragment(in: SolidVaryings) -> @location(0) vec4f {
  // As far as the diagonal of a square is concerned, it's 1 all over the triangle: no width there
  let pixel = max(fwidth(in.sides), vec3f(1e-6));
  let distance = in.sides / pixel;
  let edges = 1.0 - smoothstep(vec3f(scene.line - 0.5), vec3f(scene.line + 0.5), distance);
  return vec4f(vec3f(max(max(edges.x, edges.y), edges.z)), 1.0);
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
  return textureSample(headline, trilinear, in.uv);
}
