import { describe, expect, it } from 'vitest';

/**
 * Optional parity check against a large local zip (REPORT_PARITY_ZIP).
 * Release criteria use allure-zip-parser.spec.ts; this file is for manual parity only.
 */
describe('report parity fixture (optional)', () => {
  it.skipIf(!process.env.REPORT_PARITY_ZIP)('parses canonical zip totals when REPORT_PARITY_ZIP is set', async () => {
    const { readFile } = await import('fs/promises');
    const { parseAllureZip } = await import('./allure-zip-parser');
    const buffer = await readFile(process.env.REPORT_PARITY_ZIP!);
    const parsed = await parseAllureZip(buffer);
    expect(parsed.scenarios.length).toBeGreaterThan(0);
  });
});
