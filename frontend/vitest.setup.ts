import { Storage } from 'happy-dom';

/**
 * Node 25 defines `localStorage` / `sessionStorage` as accessors on globalThis.
 * Without `--localstorage-file` they yield inert objects with no `getItem` /
 * `setItem` / `clear`, and because the properties already exist, happy-dom
 * declines to install its own Storage over them — `window.localStorage` and
 * `globalThis.localStorage` are both the broken Node stub. Tests and zustand's
 * persist middleware then fail with "localStorage.clear is not a function".
 *
 * Overwrite both globals with real happy-dom Storage instances so the
 * environment behaves like the browser it claims to emulate.
 */
for (const key of ['localStorage', 'sessionStorage'] as const) {
  if (typeof globalThis[key]?.clear !== 'function') {
    Object.defineProperty(globalThis, key, {
      value: new Storage(),
      configurable: true,
      writable: true,
    });
  }
}
