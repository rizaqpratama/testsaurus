import { OPENCODE_FREE_MODEL } from './deepseek.mjs';

export const FINAL_REPORT_INSTRUCTION = 'The investigation budget is exhausted. Return ONLY the exact required JSON object now, covering every supplied case required by the original schema. Preserve supporting and contradictory evidence. State unresolved evidence as per-case limitations and use conservative actions. No Markdown, prose summary, next-step list, or more tools.';

/** OpenCode 1.19.3 appends its own prose-summary instruction at agent.steps.
 * Replace only that trailing synthetic assistant message on the final request;
 * leave the task, schema, evidence and all investigation history intact. */
export function finalReportMessages(messages, sdk = false) {
  const last = messages.at(-1);
  const content = typeof last?.content === 'string' ? last.content
    : last?.content?.length === 1 && last.content[0].type === 'text' ? last.content[0].text : '';
  const nativeSummary = last?.role === 'assistant'
    && content.startsWith('CRITICAL - MAXIMUM STEPS REACHED\n\n')
    && content.endsWith('Respond with text ONLY.');
  return [...(nativeSummary ? messages.slice(0, -1) : messages), {
    role: 'user', content: sdk ? [{ type: 'text', text: FINAL_REPORT_INSTRUCTION }] : FINAL_REPORT_INSTRUCTION,
  }];
}

/** Keep the CLI's native OpenCode SDK/route and usage events. The auth plugin
 * supplies only a fetch hook; it never changes the endpoint or credentials. */
export function createNativeFinalTurnFetch({ fetcher = fetch, maxToolTurns, onFinalize = () => {} }) {
  if (!Number.isSafeInteger(maxToolTurns) || maxToolTurns < 1 || maxToolTurns > 100)
    throw new Error('Invalid native provider tool budget');
  let requests = 0;
  return async (url, init) => {
    let body;
    try { body = typeof init?.body === 'string' ? JSON.parse(init.body) : null; } catch { /* Not a model request. */ }
    if (body?.model !== OPENCODE_FREE_MODEL || !Array.isArray(body.messages)) return fetcher(url, init);
    if (requests > maxToolTurns) throw new Error('Repair final report request already consumed; no further model request allowed');
    if (requests++ === maxToolTurns) {
      onFinalize();
      body = { ...body, messages: finalReportMessages(body.messages), tools: [], tool_choice: 'none' };
      delete body.parallel_tool_calls;
      init = { ...init, body: JSON.stringify(body) };
    }
    return fetcher(url, init);
  };
}
