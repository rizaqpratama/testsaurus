import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ApiError, buildQueryString, getAuthHeaders, setAccessToken } from './client';

describe('buildQueryString', () => {
  it('returns empty string for empty params', () => {
    expect(buildQueryString({})).toBe('');
  });

  it('omits undefined, null, and empty string values', () => {
    expect(buildQueryString({ a: undefined, b: null, c: '', d: 'keep' })).toBe(
      '?d=keep',
    );
  });

  it('serializes primitive values', () => {
    const qs = buildQueryString({ page: 2, limit: 10, q: 'hello' });
    expect(qs).toContain('page=2');
    expect(qs).toContain('limit=10');
    expect(qs).toContain('q=hello');
  });

  it('serializes arrays by repeating the key', () => {
    const qs = buildQueryString({ tags: ['a', 'b'] });
    expect(qs).toContain('tags=a');
    expect(qs).toContain('tags=b');
  });

  it('JSON-stringifies metadata objects', () => {
    const qs = buildQueryString({ metadata: { key: 'val' } });
    const decoded = decodeURIComponent(qs.slice(1));
    const params = new URLSearchParams(decoded);
    expect(JSON.parse(params.get('metadata')!)).toEqual({ key: 'val' });
  });

  it('converts booleans to strings', () => {
    expect(buildQueryString({ active: true })).toContain('active=true');
  });

  it('converts numbers to strings', () => {
    expect(buildQueryString({ id: 42 })).toContain('id=42');
  });
});

describe('ApiError', () => {
  it('sets status and message', () => {
    const err = new ApiError(404, 'Not found');
    expect(err.status).toBe(404);
    expect(err.message).toBe('Not found');
    expect(err.name).toBe('ApiError');
  });

  it('is an instance of Error', () => {
    const err = new ApiError(500, 'Server error');
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(ApiError);
  });
});

describe('getAuthHeaders / setAccessToken', () => {
  beforeEach(() => {
    setAccessToken('');
  });

  it('returns empty object when no token is set', () => {
    expect(getAuthHeaders()).toEqual({});
  });

  it('returns Authorization header when token is set', () => {
    setAccessToken('test-token');
    expect(getAuthHeaders()).toEqual({ Authorization: 'Bearer test-token' });
  });
});