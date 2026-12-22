struct Uniforms {
  viewProjection: mat4x4f,
  camera: vec3f,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>; // on the unit sphere
@group(0) @binding(2) var<storage, read> neighbours: array<array<u32, 6>>;
@group(0) @binding(3) var<storage, read> stencils: array<array<vec4f, 6>>; // slope, curvature
@group(0) @binding(4) var<storage, read> surface: array<vec4f>; // position, how much of a shoe it is

struct Varyings {
  @builtin(position) clip: vec4f,
  @location(0) view: vec3f, // from the surface to the camera
  @location(1) normal: vec3f,
}

// Moving along the sphere in two directions gives two tangents of the deformed surface.
fn surfaceNormal(index: u32) -> vec3f {
  let sphere = positions[index].xyz;
  let along = select(vec3f(sphere.z, 0.0, -sphere.x), vec3f(0.0, -sphere.z, sphere.y), abs(sphere.y) > 0.9);
  let across = cross(sphere, along);

  var tangent = vec3f(0.0);
  var bitangent = vec3f(0.0);
  for (var k = 0u; k < 6; k++) {
    let edge = surface[neighbours[index][k]].xyz - surface[index].xyz;
    let slope = stencils[index][k].xyz;
    tangent += edge * dot(slope, along);
    bitangent += edge * dot(slope, across);
  }
  return normalize(cross(tangent, bitangent));
}

@vertex
fn vertex(@builtin(vertex_index) index: u32) -> Varyings {
  let world = surface[index].xyz;

  var out: Varyings;
  out.clip = u.viewProjection * vec4f(world, 1.0);
  out.view = u.camera - world;
  // The +z isn't physical, it is what gives the 2019 version its soft shading. The shoe gets
  // less of it, to keep its details readable.
  out.normal = normalize(surfaceNormal(index) + vec3f(0.0, 0.0, mix(1.0, 0.3, surface[index].w)));
  return out;
}

// Blinn-Phong with the same normalization and Fresnel as three.js' MeshPhongMaterial,
// written straight to the screen without gamma, as three.js did in 2019.

const DIFFUSE = vec3f(228.0, 236.0, 250.0) / 255.0;
const SPECULAR = 17.0 / 255.0;
const SHININESS = 200.0;
const AMBIENT = vec3f(16.0, 18.0, 40.0) / 255.0 * 0.7;
// Directions in the room, the lights don't follow the camera or the pointer.
const LIGHT_TOP = vec3f(0.0, 0.928476690885259, 0.371390676354104);
const LIGHT_SIDE = vec3f(-0.824163383692134, -0.137360563948689, 0.549442255794756);

// max(x, 0) with a rounded corner. The hard cut of a plain clamp shows as a thin line where the
// light stops.
fn softClamp(x: f32) -> f32 {
  const K = 0.12;
  return select(max(x, 0.0), (x + K) * (x + K) / (4.0 * K), abs(x) < K);
}

fn shade(n: vec3f, v: vec3f, l: vec3f, intensity: f32) -> vec3f {
  let h = normalize(l + v);
  let dotLH = saturate(dot(l, h));
  let fresnel = (1.0 - SPECULAR) * exp2((-5.55473 * dotLH - 6.98316) * dotLH) + SPECULAR;
  let highlight = fresnel * 0.25 * (SHININESS * 0.5 + 1.0) * pow(saturate(dot(n, h)), SHININESS);
  return (DIFFUSE + highlight) * softClamp(dot(n, l)) * intensity;
}

@fragment
fn fragment(in: Varyings) -> @location(0) vec4f {
  let n = normalize(in.normal);
  let v = normalize(in.view);
  let color = AMBIENT * DIFFUSE + shade(n, v, LIGHT_TOP, 0.65) + shade(n, v, LIGHT_SIDE, 0.1);
  return vec4f(color, 1.0);
}
