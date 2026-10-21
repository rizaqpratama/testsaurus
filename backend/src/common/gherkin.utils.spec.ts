import { describe, it, expect } from 'vitest';
import {
  parseExamplesTable,
  countExpandedScenarios,
  extractRawContent,
  expandScenarioOutline,
  ScenarioOutlineExpansionError,
} from './gherkin.utils';

describe('expandScenarioOutline', () => {
  it('expands every Examples block and resolves titles, tables, and docstrings', () => {
    const content = [
      '@outline',
      'Scenario Outline: submit <name>',
      '  Given this table:',
      '    | value | <name> |',
      '  When I send:',
      '    """json',
      '    {"name":"<name>"}',
      '    """',
      '  Then result is <result>',
      '',
      '  Examples: first',
      '    | name | result |',
      '    | Ada  | pass   |',
      '',
      '  Examples: second',
      '    | name | result |',
      '    | Lin  | fail   |',
    ].join('\n');

    const expanded = expandScenarioOutline(content);

    expect(expanded?.rows).toHaveLength(2);
    expect(expanded?.rows.map((row) => row.outlineIdx)).toEqual([0, 1]);
    expect(expanded?.rows[0].title).toBe('submit Ada');
    expect(expanded?.rows[0].rawContent).toContain('Scenario: submit Ada');
    expect(expanded?.rows[0].rawContent).toContain('| value | Ada |');
    expect(expanded?.rows[0].rawContent).toContain('{"name":"Ada"}');
    expect(expanded?.rows[0].rawContent).not.toContain('Examples:');
    expect(expanded?.rows[0].steps[0].table).toEqual([['value', 'Ada']]);
    expect(expanded?.rows[0].steps[1].docString?.content).toContain('{"name":"Ada"}');
  });

  it('uses valid explicit _idx values', () => {
    const expanded = expandScenarioOutline([
      'Scenario Outline: row <value>',
      '  Given <value>',
      '  Examples:',
      '    | value | _idx |',
      '    | one   | 1    |',
      '    | two   | 0    |',
    ].join('\n'));

    expect(expanded?.rows.map((row) => row.outlineIdx)).toEqual([1, 0]);
    expect(expanded?.rows.map((row) => row.sourcePosition)).toEqual([0, 1]);
    expect(expanded?.rows.map((row) => row.exampleValues)).toEqual([{ value: 'one' }, { value: 'two' }]);
  });

  it.each([
    ['negative', '-1', 'non-negative integer'],
    ['decimal', '1.5', 'non-negative integer'],
    ['outside range', '2', 'outside the snapshot range'],
  ])('rejects %s explicit indices', (_label, value, message) => {
    expect(() => expandScenarioOutline([
      'Scenario Outline: row <value>',
      '  Given <value>',
      '  Examples:',
      '    | value | _idx |',
      `    | one   | ${value} |`,
      '    | two   | 0 |',
    ].join('\n'))).toThrow(message);
  });

  it('rejects duplicate effective indices', () => {
    expect(() => expandScenarioOutline([
      'Scenario Outline: row <value>',
      '  Given <value>',
      '  Examples:',
      '    | value | _idx |',
      '    | one   | 0 |',
      '    | two   | 0 |',
    ].join('\n'))).toThrow('Duplicate effective Examples index 0');
  });

  it('rejects placeholders missing from an Examples block', () => {
    expect(() => expandScenarioOutline([
      'Scenario Outline: row <missing>',
      '  Given <value>',
      '  Examples:',
      '    | value |',
      '    | one   |',
    ].join('\n'))).toThrow(ScenarioOutlineExpansionError);
  });

  it('allows an empty outline parent and ignores dangling legacy tags', () => {
    const empty = expandScenarioOutline('Scenario Outline: future <row>\n  Given a pending step');
    expect(empty?.rows).toEqual([]);

    const legacy = expandScenarioOutline([
      'Scenario Outline: row <value>',
      '  Given <value>',
      '  Examples:',
      '    | value |',
      '    | one   |',
      '',
      '  @tag-for-next-scenario',
    ].join('\n'));
    expect(legacy?.rows).toHaveLength(1);
  });
});

describe('parseExamplesTable', () => {
  it('returns null for non-outline content', () => {
    expect(parseExamplesTable('Scenario: regular\nGiven a step')).toBeNull();
  });

  it('returns null for outline without Examples block', () => {
    const content = [
      'Scenario Outline: no examples',
      'Given a step',
    ].join('\n');
    expect(parseExamplesTable(content)).toBeNull();
  });

  it('returns null when Examples has only a header row', () => {
    const content = [
      'Scenario Outline: empty examples',
      'Given a step',
      'Examples:',
      '| a | b |',
    ].join('\n');
    expect(parseExamplesTable(content)).toBeNull();
  });

  it('parses headers and data rows of the first Examples block', () => {
    const content = [
      'Scenario Outline: feeding',
      'Given I feed <food>',
      'When I count <count>',
      'Examples:',
      '| food | count |',
      '| apple | 1 |',
      '| banana | 2 |',
      '| cherry | 3 |',
    ].join('\n');

    const table = parseExamplesTable(content);
    expect(table).toEqual({
      headers: ['food', 'count'],
      rows: [
        ['apple', '1'],
        ['banana', '2'],
        ['cherry', '3'],
      ],
    });
  });

  it('uses only the first Examples block when there are multiple', () => {
    const content = [
      'Scenario Outline: multi',
      'Given I feed <food>',
      'Examples:',
      '| food |',
      '| apple |',
      '| banana |',
      'Examples:',
      '| food |',
      '| cherry |',
    ].join('\n');

    const table = parseExamplesTable(content);
    expect(table?.rows).toEqual([['apple'], ['banana']]);
  });

  it('returns null for empty content', () => {
    expect(parseExamplesTable('')).toBeNull();
  });
});

describe('countExpandedScenarios', () => {
  it('returns 1 for a plain Scenario', () => {
    const content = ['Scenario: simple', 'Given x'].join('\n');
    expect(countExpandedScenarios(content)).toBe(1);
  });

  it('returns 1 for empty content', () => {
    expect(countExpandedScenarios('')).toBe(1);
  });

  it('returns N data rows for a Scenario Outline with N Examples', () => {
    const content = [
      'Scenario Outline: feeding',
      'Given I feed <food>',
      'Examples:',
      '| food |',
      '| apple |',
      '| banana |',
      '| cherry |',
    ].join('\n');
    expect(countExpandedScenarios(content)).toBe(3);
  });

  it('returns 1 when outline has no usable Examples', () => {
    const content = [
      'Scenario Outline: empty',
      'Given x',
      'Examples:',
      '| a |',
    ].join('\n');
    expect(countExpandedScenarios(content)).toBe(1);
  });
});

describe('extractRawContent', () => {
  it('returns empty string for null/undefined', () => {
    expect(extractRawContent(null)).toBe('');
    expect(extractRawContent(undefined)).toBe('');
  });

  it('returns raw string when given a string', () => {
    expect(extractRawContent('hello')).toBe('hello');
  });

  it('returns rawContent field when given a snapshot object', () => {
    expect(extractRawContent({ rawContent: 'hello' })).toBe('hello');
  });

  it('returns empty string when snapshot has no rawContent', () => {
    expect(extractRawContent({ foo: 'bar' })).toBe('');
  });
});
