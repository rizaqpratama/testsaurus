import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TestRunItem } from '../../../test-runs/test-run-item.entity';
import { JiraCommentRenderer } from './jira-comment-renderer';

const content = [
  'Feature: Login',
  '  Scenario: Sign in',
  '    Given a registered user',
  '    When they submit these credentials',
  '      | user  | password |',
  '      | alice | secret   |',
  '    And the request body is',
  '      """json',
  '      {"ok": true}',
  '      """',
  '    Then the dashboard is shown',
].join('\n');

const item = (overrides: Record<string, unknown> = {}) => ({
  executionStatus: 'failed',
  stepStatuses: JSON.stringify([{ index: 0, status: 'passed' }, { index: 1, status: 'failed' }, { index: 2, status: 'skipped' }]),
  notes: 'Flaky on the second step',
  testCase: { refId: 'TC-7', title: 'Sign in', content },
  ...overrides,
}) as unknown as TestRunItem;

const attachments = [
  { id: '1', filename: 'step.png', url: 'https://jira/att/1', mimeType: 'image/png', stepIndex: 1, thumbnailUrl: 'https://jira/thumb/1' },
  { id: '2', filename: 'log.txt', url: 'https://jira/att/2', mimeType: 'text/plain', stepIndex: 0, thumbnailUrl: null },
  { id: '3', filename: 'run.mp4', url: 'https://jira/att/3', mimeType: 'video/mp4', stepIndex: null },
  { id: '4', filename: 'run.png', url: 'https://jira/att/4', mimeType: 'image/png', stepIndex: null },
];

describe('Jira comment rendering', () => {
  let renderer: JiraCommentRenderer;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-02T03:04:05.000Z'));
    renderer = new JiraCommentRenderer();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['a full item with step and run level attachments', item(), attachments],
    ['an item with no steps or attachments', item({ notes: null, testCase: { refId: 'TC-8', title: 'Empty', content: '' } }), []],
    ['an item without a loaded test case', item({ executionStatus: 'not_executed', stepStatuses: null, testCase: undefined }), []],
  ])('renders %s as wiki text', (_name, target, files) => {
    expect(renderer.buildTextComment(target, files)).toMatchSnapshot();
  });

  it.each([
    ['a full item with step and run level attachments', item(), attachments],
    ['an item with no steps or attachments', item({ notes: null, testCase: { refId: 'TC-8', title: 'Empty', content: '' } }), []],
    ['an item without a loaded test case', item({ executionStatus: 'not_executed', stepStatuses: null, testCase: undefined }), []],
  ])('renders %s as ADF', (_name, target, files) => {
    expect(renderer.buildAdfComment(target, files)).toMatchSnapshot();
  });

  it('returns the override verbatim in both formats', () => {
    expect(renderer.buildTextComment(item(), attachments, 'custom')).toBe('custom');
    expect(renderer.buildAdfComment(item(), attachments, 'custom')).toEqual({
      version: 1, type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'custom' }] }],
    });
  });
});
