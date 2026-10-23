import { beforeEach, describe, expect, it, vi } from 'vitest';
import { testRunReportsApi } from './test-run-reports';

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    get: vi.fn(),
    post: vi.fn(),
    download: vi.fn(),
  },
}));

vi.mock('./client', () => ({
  api: mockApi,
  buildQueryString: (params: Record<string, unknown>) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value == null || value === '') continue;
      if (Array.isArray(value)) value.forEach((item) => query.append(key, String(item)));
      else query.set(key, String(value));
    }
    return query.size ? `?${query.toString()}` : '';
  },
}));

describe('testRunReportsApi', () => {
  beforeEach(() => vi.clearAllMocks());

  it('loads a build overview and forwards abort signals', () => {
    const controller = new AbortController();
    testRunReportsApi.overview(7, 19, 4, { signal: controller.signal });
    expect(mockApi.get).toHaveBeenCalledWith('/projects/7/test-runs/19/reports?build=4', { signal: controller.signal });
  });

  it('encodes repeated outcome and tag filters on the scenario request', () => {
    testRunReportsApi.scenarios(7, 19, {
      build: 4,
      generation: 'generation / 4',
      q: 'login flow',
      outcome: ['failed', 'broken'],
      tags: ['smoke', 'desktop'],
      suite: 'Payments',
      sort: 'duration',
      page: 2,
      limit: 50,
    });
    const [path] = mockApi.get.mock.calls[0];
    const url = new URL(path, 'http://localhost');
    expect(url.pathname).toBe('/projects/7/test-runs/19/reports/scenarios');
    expect(url.searchParams.getAll('outcome')).toEqual(['failed', 'broken']);
    expect(url.searchParams.getAll('tags')).toEqual(['smoke', 'desktop']);
    expect(url.searchParams.get('generation')).toBe('generation / 4');
    expect(url.searchParams.get('page')).toBe('2');
  });

  it('uses the protected attachment route with build and generation identity', () => {
    testRunReportsApi.attachment(7, 19, 'asset/1', { build: 4, generation: 'generation-4' });
    expect(mockApi.download).toHaveBeenCalledWith('/projects/7/test-runs/19/reports/attachments/asset%2F1?build=4&generation=generation-4');
  });

  it('posts regeneration scoped to a build', () => {
    testRunReportsApi.regenerate(7, 19, { build: 4, generation: 'generation-4' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/7/test-runs/19/reports/regenerate', { build: 4, generation: 'generation-4' });
  });
});
