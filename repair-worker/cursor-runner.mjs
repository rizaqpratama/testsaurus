import Ajv from 'ajv';
import { readFile } from 'node:fs/promises';
import { createCursorEventCollector } from './cursor-events.mjs';

export const DEFAULT_CURSOR_MODEL = 'composer-2.5';

/** The trusted wrapper validates final stdout; the agent never writes reports. */
export async function executeCursor({ run, runnerArgs, cwd, prompt, schemaPath, timeoutMs,
  model = DEFAULT_CURSOR_MODEL, env = {}, triage = false, images = [], parseReport, onUsage, onEvent, onModel, onInput }) {
  const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
  const validate = new Ajv({ strict: true, allErrors: false }).compile(schema);
  const input = `${prompt}\n\n${images.length ? `Read these evidence images with the image/file tool. If unreadable, say so in limitations:\n${images.join('\n')}\n\n` : ''}Return ONLY one JSON object matching this exact JSON Schema. No Markdown fences or commentary outside the object. Do not write a report file.\n${JSON.stringify(schema)}`;
  const args = ['--disable-auto-update', '--print', '--output-format', 'stream-json', '--model', model,
    '--sandbox', 'enabled', '--trust', ...(triage ? ['--mode', 'ask'] : ['--force'])];
  const metrics = createCursorEventCollector({ onEvent });
  let streamed = false, result, usage = null;
  try {
    try { await onInput?.(input); } catch { /* Optional diagnostics cannot fail a repair. */ }
    result = await run('/usr/sbin/gosu', [...runnerArgs, ...args], { cwd, env, timeoutMs, captureLimit: 500_000, input,
      onStdout: (chunk) => { streamed = true; metrics.push(chunk); },
    });
    if (!streamed && result.stdout) metrics.push(result.stdout);
  } finally {
    metrics.end();
    // The callback and the return value carry the identical measurement once.
    usage = metrics.usage;
    onUsage?.(usage);
    if (metrics.model) onModel?.(metrics.model);
  }
  if (result.exitCode !== 0) return { ...result, report: '', structured: null, sessionId: metrics.sessionId, usage };
  let structured;
  try {
    if (metrics.report === null || (env.CURSOR_API_KEY && metrics.report.includes(env.CURSOR_API_KEY))) throw new Error();
    const value = JSON.parse(metrics.report);
    if (!validate(value)) throw new Error();
    structured = parseReport(value);
  } catch { throw new Error('Cursor returned an invalid structured report; no code change was accepted'); }
  // Never write trusted output through an agent-controlled workspace path.
  return { ...result, report: metrics.report, structured, sessionId: metrics.sessionId, usage };
}
