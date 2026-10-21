import { evidenceExcerpt } from './investigation-context.mjs';

/** Applies to native and custom providers without exposing arguments or outputs to logs. */
export default async function RepairBudgetPlugin() {
  const counts = new Map();
  return {
    'tool.execute.before': async (input) => {
      const count = counts.get(input.sessionID) ?? 0;
      if (count >= 120) throw new Error('Investigation tool budget exhausted. Return the required JSON with per-case limitations.');
      counts.set(input.sessionID, count + 1);
    },
    'tool.execute.after': async (_input, output) => {
      if (typeof output.output === 'string' && output.output.length > 8000)
        output.output = evidenceExcerpt(output.output, 8000);
    },
  };
}
