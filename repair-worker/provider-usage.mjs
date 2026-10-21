/** Inclusive counters from observed executions; missing calls remain partial. */
export function aggregateProviderUsage(records) {
  let total = null;
  const models = new Set();
  const seen = new Set();
  const optionalSums = ['reasoningTokens','textOutputTokens','requestCount'];
  for (const record of records) {
    if (record.id && seen.has(record.id)) continue;
    if (record.id) seen.add(record.id);
    const usage = record.usage;
    if (!usage) continue;
    if (!['inputTokens','cachedInputTokens','outputTokens'].every(key=>Number.isSafeInteger(usage[key])&&usage[key]>=0)) return null;
    const first = !total;
    total ??= { inputTokens:0,cachedInputTokens:0,outputTokens:0,cacheWriteTokens:0,
      accounting:{source:'opencode_provider',coverage:'partial'} };
    for (const key of ['inputTokens','cachedInputTokens','outputTokens','cacheWriteTokens']) {
      if (usage[key] === undefined) { if (key==='cacheWriteTokens') delete total[key]; continue; }
      if (key==='cacheWriteTokens' && total[key]===undefined) continue;
      total[key]+=usage[key];if(!Number.isSafeInteger(total[key]))return null;
    }
    for (const key of optionalSums) {
      if (usage[key] === undefined) delete total[key];
      else if (first || total[key] !== undefined) {
        if (!Number.isSafeInteger(usage[key]) || usage[key] < 0) return null;
        total[key] = (total[key] ?? 0) + usage[key];
        if (!Number.isSafeInteger(total[key])) return null;
      }
    }
    if (usage.maxContextTokens !== undefined) total.maxContextTokens = Math.max(total.maxContextTokens ?? 0, usage.maxContextTokens);
    models.add(usage.model);
  }
  if (total) {
    if (models.size===1 && !models.has(undefined)) total.model=[...models][0];
    else total.modelUncertain=true;
  }
  return total;
}
