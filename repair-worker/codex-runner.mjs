import { createCodexEventCollector } from './codex-usage.mjs';
import { join } from 'node:path';
import { lstat, readFile } from 'node:fs/promises';

export function codexReportPath(cwd, triage = false) {
  return join(cwd, '.repair-output', triage ? 'triage.json' : 'repair.json');
}

/** Read-only triage and patch generation use distinct sandbox/report contracts. */
export async function executeCodex({ run, runnerArgs, cwd, prompt, reportPath, schemaPath, sandbox, timeoutMs, images = [], parseReport, onUsage, resolveSessionUsage }) {
  const args = ['--ask-for-approval', 'never', 'exec', '--json', '--model', 'gpt-6-luna', '-c', 'model_reasoning_effort="max"', '--sandbox', sandbox,
    '--skip-git-repo-check', '--output-schema', schemaPath, '--output-last-message', reportPath,
    ...images.flatMap((path) => ['--image', path]), '-'];
  const metrics = createCodexEventCollector();
  let streamed = false, result, usage = null;
  try {
    result = await run('gosu', [...runnerArgs, ...args], { cwd, timeoutMs, captureLimit: 500_000, input: prompt,
      onStdout: (chunk) => { streamed = true; metrics.push(chunk); },
    });
    if (!streamed) metrics.push(result.stdout);
  } finally {
    metrics.end();
    const session = await resolveSessionUsage?.(metrics.sessionId);
    usage = metrics.usage ? { ...metrics.usage, ...(session?.model ? { model: session.model } : {}), ...(session?.reasoningEffort ? { reasoningEffort: session.reasoningEffort } : {}), ...(session?.usage?.maxContextTokens !== undefined ? { maxContextTokens: session.usage.maxContextTokens } : {}) } : session?.usage ?? null;
    onUsage?.(usage);
  }
  let report = '';
  try {
    const file = await lstat(reportPath);
    if (!file.isFile() || file.size > 100_000) throw new Error('Codex report is not an ordinary file within the report size limit');
    report = await readFile(reportPath, 'utf8');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  let structured = null;
  let validationReason = '';
  try { structured = parseReport(JSON.parse(report)); } catch (error) {
    // Only expose our fixed validator messages, never model-controlled report content.
    if (error.message === 'Invalid case assessment: at most 10 expectation citations are allowed per case') validationReason = ` (${error.message})`;
  }
  if (result.exitCode === 0 && !structured) throw new Error(`Codex returned an invalid structured report${validationReason}; no code change was accepted`);
  return { ...result, report, structured, sessionId: metrics.sessionId, usage };
}
