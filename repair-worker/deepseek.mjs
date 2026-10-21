// Official direct API only. V4.1 Flash is served under this current model ID.
export const DEEPSEEK_API_BASE = 'https://api.deepseek.com';
export const DEEPSEEK_MODEL = 'deepseek-flash';

export async function checkDeepSeekModel(apiKey, model, fetcher = fetch) {
  if (model !== DEEPSEEK_MODEL) return { available: false, kind: 'model' };
  const response = await fetcher(`${DEEPSEEK_API_BASE}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw Object.assign(new Error('DeepSeek model access failed'), { statusCode: response.status });
  const data = await response.json();
  const available = data.data?.some(entry => entry.id === model) === true;
  return { available, supportsImages: available, ...(available ? {} : { kind: 'model' }) };
}

// OpenCode's official public credential is used only inside its real harness.
export const OPENCODE_FREE_MODEL = 'deepseek-v4.1-flash-free';
export const OPENCODE_FREE_API_BASE = 'https://opencode.ai/inference/openai/v1';
export async function checkOpenCodeFreeModel(model, fetcher = fetch) {
  if (model !== OPENCODE_FREE_MODEL) return { available:false, kind:'model' };
  const response = await fetcher('https://opencode.ai/inference/v1/models', { signal:AbortSignal.timeout(30_000) });
  if (!response.ok) throw Object.assign(new Error('OpenCode free model lookup failed'), {statusCode:response.status});
  const data = await response.json();
  const available = data.data?.some(entry=>entry.id===model) === true;
  return {available,supportsImages:available,...(available?{}:{kind:'model'})};
}
