import { describe, expect, it } from 'vitest';
import { redactRepairText, validRepairRepository } from '@testsaurus/shared';

describe('shared repair policy', () => {
  it.each(['https://github.com/qa/tests', 'qa/tests.git', '../tests', 'qa/..', 'qa/tests?token=x', 'qa/tests/extra', ' qa/tests'])('rejects unsafe repository %s', (value) => {
    expect(validRepairRepository(value)).toBe(false);
  });
  it('accepts workflow owner/repository pairs', () => {
    expect(validRepairRepository('ninja-van/qa-cs---py')).toBe(true);
  });
  it('removes quoted assignments and known tokens before truncation', () => {
    expect(redactRepairText('password="two words" access_token=\'secret value\' authorization: bearer abc')).toBe('password=[REDACTED] access_token=[REDACTED] authorization: bearer [REDACTED]');
    expect(redactRepairText('{"password":"two words","Authorization":"Bearer session-token"}')).toBe('{"password":[REDACTED],"Authorization":[REDACTED]}');
    expect(redactRepairText('prefix ' + 'x'.repeat(100), 30, ['x'.repeat(100)])).toBe('prefix [REDACTED]');
  });
});
