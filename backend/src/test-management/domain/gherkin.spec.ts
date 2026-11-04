import { describe, expect, it } from 'vitest';
import { ScenarioOutlineExpansionError } from '../public/gherkin.types';
import {
  countExpandedScenarios,
  expandScenarioOutline,
  extractRawContent,
  findUnclosedDocString,
  parseExamplesTable,
  validateTestCaseGherkinContent,
} from './gherkin';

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

  it.each(['0', '2', '-1', 'bad'])('rejects the retired _idx column with value %s', (value) => {
    expect(() => expandScenarioOutline([
      'Scenario Outline: row <field>',
      '  Given <field>',
      '  Examples:',
      '    | _idx | field |',
      '    | 0 | Case Number |',
      `    | ${value} | Tracking ID |`,
    ].join('\n'))).toThrow('_idx overrides are no longer supported');
  });

  it('rejects the retired _idx header even without data rows', () => {
    expect(() => expandScenarioOutline('Scenario Outline: row\n Given noop\n Examples:\n | _idx | field |'))
      .toThrow('Remove _idx and use positional rows');
  });

  it('keeps the full outline positional so rows 0 and 2 retain their identities', () => {
    const expanded = expandScenarioOutline([
      'Scenario Outline: Verify field types have correct operators',
      '  Given <field> is <type> with <operator_count> operators',
      '  Examples:',
      '    | field | type | operator_count |',
      '    | Case Number | numeric | 2 |',
      '    | Subject | text | 4 |',
      '    | Tracking ID | text | 4 |',
      '    | Status | select | 2 |',
      '    | Queue | select | 2 |',
    ].join('\n'));
    expect(expanded.rows.map((row) => row.outlineIdx)).toEqual([0, 1, 2, 3, 4]);
    expect(expanded.rows.filter((row) => [0, 2].includes(row.outlineIdx)).map((row) => row.exampleValues.field))
      .toEqual(['Case Number', 'Tracking ID']);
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

describe('validateTestCaseGherkinContent', () => {
  const issue194 = [
    'Scenario Outline: Verify a check',
    '  Given I verify <check>',
    '  Examples:',
    '    | other |',
    '    | yes   |',
  ].join('\n');

  const issue195 = [
    'Scenario Outline: Check <check>',
    '  Given a payload',
    '    """',
    '    payload <check>',
    '  Examples:',
    '    | check |',
    '    | yes   |',
  ].join('\n');

    it('rejects mismatched outline placeholders (issue #194)', () => {
      expect(() => validateTestCaseGherkinContent(issue194)).toThrow(
        /No Examples value was supplied for placeholder <check>/,
      );
    });

    it('humanizes parser errors for incomplete scenarios', () => {
      const truncated = ['Scenario: Webhook', '  Given a request', '  When I post', '    """', '  payload'].join('\n');
      expect(() => validateTestCaseGherkinContent(truncated)).toThrow(/Unclosed Doc String|looks unfinished/);
    });

    it('accepts a legacy tag suffix after the Examples table', () => {
      const content = [
        'Scenario Outline: Webhook',
        '  Given x',
        '  Examples:',
        '    | event |',
        '    | ok |',
        '@HighPriority',
      ].join('\n');
      expect(() => validateTestCaseGherkinContent(content)).not.toThrow();
    });

    it('accepts a plain scenario that ends with the next scenario tag lines', () => {
      const content = [
        'Scenario: View case',
        '  Given a step',
        '',
        '  @ArchiveRouteCommonV2',
        '  @P0 @TC-1578',
      ].join('\n');
      expect(() => validateTestCaseGherkinContent(content)).not.toThrow();
    });

    it('rejects a tag after Examples when more Gherkin follows it', () => {
      const content = [
        'Scenario Outline: Webhook',
        '  Given x',
        '  Examples:',
        '    | event |',
        '    | ok |',
        '  @HighPriority',
        '  And another step',
      ].join('\n');
      expect(() => validateTestCaseGherkinContent(content)).toThrow(/@HighPriority is placed after the Examples table/);
    });

  it('rejects unclosed Doc Strings before Examples (issue #195)', () => {
    expect(() => validateTestCaseGherkinContent(issue195)).toThrow(/Unclosed Doc String/);
  });

  it('accepts a closed Doc String outline', () => {
    const content = [
      'Scenario Outline: Check <check>',
      '  Given a payload',
      '    """',
      '    payload <check>',
      '    """',
      '  Examples:',
      '    | check |',
      '    | yes   |',
    ].join('\n');
    expect(() => validateTestCaseGherkinContent(content)).not.toThrow();
  });

  it('rejects outline placeholders without Examples data rows', () => {
    expect(() => validateTestCaseGherkinContent(
      'Scenario Outline: future <row>\n  Given a pending step',
    )).toThrow(/requires a matching Examples column/);
  });
});

describe('findUnclosedDocString', () => {
  it('returns null for closed triple-quote Doc Strings', () => {
    const content = 'Given x\n  """\n  body\n  """';
    expect(findUnclosedDocString(content)).toBeNull();
  });

  it('detects unclosed Doc Strings', () => {
    const content = 'Given x\n  """\n  body without close';
    expect(findUnclosedDocString(content)?.delimiter).toBe('"""');
  });
});

describe('parseExamplesTable doc string boundaries', () => {
  it('ignores Examples-like lines inside a Doc String', () => {
    const content = [
      'Scenario Outline: Check <check>',
      '  Given a payload',
      '    """',
      '    Examples:',
      '    | check |',
      '    | yes   |',
      '    """',
      '  Examples:',
      '    | check |',
      '    | no    |',
    ].join('\n');
    expect(parseExamplesTable(content)?.rows).toEqual([['no']]);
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
