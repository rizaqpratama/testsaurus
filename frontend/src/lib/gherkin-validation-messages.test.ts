import { describe, expect, it } from 'vitest';
import {
  humanizeGherkinValidationMessage,
  findMisplacedTagAfterExamplesLine,
  formatMisplacedTagAfterExamplesMessage,
  stripTrailingDanglingTagLines,
} from '@testsaurus/shared';

describe('stripTrailingDanglingTagLines', () => {
  it('removes several trailing tag lines and the blanks between them', () => {
    const input = [
      'Given a step',
      '',
      '  @P0 @TC-1578',
      '',
      '  @delivered,-left-at-doorstep',
    ].join('\n');
    expect(stripTrailingDanglingTagLines(input)).toBe('Given a step');
    expect(input).toContain('@P0 @TC-1578');
  });

  it('keeps a tag line that is followed by a step', () => {
    const input = ['Given a step', '@HighPriority', 'When the user continues'].join('\n');
    expect(stripTrailingDanglingTagLines(input)).toBe(input);
  });

  it('keeps a step that mentions an email', () => {
    const input = 'And CS - Operator sees contact email "test@example.com"';
    expect(stripTrailingDanglingTagLines(input)).toBe(input);
  });
});

describe('findMisplacedTagAfterExamplesLine', () => {
  it('detects a tag line after the Examples table', () => {
    const content = [
      'Scenario Outline: Webhook',
      '  Given x',
      '  Examples:',
      '    | event |',
      '    | delivered |',
      '',
      '  @HighPriority',
    ].join('\n');
    expect(findMisplacedTagAfterExamplesLine(content)).toBe(7);
    expect(formatMisplacedTagAfterExamplesMessage(content, 7)).toContain('@HighPriority');
    expect(formatMisplacedTagAfterExamplesMessage(content, 7)).toContain('after the Examples table');
  });
});

describe('humanizeGherkinValidationMessage', () => {
  it('translates parser EOF errors with a content line number', () => {
    const raw =
      'Invalid Gherkin: Parser errors: (113:0): unexpected end of file, expected: #TagLine, #RuleLine, #Comment, #Empty';
    const friendly = humanizeGherkinValidationMessage(raw);
    expect(friendly).toContain('Line 112:');
    expect(friendly).toContain('unfinished');
    expect(friendly).not.toContain('#TagLine');
  });

  it('prefers tag-after-Examples guidance when content matches', () => {
    const content = [
      'Scenario Outline: row',
      '  Given x',
      '  Examples:',
      '    | a |',
      '    | 1 |',
      '@HighPriority',
    ].join('\n');
    const raw = 'Invalid Gherkin: Parser errors: (8:0): unexpected end of file, expected: #TagLine';
    const friendly = humanizeGherkinValidationMessage(raw, content);
    expect(friendly).toContain('@HighPriority');
    expect(friendly).toContain('after the Examples table');
  });

  it('preserves the location and detail of multiline parser errors', () => {
    const raw = 'Invalid Gherkin: Parser errors: (5:2): expected: #Other, got something\nmore detail';
    expect(humanizeGherkinValidationMessage(raw)).toBe(
      'Line 4: Gherkin syntax is invalid—expected Other, but found something\nmore detail',
    );
  });

  it('leaves actionable outline messages unchanged', () => {
    const msg = 'Cannot save: placeholder <countryId> requires a matching Examples column and at least one Examples row.';
    expect(humanizeGherkinValidationMessage(msg)).toBe(msg);
  });

  it('describes a non-tag token instead of calling it a tag', () => {
    const raw = "Invalid Gherkin: Parser errors: (10:1): expected: #EOF, #TableRow, #DocStringSeparator, #StepLine, #TagLine, #ExamplesLine, #ScenarioLine, #RuleLine, #Comment, #Empty, got 'BLABLABLA'";
    const friendly = humanizeGherkinValidationMessage(raw);
    expect(friendly).toContain('Line 9:');
    expect(friendly).toContain('"BLABLABLA"');
    expect(friendly).toContain('not a Gherkin line');
    expect(friendly).not.toContain('tag line');
  });

  it('describes a rejected doc-string marker instead of calling it a tag', () => {
    const raw = "Invalid Gherkin: Parser errors: (11:7): expected: #EOF, #TableRow, #StepLine, #TagLine, #ExamplesLine, #ScenarioLine, #RuleLine, #Comment, #Empty, got '\"\"\"'";
    const friendly = humanizeGherkinValidationMessage(raw);
    expect(friendly).toContain('Line 10:');
    expect(friendly).toContain('Doc String is not allowed');
    expect(friendly).not.toContain('tag line');
  });

  it('keeps the tag sentence when the parser found a tag', () => {
    const raw = "Invalid Gherkin: Parser errors: (6:1): expected: #EOF, #StepLine, #TagLine, got '@HighPriority'";
    const friendly = humanizeGherkinValidationMessage(raw);
    expect(friendly).toContain('tag line');
    expect(friendly).toContain('@');
  });

  it('labels the first error when a later error mentions a tag', () => {
    const raw = [
      'Invalid Gherkin: Parser errors: (117:7): inconsistent cell count within the table',
      "(12:1): expected: #TagLine, got '@nope'",
    ].join('\n');
    const friendly = humanizeGherkinValidationMessage(raw);
    expect(friendly).toContain('Line 116:');
    expect(friendly).toContain('different number of cells');
    expect(friendly).not.toContain('tag line');
  });
});
