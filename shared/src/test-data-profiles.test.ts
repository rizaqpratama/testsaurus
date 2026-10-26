import { describe, expect, it } from 'vitest';
import { buildTestDataProfileNameOptions, sortTestDataProfileNames } from '@testsaurus/shared';

describe('test data profile helpers', () => {
  it('sortTestDataProfileNames puts default first', () => {
    expect(sortTestDataProfileNames(['zebra', 'default', 'alpha'])).toEqual(['default', 'alpha', 'zebra']);
  });

  it('buildTestDataProfileNameOptions preserves legacy values not in the repo list', () => {
    expect(buildTestDataProfileNameOptions(
      [{ name: 'demo', path: 'tests/data/demo.yml' }],
      'legacy-custom',
    )).toEqual(['demo', 'legacy-custom']);
  });
});
