/**
 * Work to redo after a lost WebGL context comes back. Modules that keep their own GL objects (the
 * Three.js renderer) register here, so the engine does not have to import them, and they can be
 * loaded only when a style needs them.
 */
const hooks = new Set<(gl: WebGL2RenderingContext) => void>();

export function onContextRestored(fn: (gl: WebGL2RenderingContext) => void) {
  hooks.add(fn);
}

export function runContextRestored(gl: WebGL2RenderingContext) {
  for (const fn of hooks) fn(gl);
}
