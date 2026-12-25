// Can this computer draw the 3D map? Asked once, before three.js is fetched.
// A failure later on (lost graphics, missing shapes) is remembered for the
// visit, so every screen goes back to its ordinary picture or street map.
let supported: boolean | null = null;
const listeners = new Set<() => void>();

function testContext(): boolean {
  if (typeof WebGL2RenderingContext === 'undefined') return false;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(context);
}

export function scene3dSupported(): boolean {
  supported ??= testContext();
  return supported;
}

export function markScene3dFailed(): void {
  supported = false;
  listeners.forEach((listener) => listener());
}

export function onScene3dChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
