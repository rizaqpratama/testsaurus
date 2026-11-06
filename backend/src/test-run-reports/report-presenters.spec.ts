import { describe, expect, it } from 'vitest';
import {
  attachmentIndexKeys,
  buildOverviewGroups,
  buildScenarioTree,
  isAttachmentPreviewable,
  serializeStepTree,
} from './report-presenters';
import type { TestRunReportScenario } from '../test-execution/domain/test-run-report-scenario.entity';

describe('report tree', () => {
  it('nests suites and keeps parameterized scenarios separate', () => {
    const nodes = buildScenarioTree(
      [
        {
          allureUuid: 'a',
          name: 'Login',
          labels: [
            { name: 'parentSuite', value: 'Web' },
            { name: 'suite', value: 'Auth' },
          ],
          originalStatus: 'failed',
          start: 0,
          stop: 10,
        },
        {
          allureUuid: 'b',
          name: 'Login',
          labels: [
            { name: 'parentSuite', value: 'Web' },
            { name: 'suite', value: 'Auth' },
            { name: 'subSuite', value: 'SSO' },
          ],
          originalStatus: 'passed',
          start: 0,
          stop: 5,
        },
      ],
      'suites',
    );

    expect(nodes).toHaveLength(1);
    expect(nodes[0].name).toBe('Web');
    expect(nodes[0].counts?.total).toBe(2);
    const auth = nodes[0].children?.find((child) => child.name === 'Auth');
    expect(auth?.children?.map((child) => child.kind)).toEqual(['group', 'scenario']);
    expect(auth?.children?.find((child) => child.kind === 'scenario')?.scenarioUuid).toBe('a');
    expect(auth?.children?.find((child) => child.name === 'SSO')?.children?.[0].scenarioUuid).toBe('b');
  });

  it('counts broken with failed and unknown as error', () => {
    const groups = buildOverviewGroups(
      [
        { isLatestAttempt: true, originalStatus: 'broken', labels: [{ name: 'feature', value: 'Auth' }] },
        { isLatestAttempt: true, originalStatus: 'unknown', labels: [{ name: 'feature', value: 'Auth' }] },
        { isLatestAttempt: true, originalStatus: 'passed', labels: [{ name: 'feature', value: 'Auth' }] },
      ] as TestRunReportScenario[],
      'behaviors',
    );
    expect(groups).toEqual([
      expect.objectContaining({
        name: 'Auth',
        counts: { passed: 1, failed: 1, skipped: 0, error: 1, total: 3 },
      }),
    ]);
  });
});

describe('attachment presentation', () => {
  it('matches a step attachment by basename when the zip path is nested', () => {
    const keys = attachmentIndexKeys({
      stepPath: 'Open page',
      fixtureKind: null,
      zipSourcePath: 'a/shot.png',
    });
    const index = new Map(keys.map((key) => [key, { id: 'att-1', name: 'shot', mediaType: 'image/png', size: 3 }]));
    const steps = serializeStepTree(
      [{ name: 'Open page', status: 'passed', attachments: [{ name: 'shot', source: 'shot.png', type: 'image/png' }], steps: [] }],
      index,
    );
    expect(steps[0].attachments).toEqual([
      { id: 'att-1', name: 'shot', mediaType: 'image/png', size: 3 },
    ]);
  });

  it('does not preview svg or html', () => {
    expect(isAttachmentPreviewable('image/png')).toBe(true);
    expect(isAttachmentPreviewable('image/svg+xml')).toBe(false);
    expect(isAttachmentPreviewable('text/html')).toBe(false);
    expect(isAttachmentPreviewable('text/plain')).toBe(true);
  });
});
