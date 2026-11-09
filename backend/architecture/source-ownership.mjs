import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(backendRoot, 'src');

export const contextRoots = ['identity', 'test-management', 'test-execution', 'intelligence', 'platform'];

// Application composition files directly under src/. app.module.ts and main.ts also
// have their own import rule in eslint-plugin.mjs.
const rootFiles = ['app.module.ts', 'main.ts', 'vitest-compat.d.ts'];

/**
 * Valid sources are the five contexts, shared/ and the named root files. Any other
 * root, including every retired flat business root, fails closed: it needs a
 * recorded owner before it can hold source.
 */
export function isKnownSourcePath(filePath) {
  const relative = path.relative(sourceRoot, path.resolve(filePath)).split(path.sep);
  if (relative[0] === '..') return true;
  if (relative.length === 1) return rootFiles.includes(relative[0]);
  return [...contextRoots, 'shared'].includes(relative[0]);
}

/** The owning context, or null for shared/, root files and anything outside src/. */
export function contextOwner(filePath) {
  const first = path.relative(sourceRoot, path.resolve(filePath)).split(path.sep)[0];
  return contextRoots.includes(first) ? first : null;
}

export { backendRoot, sourceRoot };
