/** Inclusive counters from observed executions; missing calls remain partial. */
export function aggregateProviderUsage(records) {
  let total = null;
  const models = new Set();
  for (const record of records) {
    const usage = record.usage;
    if (!usage) continue;
    if (!['inputTokens','cachedInputTokens','outputTokens'].every(key=>Number.isSafeInteger(usage[key])&&usage[key]>=0)) return null;
    total ??= { inputTokens:0,cachedInputTokens:0,outputTokens:0,cacheWriteTokens:0,
      accounting:{source:'opencode_provider',coverage:'partial'} };
    for (const key of ['inputTokens','cachedInputTokens','outputTokens','cacheWriteTokens']) {
      if (usage[key] === undefined) { if (key==='cacheWriteTokens') delete total[key]; continue; }
      if (key==='cacheWriteTokens' && total[key]===undefined) continue;
      total[key]+=usage[key];if(!Number.isSafeInteger(total[key]))return null;
    }
    models.add(usage.model);
  }
  if (total) {
    if (models.size===1 && !models.has(undefined)) total.model=[...models][0];
    else total.modelUncertain=true;
  }
  return total;
}
