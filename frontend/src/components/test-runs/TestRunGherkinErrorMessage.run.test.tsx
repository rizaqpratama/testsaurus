import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import TestRunGherkinErrorMessage from './TestRunGherkinErrorMessage';

const message = 'Cannot create test run: 1 selected test case has invalid Gherkin. Fix them in Review Anomaly → Invalid Gherkin, then try again.';

afterEach(cleanup);

describe('TestRunGherkinErrorMessage run scope', () => {
  it('links a blocked run to its own invalid-Gherkin review', () => {
    render(<TestRunGherkinErrorMessage projectId={1} runId={14} message={message} />);
    expect(screen.getByRole('link').getAttribute('href')).toBe('/projects/1/test-runs/14/review#invalid-gherkin');
  });

  it('keeps the project list link without a run and does not announce when told not to', () => {
    render(<TestRunGherkinErrorMessage projectId={1} announce={false} message={message} />);
    expect(screen.getByRole('link').getAttribute('href')).toBe('/projects/1/review-anomaly/invalid-gherkin');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
