import { createHash } from 'node:crypto';
import JSZip = require('jszip');

/**
 * Operator-only adapter for a historical Allure 2 single-file report. It reads
 * embedded base64 strings as data; no report script or markup is executed.
 * This is transformed evidence, explicitly marked as such in the output ZIP.
 */
export async function importGeneratedAllure(html: string): Promise<Buffer> {
  if (Buffer.byteLength(html) > 100 * 1024 * 1024) throw new Error('Generated report is too large');
  const entries = new Map<string, Buffer>();
  let totalBytes = 0;
  for (const match of html.matchAll(/\bd\('([^']+)','([A-Za-z0-9+/=]*)'\)/g)) {
    const path = match[1];
    if (!/^(data\/(test-cases|attachments)\/[^/]+|widgets\/summary\.json)$/.test(path)) continue;
    if (path.includes('..') || path.includes('\\') || entries.has(path)) throw new Error('Ambiguous report entry');
    const bytes = Buffer.from(match[2], 'base64');
    totalBytes += bytes.length;
    if (bytes.length > 25 * 1024 * 1024 || totalBytes > 250 * 1024 * 1024 || entries.size >= 50000) {
      throw new Error('Generated report exceeds import limits');
    }
    entries.set(path, bytes);
  }
  const zip = new JSZip();
  const asObject = (value: unknown): Record<string, any> =>
    value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
  const asArray = (value: unknown): any[] => Array.isArray(value) ? value : [];
  const attachments = (value: unknown) => asArray(value).map(asObject).flatMap((attachment) => {
    if (typeof attachment.source !== 'string' || !/^[A-Za-z0-9._-]+$/.test(attachment.source)) return [];
    const data = entries.get(`data/attachments/${attachment.source}`);
    if (data) zip.file(`nv_reports/allure_results/${attachment.source}`, data);
    return [{ name: attachment.name, type: attachment.type, source: attachment.source }];
  });
  let stepCount = 0;
  const stage = (value: unknown, depth = 0): Record<string, unknown> => {
    if (depth > 50 || ++stepCount > 100000) throw new Error('Generated report step tree exceeds import limits');
    const data = asObject(value);
    const time = asObject(data.time);
    return {
      name: data.name, status: data.status, start: time.start, stop: time.stop,
      statusDetails: { message: data.statusMessage, trace: data.statusTrace },
      // Generated JSON does not reliably preserve masked/hidden display modes.
      parameters: [], attachments: attachments(data.attachments),
      steps: asArray(data.steps).map((step) => stage(step, depth + 1)),
    };
  };
  let scenarios = 0;
  for (const [path, bytes] of entries) {
    if (!path.startsWith('data/test-cases/')) continue;
    const data = asObject(JSON.parse(bytes.toString('utf8')));
    if (typeof data.name !== 'string') throw new Error('Generated report contains an invalid scenario');
    const testStage = stage(data.testStage);
    const time = asObject(data.time);
    const id = createHash('sha256').update(path).digest('hex').slice(0, 24);
    // Allure's generated uid/source are transformed IDs, never original UUIDs.
    zip.file(`nv_reports/allure_results/imported-${id}-result.json`, JSON.stringify({
      name: data.name, fullName: data.fullName, historyId: data.historyId,
      status: data.status, start: time.start, stop: time.stop,
      labels: asArray(data.labels), links: asArray(data.links), parameters: [],
      statusDetails: { message: data.statusMessage, trace: data.statusTrace, flaky: data.flaky },
      steps: testStage.steps, attachments: testStage.attachments,
    }));
    const fixtures = [...asArray(data.beforeStages), ...asArray(data.afterStages)];
    // A generated report cannot recover original container/result relationships.
    // Store available stages as scenario-owned nested evidence with honest labels.
    if (fixtures.length) {
      const result = JSON.parse(await zip.file(`nv_reports/allure_results/imported-${id}-result.json`)!.async('string'));
      result.steps = [
        ...asArray(data.beforeStages).map((item) => ({ ...stage(item), name: 'Imported setup evidence' })),
        ...result.steps,
        ...asArray(data.afterStages).map((item) => ({ ...stage(item), name: 'Imported teardown evidence' })),
      ];
      zip.file(`nv_reports/allure_results/imported-${id}-result.json`, JSON.stringify(result));
    }
    scenarios++;
  }
  if (!scenarios) throw new Error('No embedded Allure scenarios found');
  zip.file('nv_reports/testsaurus-import.json', JSON.stringify({
    kind: 'generated-allure-report', version: 1, scenarios,
    diagnostics: ['Imported generated Allure report: original result UUIDs, parameter display modes and fixture relationships may be unavailable.'],
  }));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
