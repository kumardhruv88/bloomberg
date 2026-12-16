/** True when the browser can draw WebGL. Kept apart from the scenes so checking it does not
 * pull three.js into the page bundle. */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}
