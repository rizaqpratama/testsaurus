import JSZip = require('jszip');
import { describe, expect, it } from 'vitest';
import { importGeneratedAllure } from './import-generated-allure';

describe('historical generated Allure import', () => {
  it('reads embedded evidence without executing scripts or inventing original identity', async () => {
    const record = { name: 'Example', uid: 'transformed', historyId: 'history', status: 'broken',
      time: { start: 10, stop: 20 }, parameters: [{ name: 'token', value: 'secret' }],
      testStage: { steps: [], attachments: [{ source: 'file.txt', name: 'log', type: 'text/plain' }] } };
    const html = `<script>throw new Error('must never run');</script>
      d('data/test-cases/one.json','${Buffer.from(JSON.stringify(record)).toString('base64')}'),
      d('data/attachments/file.txt','${Buffer.from('evidence').toString('base64')}')`;
    const zip = await JSZip.loadAsync(await importGeneratedAllure(html));
    const path = Object.keys(zip.files).find((name) => name.endsWith('-result.json'))!;
    const result = JSON.parse(await zip.file(path)!.async('string'));
    expect(result.status).toBe('broken');
    expect(result.uuid).toBeUndefined();
    expect(result.parameters).toEqual([]);
    expect(await zip.file('nv_reports/allure_results/file.txt')!.async('string')).toBe('evidence');
    expect(await zip.file('nv_reports/testsaurus-import.json')!.async('string')).toContain('generated-allure-report');
  });
  it('rejects an empty or unrelated HTML file', async () => {
    await expect(importGeneratedAllure('<html>hello</html>')).rejects.toThrow('No embedded Allure scenarios');
  });
});
