import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseRepairReport, verifiedSourceReferences } from './repair-report.mjs';

test('accepts historical reports and bounded actual-change summaries', () => {
  const report = { classification: 'automation_defect', diagnosis: 'Selector mismatch', evidence: [], attemptedCommands: [], limitations: [] };
  assert.equal(parseRepairReport(report), report);
  assert.equal(parseRepairReport({ ...report, changeSummary: 'Reused the heading constant.' }).changeSummary, 'Reused the heading constant.');
  assert.throws(() => parseRepairReport({ ...report, changeSummary: 'x'.repeat(241) }));
});

test('source links point to real baseline lines, never traversal, symlinks, or invented citations', async () => {
  const root = await mkdtemp(join(tmpdir(), 'repair-source-'));
  try {
    await mkdir(join(root, 'src')); await writeFile(join(root, 'src/page.py'), 'line one\nline two');
    await symlink('/etc/passwd', join(root, 'src/link.py'));
    const refs = [{ path: 'src/page.py', line: 2 }, { path: 'src/page.py', line: 10 }, { path: '../etc/passwd', line: 1 }, { path: 'src/link.py', line: 1 }, { path: 'src/missing.py', line: 1 }];
    assert.deepEqual(await verifiedSourceReferences(root, refs), [{ path: 'src/page.py', line: 2 }]);
  } finally { await rm(root, { recursive: true, force: true }); }
});
