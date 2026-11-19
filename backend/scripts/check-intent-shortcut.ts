/**
 * Verifies which messages the keyword heuristics resolve outright (no classifier LLM call).
 * Mirrors IntentControllerService.classifyIntentFallback + the 0.7 shortcut threshold.
 *
 * Run:
 *   cd /Users/rizaqpratama/WORKS/qa/tools/testsaurus
 *   ./node_modules/.bin/ts-node --compilerOptions '{"module":"commonjs","target":"es2021","esModuleInterop":true,"skipLibCheck":true}' \
 *     backend/scripts/check-intent-shortcut.ts
 */

import { IntentControllerService } from '../src/intelligence/domain/chat/intent-controller.service';

const SHORTCUT_THRESHOLD = 0.7;

const service = new IntentControllerService(null as any, null as any);
// classifyIntentFallback is private; this harness deliberately reaches past that.
const classify = (msg: string) => (service as any).classifyIntentFallback(msg);

const CASES: string[] = [
  // The exact two-message flow that was taking ~15s each.
  'Generate test cases from Jira',
  'https://jira.ninjavan.net/browse/SORT-4596',
  'SORT-4596',
  // Other common openers.
  'Generate test cases from Jira SORT-4596',
  'How do I use this page?',
  'Check coverage for checkout flow',
  'Create an automation plan for release regression',
  'Generate test cases from this AC',
  'buat test case dari AC ini',
  // Should still defer to the LLM (ambiguous / incidental ref).
  'hello',
  'TC-12 is failing, any idea why?',
  'what about the other one',
];

let shortcut = 0;
for (const message of CASES) {
  const decision = classify(message);
  const skips = decision.confidence >= SHORTCUT_THRESHOLD;
  if (skips) shortcut += 1;
  console.log(
    `${skips ? 'SKIP LLM ' : 'CALL LLM '} conf=${decision.confidence.toFixed(2)}  ` +
    `${decision.intent.padEnd(22)} ${JSON.stringify(message)}`,
  );
}

console.log(`\n${shortcut}/${CASES.length} resolved without an LLM round trip.`);
