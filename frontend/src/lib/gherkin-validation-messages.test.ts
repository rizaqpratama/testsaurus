import { describe, expect, it } from 'vitest';
import {
  humanizeGherkinValidationMessage,
  findMisplacedTagAfterExamplesLine,
  formatMisplacedTagAfterExamplesMessage,
} from '@testsaurus/shared';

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
});
