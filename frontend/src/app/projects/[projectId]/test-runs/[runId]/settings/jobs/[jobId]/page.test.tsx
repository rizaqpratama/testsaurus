import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import Page from './page';

vi.mock('@/components/test-runs/TestRunJobSettings', () => ({ default: () => null }));

describe('Job settings route', () => {
  it.each([
    ['legacy-job%3A0%3AJob%25201', 'legacy-job:0:Job%201'],
    ['job-123', 'job-123'],
    ['job%3Aslash%2Fpercent%25', 'job:slash/percent%'],
    ['invalid%escape', 'invalid%escape'],
  ])('passes the stored job identity for path segment %s', async (jobId, expected) => {
    const page = await Page({ params: Promise.resolve({ projectId: '2', runId: '117', jobId }) });
    const component = page.props.children as ReactElement<{ projectId: number; runId: number; jobId: string }>;
    expect(component.props).toEqual({ projectId: 2, runId: 117, jobId: expected });
  });
});
