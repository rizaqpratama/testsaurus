import { describe, it, expect } from 'vitest';
import { testCasesToCsv, testCasesToYaml } from './test-case-export';
import { extractExamplesTables } from './gherkin';
import type { TestCase } from '@/types';

const baseTc = (overrides: Partial<TestCase> = {}): TestCase =>
  ({
    id: 7,
    refId: 'POC-12',
    title: 'Login works',
    content: 'Feature: Auth\n\nScenario: Login works\n  Given a user',
    folderId: 1,
    projectId: 1,
    status: 'active',
    priority: 'high',
    automationTestCoverage: 'auto',
    isEmbedded: false,
    tags: [
      { id: 1, name: 'smoke', color: '#1f8a65', projectId: 1 },
      { id: 2, name: 'auth', color: '#6366f1', projectId: 1 },
    ],
    metadata: [
      { id: 1, key: 'env', value: 'prod' },
      { id: 2, key: 'team', value: 'core' },
    ],
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z',
    ...overrides,
  }) as TestCase;

const OUTLINE_CONTENT = [
  'Feature: Auth',
  '',
  'Scenario Outline: Login as <role>',
  '  Given a <role> user',
  '',
  '  Examples:',
  '    | role  | outcome |',
  '    | admin | ok      |',
  '    | guest | denied  |',
].join('\n');

describe('extractExamplesTables', () => {
  it('returns the pipe rows of a single Examples block', () => {
    expect(extractExamplesTables(OUTLINE_CONTENT)).toBe(
      '| role  | outcome |\n| admin | ok      |\n| guest | denied  |',
    );
  });

  it('joins multiple Examples blocks with a blank line', () => {
    const content = OUTLINE_CONTENT + '\n\n  Examples:\n    | role |\n    | qa   |';
    expect(extractExamplesTables(content)).toBe(
      '| role  | outcome |\n| admin | ok      |\n| guest | denied  |\n\n| role |\n| qa   |',
    );
  });

  it('returns empty for content without an outline', () => {
    expect(extractExamplesTables('Scenario: plain\n  Given a user')).toBe('');
  });
});

describe('testCasesToCsv', () => {
  it('emits the columns in the agreed order', () => {
    const csv = testCasesToCsv([baseTc()]);
    expect(csv.split('\n')[0]).toBe(
      'ID,Title,Description,Data Table,Priority,Coverage,Status,Metadata,Labels,Created At',
    );
    expect(csv.split('\n')[1]).toBe(
      'POC-12,Login works,,,high,auto,active,env=prod;team=core,smoke;auth,2024-01-15T10:00:00Z',
    );
  });

  it('quotes multi-line descriptions into one cell', () => {
    const csv = testCasesToCsv([baseTc({ description: 'line one\nline two' })]);
    expect(csv).toContain('"line one\nline two"');
  });

  it('quotes fields containing commas and doubles inner quotes', () => {
    const csv = testCasesToCsv([baseTc({ title: 'Login, with "quotes"' })]);
    expect(csv).toContain('"Login, with ""quotes"""');
  });

  it('holds the multi-line Examples table inside one quoted cell', () => {
    const csv = testCasesToCsv([baseTc({ content: OUTLINE_CONTENT })]);
    expect(csv).toContain('"| role  | outcome |\n| admin | ok      |\n| guest | denied  |"');
  });

  it('falls back to TC-<id> when refId is missing', () => {
    const csv = testCasesToCsv([baseTc({ refId: undefined })]);
    expect(csv.split('\n')[1].startsWith('TC-7,')).toBe(true);
  });
});

describe('testCasesToYaml', () => {
  it('emits metadata as a map and labels as a list', () => {
    const yaml = testCasesToYaml([baseTc()]);
    expect(yaml).toContain('- id: "POC-12"');
    expect(yaml).toContain('  metadata:\n    "env": "prod"\n    "team": "core"');
    expect(yaml).toContain('  labels:\n    - "smoke"\n    - "auth"');
  });

  it('uses empty flow collections when there is nothing to list', () => {
    const yaml = testCasesToYaml([baseTc({ tags: [], metadata: [] })]);
    expect(yaml).toContain('  metadata: {}');
    expect(yaml).toContain('  labels: []');
  });

  it('survives titles full of YAML-hostile characters via JSON-escaped scalars', () => {
    const yaml = testCasesToYaml([baseTc({ title: 'edge: #1 "quoted" \\ done' })]);
    expect(yaml).toContain(`  title: ${JSON.stringify('edge: #1 "quoted" \\ done')}`);
  });

  it('keeps the data table as one escaped scalar', () => {
    const yaml = testCasesToYaml([baseTc({ content: OUTLINE_CONTENT })]);
    expect(yaml).toContain('  dataTable: "| role  | outcome |\\n| admin | ok      |\\n| guest | denied  |"');
  });

  it('keeps a multi-line description as one escaped scalar', () => {
    const yaml = testCasesToYaml([baseTc({ description: 'line one\nline two' })]);
    expect(yaml).toContain('  description: "line one\\nline two"');
  });
});
