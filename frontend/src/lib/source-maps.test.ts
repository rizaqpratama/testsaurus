import { describe, it, expect } from 'vitest';
import { isSourceMapRequest, refusesSourceMaps } from './source-maps';

/**
 * Issue #98 (pen test finding #10): the deployed frontend served
 * `/static/js/main.13652d0f.js.map`, which reconstructs the original sources.
 */
describe('isSourceMapRequest', () => {
  it('catches the path the finding reported', () => {
    expect(isSourceMapRequest('/static/js/main.13652d0f.js.map')).toBe(true);
  });

  it.each([
    '/_next/static/chunks/main-app.js.map',
    '/_next/static/css/app.css.map',
    '/docs/_next/static/chunks/framework.js.map',
    '/vendor/bundle.mjs.map',
    '/SOURCE.MAP',
  ])('catches %s', (pathname) => {
    expect(isSourceMapRequest(pathname)).toBe(true);
  });

  it('ignores a query string, which a scanner will happily add', () => {
    expect(isSourceMapRequest('/static/js/main.js.map?v=2')).toBe(true);
    expect(isSourceMapRequest('/static/js/main.js.map#x')).toBe(true);
  });

  it.each([
    '/',
    '/projects/42',
    '/_next/static/chunks/main-app.js',
    '/mapping',
    '/roadmap',
    '/api/sitemap.xml',
  ])('leaves %s alone', (pathname) => {
    expect(isSourceMapRequest(pathname)).toBe(false);
  });
});

describe('refusesSourceMaps', () => {
  it('refuses them in a deployed build', () => {
    expect(refusesSourceMaps('production')).toBe(true);
  });

  it.each(['development', 'test', undefined])('leaves them alone when NODE_ENV is %s', (nodeEnv) => {
    // next dev serves maps so devtools can resolve a stack frame; the finding is
    // about the deployed frontend, not a localhost dev server.
    expect(refusesSourceMaps(nodeEnv)).toBe(false);
  });
});
