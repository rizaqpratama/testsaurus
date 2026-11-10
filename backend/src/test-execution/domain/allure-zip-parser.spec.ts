import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { normalizeAllureOutcome, parseAllureZip } from './allure-zip-parser';
import { computeLatestAttempts } from './scenario-matcher';

async function zipBuffer(files: Record<string, string | Buffer>): Promise<Buffer> {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content);
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('allure-zip-parser', () => {
  it('maps Allure outcomes onto Results statuses', () => {
    expect(normalizeAllureOutcome('passed')).toBe('passed');
    expect(normalizeAllureOutcome('failed')).toBe('failed');
    expect(normalizeAllureOutcome('broken')).toBe('failed');
    expect(normalizeAllureOutcome('skipped')).toBe('skipped');
    expect(normalizeAllureOutcome('unknown')).toBe('error');
    expect(normalizeAllureOutcome(undefined)).toBe('error');
  });

  it('omits hidden parameters and keeps masked names only', async () => {
    const buffer = await zipBuffer({
      'abc-result.json': JSON.stringify({
        uuid: 'u1',
        historyId: 'h1',
        name: 'Demo',
        status: 'passed',
        parameters: [
          { name: 'tcRefId', value: '@X' },
          { name: 'secret', value: 'hidden-value', mode: 'hidden' },
          { name: 'token', mode: 'masked' },
          { name: 'user', value: 'alice' },
        ],
        labels: [],
        steps: [
          {
            name: 'Given a session',
            status: 'passed',
            parameters: [
              { name: 'nv_context', value: 'NvContext(page=...)' },
              { name: 'tcRefId', value: '@X' },
            ],
          },
        ],
      }),
    });
    const parsed = await parseAllureZip(buffer);
    expect(parsed.scenarios[0].parameters.map((p) => p.name)).toEqual(['token', 'user']);
    expect(parsed.scenarios[0].steps[0]?.parameters.map((p) => p.name)).toEqual(['nv_context']);
    expect(parsed.scenarios[0].parameters.find((p) => p.name === 'token')?.value).toBeUndefined();
  });

  it('resolves attachment paths by full zip path when basenames collide', async () => {
    const buffer = await zipBuffer({
      'a/shot.png': 'aaa',
      'b/shot.png': 'bbb',
      'c-result.json': JSON.stringify({
        uuid: 'u2',
        name: 'Shot',
        status: 'passed',
        attachments: [{ name: 'b-shot', source: 'b/shot.png', type: 'image/png' }],
        labels: [],
        steps: [],
      }),
    });
    const parsed = await parseAllureZip(buffer);
    expect(parsed.zipEntries.has('b/shot.png')).toBe(true);
    expect(parsed.scenarios[0].attachments[0].source).toBe('b/shot.png');
  });

  it('groups latest attempts by historyId', () => {
    const latest = computeLatestAttempts([
      { historyId: 'h', uuid: 'old', start: 1 },
      { historyId: 'h', uuid: 'new', start: 5 },
      { historyId: null, uuid: 'solo', start: 2 },
    ]);
    expect(latest.has('new')).toBe(true);
    expect(latest.has('old')).toBe(false);
    expect(latest.has('solo')).toBe(true);
  });
});
