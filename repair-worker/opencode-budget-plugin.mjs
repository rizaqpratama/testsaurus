import { evidenceExcerpt } from './investigation-context.mjs';
import { createNativeFinalTurnFetch } from './opencode-final-turn.mjs';

/** Applies to native and custom providers without exposing arguments or outputs to logs. */
export default async function RepairBudgetPlugin() {
  const counts = new Map();
  let maxToolTurns = 31, nativeFinalizing = false;
  return {
    config: async config => {
      const steps = config.agent?.repair?.steps;
      if (!Number.isSafeInteger(steps) || steps < 4 || steps > 100) throw new Error('Invalid managed repair step budget');
      maxToolTurns = steps - 1;
    },
    auth: {
      provider: 'opencode', methods: [],
      loader: async () => ({ fetch: createNativeFinalTurnFetch({ maxToolTurns,
        onFinalize: () => { nativeFinalizing = true; } }) }),
    },
    'tool.execute.before': async (input) => {
      if (nativeFinalizing) throw new Error('Final report turn cannot execute investigation tools');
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
