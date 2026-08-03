/**
 * Isolated latency harness for the intent-classifier LLM call.
 *
 * Mirrors IntentControllerService.classifyIntent exactly: same LangChain client
 * (ChatGoogleGenerativeAI), same model card settings, same prompt. Nothing else from the
 * app is involved — no Nest, no DB, no graph — so whatever this measures is the raw cost
 * of that one call.
 *
 * Run:
 *   cd backend
 *   npx ts-node --compilerOptions '{"module":"commonjs","target":"es2021","esModuleInterop":true}' \
 *     scripts/gemini-intent-latency.ts
 *
 * Options (env vars):
 *   MODEL=gemini-3.6-flash   model to test (default: gemini-3.6-flash, matching model card id 1)
 *   RUNS=5                   iterations per variant
 *   MESSAGE="..."            the user message to classify
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';

function loadEnvFile(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return out;
  }
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    out[key] = value;
  }
  return out;
}

/** Verbatim copy of the prompt built in IntentControllerService.classifyIntent. */
function buildClassifierPrompt(input: {
  message: string;
  pathname?: string;
  recentMessages?: string[];
}): string {
  return [
    'Classify user intent for QA assistant. Return strict JSON only.',
    'Labels:',
    '- intent: assistant_help | test_case_generation | jira_generation | coverage_analysis | automation_task',
    '- mode: simple | workflow',
    '- confidence: 0..1',
    '- riskLevel: safe | risky | side_effect',
    '- reason: short rationale',
    'Rules:',
    '- Bahasa Indonesia and English both supported.',
    '- tolerate typos and indirect phrasing.',
    '- assistant_help for explanations/how-to/usage guidance.',
    '- automation_task for operational/bulk/change-run intents.',
    'Examples:',
    '- "How do I use this page?" => assistant_help, simple, safe',
    '- "Where do I configure Jira credentials?" => assistant_help, simple, safe',
    '- "Generate test cases from this AC" => test_case_generation, workflow, safe',
    '- "Generate test cases from Jira PROJ-123" => jira_generation, workflow, safe',
    '- "Check coverage for checkout flow" => coverage_analysis, workflow, safe',
    '- "Create an automation plan for release regression" => automation_task, workflow, side_effect',
    '',
    `Path: ${input.pathname ?? ''}`,
    `Recent: ${(input.recentMessages ?? []).join(' | ')}`,
    `Message: ${input.message}`,
  ].join('\n');
}

function stats(samples: number[]): string {
  if (!samples.length) return 'n/a';
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  return [
    `min=${sorted[0]}ms`,
    `med=${sorted[Math.floor(sorted.length / 2)]}ms`,
    `max=${sorted[sorted.length - 1]}ms`,
    `avg=${Math.round(sum / sorted.length)}ms`,
  ].join('  ');
}

async function runVariant(
  label: string,
  apiKey: string,
  model: string,
  prompt: string,
  runs: number,
  thinkingConfig: Record<string, unknown> | null,
): Promise<void> {
  console.log(`\n=== ${label} ===`);
  const llm = new ChatGoogleGenerativeAI({
    model,
    apiKey,
    ...(thinkingConfig ? { thinkingConfig: thinkingConfig as any } : {}),
  });

  const samples: number[] = [];
  for (let i = 1; i <= runs; i += 1) {
    const start = Date.now();
    try {
      const response = await llm.invoke(prompt, { callbacks: [] });
      const elapsed = Date.now() - start;
      samples.push(elapsed);
      const text = typeof response.content === 'string'
        ? response.content
        : JSON.stringify(response.content);
      const usage = (response as any).usage_metadata ?? (response as any).response_metadata?.usage;
      console.log(
        `  run ${i}: ${elapsed}ms  reply=${JSON.stringify(text.slice(0, 90))}`
        + (usage ? `  usage=${JSON.stringify(usage)}` : ''),
      );
    } catch (err: any) {
      console.log(`  run ${i}: FAILED after ${Date.now() - start}ms — ${err?.message ?? err}`);
    }
  }
  console.log(`  -> ${stats(samples)}`);
}

async function main(): Promise<void> {
  const backendDir = join(__dirname, '..');
  const env = { ...loadEnvFile(join(backendDir, '.env')), ...process.env };

  const apiKey = env.GOOGLE_API_KEY;
  if (!apiKey) {
    console.error('GOOGLE_API_KEY not found in backend/.env or the environment.');
    process.exit(1);
  }

  const model = env.MODEL || 'gemini-3.6-flash';
  const runs = Number(env.RUNS || 5);
  const message = env.MESSAGE || 'Generate test cases from Jira SORT-4596';

  const prompt = buildClassifierPrompt({
    message,
    pathname: '/projects/2/test-cases',
    recentMessages: [],
  });

  console.log(`model:   ${model}`);
  console.log(`runs:    ${runs} per variant`);
  console.log(`message: ${JSON.stringify(message)}`);
  console.log(`prompt:  ${prompt.length} chars`);

  await runVariant('A. default (thinking left at model default)', apiKey, model, prompt, runs, null);
  await runVariant('B. thinkingBudget: 0', apiKey, model, prompt, runs, { thinkingBudget: 0 });
  await runVariant('C. thinkingLevel: LOW', apiKey, model, prompt, runs, { thinkingLevel: 'LOW' });

  console.log('\nB 400s on gemini-3.6-flash (numeric budget unsupported); C is the working knob.');
}

void main();
