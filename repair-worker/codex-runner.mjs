import { join } from 'node:path';
import { lstat, readFile } from 'node:fs/promises';

export function codexReportPath(cwd, triage = false) {
  return join(cwd, '.repair-output', triage ? 'triage.json' : 'repair.json');
}

/** Read-only triage and patch generation use distinct sandbox/report contracts. */
export async function executeCodex({ run, runnerArgs, cwd, prompt, reportPath, schemaPath, sandbox, timeoutMs, images = [], parseReport }) {
  const args = ['--ask-for-approval', 'never', 'exec', '--json', '--sandbox', sandbox,
    '--skip-git-repo-check', '--output-schema', schemaPath, '--output-last-message', reportPath,
    ...images.flatMap((path) => ['--image', path]), '-'];
  const result = await run('gosu', [...runnerArgs, ...args], { cwd, timeoutMs, captureLimit: 500_000, input: prompt });
  let report = '';
  try {
    const file = await lstat(reportPath);
    if (!file.isFile() || file.size > 100_000) throw new Error('Codex report is not an ordinary file within the report size limit');
    report = await readFile(reportPath, 'utf8');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  let structured = null;
  try { structured = parseReport(JSON.parse(report)); } catch {}
  if (result.exitCode === 0 && !structured) throw new Error('Codex returned an invalid structured report; no code change was accepted');
  const sessionId = result.stdout.split('\n').flatMap((line) => {
    try { const event = JSON.parse(line); return event.type === 'thread.started' && typeof event.thread_id === 'string' ? [event.thread_id.slice(0, 200)] : []; } catch { return []; }
  })[0] ?? null;
  return { ...result, report, structured, sessionId };
}
