// @vitest-environment node
//
// The chatbot's script sandbox needs two files that Next does not know are
// used. If an upgrade moves one, everything here still works and only the
// production image is missing it, so check that each one is where we say.
import { existsSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import nextConfig from '../../../next.config';

const PI = './node_modules/@earendil-works/pi-codemode/dist';
const included = nextConfig.outputFileTracingIncludes?.['/api/chat'];

describe('files copied into the image for chat scripts', () => {
  it('includes the worker and the engine, where they are today', () => {
    expect(included).toEqual([`${PI}/**/*.js`, './node_modules/quickjs-wasi/quickjs.wasm']);
    expect(existsSync(`${PI}/runtime/worker.js`)).toBe(true);
    expect(existsSync('./node_modules/quickjs-wasi/quickjs.wasm')).toBe(true);
  });

  it('keeps the sandbox package out of the bundle', () => {
    expect(nextConfig.serverExternalPackages).toContain('@earendil-works/pi-codemode');
  });
});
