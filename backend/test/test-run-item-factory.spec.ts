import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { TestCase } from '../src/test-management/domain/test-case.entity';
import { buildTestRunItemBlueprint } from '../src/test-execution/domain/test-run-item.factory';
import type { TestRunSnapshot } from '../src/test-execution/domain/test-run-snapshot.entity';

function build(content: string, embedded: Array<{ title: string; content: string }> = []) {
  const testCase = { id: 7, title: 'Source', content } as TestCase;
  const snapshot = {
    id: 11,
    snapshotTitle: 'Source',
    snapshotRefId: 'POC-7',
    snapshotSteps: { rawContent: content },
    snapshotTags: [{ id: 1, name: 'smoke' }],
    snapshotFolderId: 3,
  } as TestRunSnapshot;
  return buildTestRunItemBlueprint(2, 5, testCase, snapshot, embedded);
}

describe('buildTestRunItemBlueprint', () => {
  it('builds one normal item for a regular Scenario', () => {
    const blueprint = build('Scenario: regular\n  Given a step');
    expect(blueprint.children).toEqual([]);
    expect(blueprint.parent.snapshotTitle).toBe('Source');
    expect(blueprint.parent.parentOutlineId).toBeNull();
    expect(blueprint.parent.tcRefId).toBe('POC-7');
  });

  it('builds one source parent and one resolved child per row', () => {
    const blueprint = build([
      'Scenario Outline: user <name>',
      '  Given user <name>',
      '  Examples:',
      '    | name |',
      '    | Ada  |',
      '    | Lin  |',
      '    | Jo   |',
    ].join('\n'));

    expect(blueprint.children).toHaveLength(3);
    expect(blueprint.children.map((child) => child.outlineIdx)).toEqual([0, 1, 2]);
    expect(blueprint.parent.tcRefId).toBeNull();
    expect(blueprint.children.map((child) => child.tcRefId)).toEqual(['POC-7#0', 'POC-7#1', 'POC-7#2']);
    expect(blueprint.children[0].snapshotTitle).toBe('user Ada');
    expect((blueprint.children[0].snapshotSteps as any).rawContent).not.toContain('Examples:');
    expect(blueprint.children[0].testRunSnapshotId).toBe(11);
    expect(blueprint.children[0].snapshotTags).toEqual(blueprint.parent.snapshotTags);
  });

  it('freezes nested reusable calls, tables and outline substitutions in execution order', () => {
    const definitions = [
      { title: 'Sign in', content: 'Scenario: Sign in\n Given call("Account")\n And signed in' },
      { title: 'Account', content: 'Scenario: Account\n Given original account\n | key | value |' },
    ];
    const blueprint = build('Scenario Outline: payment <method>\n Given call("Sign in")\n When pay <method>\n Examples:\n | method |\n | wallet |', definitions);
    definitions[1].content = 'Scenario: Account\n Given changed account';
    expect(blueprint.children[0].snapshotStepsList).toEqual([
      expect.objectContaining({ index: 0, text: 'Given original account', table: [['key', 'value']] }),
      expect.objectContaining({ index: 1, text: 'And signed in' }),
      expect.objectContaining({ index: 2, text: 'When pay wallet' }),
    ]);
  });

  it('retains unresolved and recursive calls without looping', () => {
    const blueprint = build('Scenario: calls\n Given call("Missing")\n When call("Loop")', [{ title: 'Loop', content: 'Scenario: Loop\n When call("Loop")' }]);
    expect(blueprint.parent.snapshotStepsList).toEqual([
      expect.objectContaining({ text: 'Given call("Missing")' }),
      expect.objectContaining({ text: 'When call("Loop")' }),
    ]);
  });

  it('turns expansion validation failures into request errors', () => {
    expect(() => build([
      'Scenario Outline: user <name>',
      '  Given user <name>',
      '  Examples:',
      '    | name | _idx |',
      '    | Ada  | 0 |',
      '    | Lin  | 0 |',
    ].join('\n'))).toThrow(BadRequestException);
  });
});
