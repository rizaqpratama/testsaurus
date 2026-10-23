import JSZip = require('jszip');
import { parseAllureReportZip } from './allure-report-parser';

const PNG_A = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x41]);
const PNG_B = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x42]);

function resultZipEntry(zip: JSZip, directory: string, filename: string, value: unknown): void {
  zip.file(`${directory}/${filename}`, JSON.stringify(value));
}

function addManifest(zip: JSZip, bundles: Array<{ id: string; resultsDir: string }>): void {
  zip.file('nv_reports/testsaurus/manifest.json', JSON.stringify({ version: 1, bundles }));
}

function replaceAllBytes(buffer: Buffer, from: string, to: string): Buffer {
  const source = Buffer.from(from);
  const target = Buffer.from(to);
  if (source.length !== target.length) throw new Error('replacement strings must have equal length');
  const output = Buffer.from(buffer);
  let offset = 0;
  while ((offset = output.indexOf(source, offset)) >= 0) {
    target.copy(output, offset);
    offset += target.length;
  }
  return output;
}

describe('parseAllureReportZip', () => {
  it('uses source feature labels when pytest-bdd does not emit suite labels', async () => {
    const zip = new JSZip();
    resultZipEntry(zip, 'allure', 'feature-result.json', {
      uuid: 'feature-result', name: 'Case filter', status: 'passed', labels: [{ name: 'feature', value: 'Cases' }],
    });
    const parsed = await parseAllureReportZip(await zip.generateAsync({ type: 'nodebuffer' }), []);
    expect(parsed.scenarios[0].suite).toEqual(['Cases']);
  });
  it('prefers manifest bundles, preserves outcomes and nested evidence, and resolves attachments inside each bundle', async () => {
    const zip = new JSZip();
    const aDir = 'nv_reports/testsaurus/bundles/job-a/allure_results';
    const bDir = 'nv_reports/testsaurus/bundles/job-b/allure_results';
    addManifest(zip, [
      { id: 'job-a', resultsDir: aDir },
      { id: 'job-b', resultsDir: bDir },
    ]);
    zip.file('nv_reports/testsaurus-import.json', JSON.stringify({
      kind: 'generated-allure-report', version: 1, diagnostics: ['DO_NOT_EXPOSE_THIS_METADATA'],
    }));

    resultZipEntry(zip, aDir, 'passed-result.json', {
      uuid: 'passed-uuid', historyId: 'history-passed', name: 'Pass with evidence', fullName: 'suite.Pass with evidence',
      status: 'passed', start: 100, stop: 160, descriptionHtml: '<p>Safe <strong>description</strong></p><script>private()</script>',
      labels: [
        { name: 'testsaurus.ref', value: 'CASE-1#0' }, { name: 'parentSuite', value: 'Regression' },
        { name: 'suite', value: 'Login' }, { name: 'tag', value: 'smoke' },
      ],
      links: [{ name: 'Issue', url: 'https://issues.example/1', type: 'issue' }, { name: 'unsafe', url: 'javascript:alert(1)' }],
      steps: [{
        name: 'Authenticate', status: 'passed', start: 110, stop: 130,
        steps: [{ name: 'Submit credentials', status: 'passed', attachments: [{ name: 'Screenshot', source: 'shot.png', type: 'image/png' }] }],
      }],
      attachments: [{ name: 'Missing nested image', source: 'nested/missing.png', type: 'image/png' }],
    });
    resultZipEntry(zip, aDir, 'failed-result.json', {
      uuid: 'failed-uuid', name: 'A failure', status: 'failed', start: 200, stop: 230,
      labels: [{ name: 'tag', value: 'CASE-2' }], statusDetails: { message: 'expected error', trace: 'failure trace' },
    });
    resultZipEntry(zip, aDir, 'broken-result.json', { uuid: 'broken-uuid', name: 'A broken test', status: 'broken' });
    resultZipEntry(zip, aDir, 'skipped-result.json', { uuid: 'skipped-uuid', name: 'A skipped test', status: 'skipped' });
    resultZipEntry(zip, bDir, 'unknown-result.json', {
      uuid: 'unknown-uuid', name: 'Unknown status', status: 'pending',
      steps: [], attachments: [{ name: 'Other bundle image', source: 'shot.png', type: 'image/png' }],
    });

    zip.file(`${aDir}/shot.png`, PNG_A);
    zip.file(`${bDir}/shot.png`, PNG_B);
    zip.file(`${aDir}/elsewhere/missing.png`, Buffer.from('same basename, wrong path'));
    zip.file(`${aDir}/fixture-note.txt`, 'fixture output');
    zip.file(`${aDir}/setup-container.json`, JSON.stringify({
      uuid: 'container-uuid', children: ['passed-uuid'],
      befores: [{
        name: 'database fixture', status: 'passed', parameters: [{ name: 'region', value: 'test' }],
        attachments: [{ name: 'Setup log', source: 'fixture-note.txt', type: 'text/plain' }],
        steps: [{ name: 'Start database', status: 'passed' }],
      }],
      afters: [{ name: 'database fixture', status: 'passed', steps: [{ name: 'Stop database', status: 'passed' }] }],
    }));

    // The flat generated copy must not be counted when the manifest names canonical job inputs.
    resultZipEntry(zip, 'legacy/allure-results', 'passed-result.json', {
      uuid: 'legacy-copy', name: 'Legacy duplicate copy', status: 'failed',
    });
    zip.file('legacy/allure-results/missing.png', Buffer.from('unrelated legacy basename'));

    const archive = await zip.generateAsync({ type: 'nodebuffer' });
    const mappings = [
      { id: 1, testCaseId: 10, tcRefId: 'CASE-1', title: 'Outline parent' },
      { id: 2, testCaseId: 10, tcRefId: 'CASE-1#0', title: 'Outline row zero' },
      { id: 3, testCaseId: 10, tcRefId: 'CASE-1#1', title: 'Outline row one' },
      { id: 4, testCaseId: 20, tcRefId: 'CASE-2', title: 'Failure case' },
    ];
    const parsed = await parseAllureReportZip(archive, mappings);

    expect(parsed.hasAllure).toBe(true);
    expect(parsed.scenarios).toHaveLength(5);
    expect(parsed.scenarios.map((item) => item.status).sort()).toEqual(['broken', 'failed', 'passed', 'skipped', 'unknown']);
    expect(parsed.scenarios.some((item) => item.name === 'Legacy duplicate copy')).toBe(false);

    const passed = parsed.scenarios.find((item) => item.uuid === 'passed-uuid')!;
    expect(passed.historyId).toBe('history-passed');
    expect(passed.mapping).toBe('matched');
    expect(passed.testCaseId).toBe(10);
    expect(passed.tcRefId).toBe('CASE-1#0');
    expect(passed.suite).toEqual(['Regression', 'Login']);
    expect(passed.description).toMatch(/Safe\s+description/u);
    expect(passed.description).not.toContain('private()');
    expect(passed.links).toEqual([{ name: 'Issue', url: 'https://issues.example/1', type: 'issue' }]);
    expect(passed.steps[0].steps[0].name).toBe('Submit credentials');
    expect(passed.steps[0].steps[0].attachments[0]).toMatchObject({ available: true, mimeType: 'image/png' });
    expect(passed.fixtures).toHaveLength(1);
    expect(passed.fixtures[0]).toMatchObject({ name: 'database fixture' });
    expect(passed.fixtures[0].before[0].steps[0].name).toBe('Start database');
    expect(passed.fixtures[0].after[0].steps[0].name).toBe('Stop database');
    expect(passed.fixtures[0].before[0].attachments[0]).toMatchObject({ available: true, mimeType: 'text/plain' });

    const missing = passed.attachments[0];
    expect(missing).toMatchObject({ available: false, size: null });
    expect(parsed.diagnostics.some((item) => item.includes('nested/missing.png'))).toBe(true);
    expect(parsed.diagnostics.some((item) => item.includes('Legacy duplicate copy'))).toBe(false);
    expect(parsed.diagnostics).toContain('Imported generated Allure report: original result UUIDs, parameter display modes and fixture relationships may be unavailable.');
    expect(parsed.diagnostics.join('\n')).not.toContain('DO_NOT_EXPOSE_THIS_METADATA');

    const bundleImages = parsed.assets.filter((asset) => asset.sourcePath.endsWith('/shot.png')).sort((a, b) => a.sourcePath.localeCompare(b.sourcePath));
    expect(bundleImages).toHaveLength(2);
    expect(bundleImages[0].buffer).toEqual(PNG_A);
    expect(bundleImages[1].buffer).toEqual(PNG_B);
    expect(bundleImages[0].id).not.toBe(bundleImages[1].id);
    expect(parsed.scenarios.find((item) => item.uuid === 'failed-uuid')?.mapping).toBe('matched');

    const parsedAgain = await parseAllureReportZip(archive, mappings);
    expect(parsedAgain.scenarios.map((item) => item.id)).toEqual(parsed.scenarios.map((item) => item.id));
  });

  it('redacts protected parameters recursively and groups only compatible history retries', async () => {
    const zip = new JSZip();
    const resultsDir = 'nv_reports/testsaurus/bundles/retry-job/allure_results';
    addManifest(zip, [{ id: 'retry-job', resultsDir }]);
    const sharedParameters = [
      { name: 'public', value: 'visible' },
      { name: 'credential', value: 'SCENARIO_MASKED_CANARY', mode: 'masked' },
      { name: 'legacy-redacted', value: 'SCENARIO_REDACTED_CANARY', redacted: true },
      { name: 'private', value: 'SCENARIO_HIDDEN_CANARY', mode: 'hidden' },
      { name: 'legacy-hidden', value: 'SCENARIO_HIDDEN_FLAG_CANARY', hidden: true },
    ];
    resultZipEntry(zip, resultsDir, 'attempt-a-result.json', {
      uuid: 'attempt-a', historyId: 'same-history', name: 'Retry scenario', status: 'failed', start: 100, stop: 200,
      labels: [{ name: 'testsaurus.ref', value: 'CASE-9' }], statusDetails: { muted: true, known: true },
      parameters: [...sharedParameters, { name: 'row', value: 'row-a', excluded: true }],
      steps: [{
        name: 'Nested action', status: 'failed',
        parameters: [
          { name: 'step-secret', value: 'STEP_MASKED_CANARY', mode: 'masked' },
          { name: 'step-private', value: 'STEP_HIDDEN_CANARY', mode: 'hidden' },
        ],
        steps: [{ name: 'Inner action', status: 'failed', parameters: [{ name: 'inner-private', value: 'INNER_HIDDEN_CANARY', mode: 'hidden' }] }],
      }],
    });
    resultZipEntry(zip, resultsDir, 'attempt-b-result.json', {
      uuid: 'attempt-b', historyId: 'same-history', name: 'Retry scenario', status: 'passed', start: 300, stop: 450,
      labels: [{ name: 'testsaurus.ref', value: 'CASE-9' }], statusDetails: { muted: false, known: false },
      parameters: [...sharedParameters, { name: 'row', value: 'row-b', excluded: true }],
      steps: [{ name: 'Nested action', status: 'passed' }],
    });
    zip.file(`${resultsDir}/fixture.txt`, 'not sensitive');
    zip.file(`${resultsDir}/fixture-container.json`, JSON.stringify({
      uuid: 'fixture-container', children: ['attempt-a', 'attempt-b'],
      befores: [{
        name: 'secret fixture', status: 'passed',
        parameters: [
          { name: 'fixture-secret', value: 'FIXTURE_MASKED_CANARY', mode: 'masked' },
          { name: 'fixture-private', value: 'FIXTURE_HIDDEN_CANARY', mode: 'hidden' },
        ],
        steps: [{ name: 'Initialize', status: 'passed', parameters: [{ name: 'nested-fixture-private', value: 'FIXTURE_NESTED_HIDDEN_CANARY', mode: 'hidden' }] }],
      }],
      afters: [],
    }));

    const parsed = await parseAllureReportZip(await zip.generateAsync({ type: 'nodebuffer' }), [
      { id: 9, testCaseId: 90, tcRefId: 'CASE-9', title: 'Retry scenario' },
    ]);

    expect(parsed.scenarios).toHaveLength(1);
    const scenario = parsed.scenarios[0];
    expect(scenario).toMatchObject({ status: 'passed', attemptCount: 2, flaky: true, muted: true });
    expect(scenario.labels).toContainEqual({ name: 'known', value: 'true' });
    expect(scenario.attempts.map((attempt) => attempt.status)).toEqual(['failed', 'passed']);
    expect(scenario.attempts.map((attempt) => attempt.uuid)).toEqual(['attempt-a', 'attempt-b']);
    expect(scenario.parameters).toEqual([
      { name: 'public', value: 'visible', mode: 'default' },
      { name: 'credential', value: '[REDACTED]', mode: 'masked' },
      { name: 'legacy-redacted', value: '[REDACTED]', mode: 'masked' },
      { name: 'row', value: 'row-b', mode: 'default', excluded: true },
    ]);
    expect(scenario.fixtures[0].before[0].parameters).toEqual([
      { name: 'fixture-secret', value: '[REDACTED]', mode: 'masked' },
    ]);
    const serialized = JSON.stringify(parsed.scenarios);
    for (const protectedValue of [
      'SCENARIO_MASKED_CANARY', 'SCENARIO_HIDDEN_CANARY', 'STEP_MASKED_CANARY', 'STEP_HIDDEN_CANARY',
      'SCENARIO_REDACTED_CANARY', 'SCENARIO_HIDDEN_FLAG_CANARY', 'INNER_HIDDEN_CANARY', 'FIXTURE_MASKED_CANARY',
      'FIXTURE_HIDDEN_CANARY', 'FIXTURE_NESTED_HIDDEN_CANARY',
    ]) {
      expect(serialized).not.toContain(protectedValue);
    }
    expect(serialized).toContain('known');
  });

  it('discovers legacy result directories and preserves the generated-report import warning without inventing UUIDs', async () => {
    const zip = new JSZip();
    zip.file('nv_reports/allure_results/imported-result.json', JSON.stringify({
      name: 'Imported scenario', status: 'passed', historyId: 'history-from-html',
      labels: [{ name: 'tag', value: 'CASE-31' }], attachments: [],
    }));
    zip.file('nv_reports/testsaurus-import.json', JSON.stringify({
      kind: 'generated-allure-report', version: 1,
      diagnostics: ['Untrusted detailed note must not be returned.'],
    }));

    const parsed = await parseAllureReportZip(await zip.generateAsync({ type: 'nodebuffer' }), [
      { id: 31, testCaseId: 31, tcRefId: 'CASE-31', title: 'Imported scenario' },
    ]);

    expect(parsed.hasAllure).toBe(true);
    expect(parsed.scenarios).toHaveLength(1);
    expect(parsed.scenarios[0]).toMatchObject({
      uuid: null,
      historyId: 'history-from-html',
      mapping: 'matched',
      tcRefId: 'CASE-31',
      bundle: 'legacy:nv_reports/allure_results',
    });
    expect(parsed.diagnostics).toContain('Imported generated Allure report: original result UUIDs, parameter display modes and fixture relationships may be unavailable.');
    expect(parsed.diagnostics.join('\n')).not.toContain('Untrusted detailed note');
  });

  it('keeps conflicting duplicate UUID content as separate scenarios and does not guess fixture links', async () => {
    const zip = new JSZip();
    const resultsDir = 'nv_reports/testsaurus/bundles/conflict-job/allure_results';
    addManifest(zip, [{ id: 'conflict-job', resultsDir }]);
    const first = {
      uuid: 'reused-uuid', historyId: 'same-history', name: 'First conflicting result', status: 'failed', start: 10,
      steps: [],
    };
    resultZipEntry(zip, resultsDir, 'a-result.json', first);
    resultZipEntry(zip, resultsDir, 'a-copy-result.json', first);
    resultZipEntry(zip, resultsDir, 'b-result.json', {
      ...first, name: 'Second conflicting result', status: 'passed', start: 20,
    });
    zip.file(`${resultsDir}/fixture-container.json`, JSON.stringify({
      uuid: 'container', children: ['reused-uuid'], befores: [{ name: 'must not guess', status: 'passed' }], afters: [],
    }));

    const parsed = await parseAllureReportZip(await zip.generateAsync({ type: 'nodebuffer' }), []);
    expect(parsed.scenarios.map((item) => ({ uuid: item.uuid, name: item.name, status: item.status, attemptCount: item.attemptCount })))
      .toEqual(expect.arrayContaining([
        { uuid: 'reused-uuid', name: 'First conflicting result', status: 'failed', attemptCount: 1 },
        { uuid: 'reused-uuid', name: 'Second conflicting result', status: 'passed', attemptCount: 1 },
      ]));
    expect(parsed.scenarios).toHaveLength(2);
    expect(parsed.scenarios.every((item) => item.attemptCount === 1)).toBe(true);
    expect(parsed.scenarios.every((item) => item.fixtures.length === 0)).toBe(true);
    expect(parsed.diagnostics.some((item) => item.includes('duplicate source entries were deduplicated'))).toBe(true);
    expect(parsed.diagnostics.some((item) => item.includes('Conflicting Allure result content shares UUID'))).toBe(true);
  });

  it('rejects traversal, duplicate sanitized paths, and oversized entries before extraction', async () => {
    const traversalZip = new JSZip();
    traversalZip.file('allure/xx/escape-result.json', '{"uuid":"unsafe"}', { createFolders: false });
    const traversalBytes = await traversalZip.generateAsync({ type: 'nodebuffer' });
    const traversalArchive = replaceAllBytes(traversalBytes, 'allure/xx/escape-result.json', 'allure/../escape-result.json');
    await expect(parseAllureReportZip(traversalArchive, [])).rejects.toThrow(/unsafe entry path/i);

    const duplicateZip = new JSZip();
    duplicateZip.file('allure/ab/same-result.json', '{"uuid":"one"}', { createFolders: false });
    duplicateZip.file('allure/cd/same-result.json', '{"uuid":"two"}', { createFolders: false });
    const duplicateBytes = await duplicateZip.generateAsync({ type: 'nodebuffer' });
    const duplicateArchive = replaceAllBytes(duplicateBytes, 'allure/cd/same-result.json', 'allure/ab/same-result.json');
    await expect(parseAllureReportZip(duplicateArchive, [])).rejects.toThrow(/duplicate sanitized entry paths/i);

    const oversizedZip = new JSZip();
    oversizedZip.file('allure/large-result.json', Buffer.alloc(32 * 1024 * 1024 + 1, 0x61));
    const oversizedArchive = await oversizedZip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
    await expect(parseAllureReportZip(oversizedArchive, [])).rejects.toThrow(/per-entry size limit/i);
  });
});
