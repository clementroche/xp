// Finds which point of the liquid is under the pointer.

@group(1) @binding(0) var<storage, read_write> touch: vec4f; // w is 0 when the pointer misses

@compute @workgroup_size(1)
fn pick() {
  let hit = trace(scene.camera, rayDirection(scene.pointer), FAR);
  touch = vec4f(hit.position, select(0.0, 1.0, hit.coverage >= 1.0 && scene.pointer.x < 2.0));
}
