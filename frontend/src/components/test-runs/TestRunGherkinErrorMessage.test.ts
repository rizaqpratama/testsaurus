import { describe, expect, it } from 'vitest';
import { isGherkinRunBlockError } from './TestRunGherkinErrorMessage';

describe('isGherkinRunBlockError', () => {
  it('detects aggregate run-block messages', () => {
    expect(
      isGherkinRunBlockError(
        'Cannot create test run: 12 selected test cases have invalid Gherkin. Fix them in Review Anomaly → Invalid Gherkin, then try again.',
      ),
    ).toBe(true);
  });

  it('detects legacy single-case messages', () => {
    expect(
      isGherkinRunBlockError(
        'Invalid Gherkin for test case #9970: Line 91: A tag line (starting with @) is in the wrong place.',
      ),
    ).toBe(true);
  });

  it('returns false for unrelated errors', () => {
    expect(isGherkinRunBlockError('Internal server error')).toBe(false);
  });
});
