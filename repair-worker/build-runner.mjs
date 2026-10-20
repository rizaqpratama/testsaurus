/** Durable build orchestration. Adapters own sandboxing, IO and lease fencing. */
export async function runBuildInvestigation({
  state,
  patch,
  canRepair,
  load,
  diagnose,
  prepare,
  restore,
  checkpoint,
  finish,
  assertBudget,
}) {
  let current = state;
  for (const batch of current.batches) {
    if (batch.findings.length) continue;
    assertBudget();
    const input = await load(batch.index);
    const result = await diagnose(batch, input);
    const saved = await checkpoint({
      stage: "triage",
      batchIndex: batch.index,
      revision: current.revision,
      findings: result.findings,
      usage: result.usage,
      ...(result.executionId ? { executionId: result.executionId } : {}),
    });
    current = saved.buildState;
  }
  // The first pass ends at a reviewable summary. Only a QA-requested repair
  // stage may restore a patch or invoke an editing agent.
  if (current.stage === 'review') {
    await finish();
    return current;
  }
  // Diagnosis always sees the untouched baseline. Only now restore accepted edits.
  await restore(patch);
  for (const batch of current.batches) {
    if (batch.repaired) continue;
    assertBudget();
    const eligible = batch.findings.filter((entry) => canRepair(entry.triage));
    if (!eligible.length)
      throw new Error("Backend did not finalize a non-editing batch");
    const input = await load(batch.index);
    const result = await prepare(batch, input, eligible);
    const saved = await checkpoint({
      stage: "repair",
      batchIndex: batch.index,
      revision: current.revision,
      ...result,
    });
    current = saved.buildState;
    if (result.patchDiff !== undefined) patch = result.patchDiff;
  }
  await finish();
  return current;
}

export function caseTriageSchema(triageSchema) {
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      findings: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        items: {
          type: "object",
          additionalProperties: false,
          properties: { itemId: { type: "integer" }, triage: triageSchema },
          required: ["itemId", "triage"],
        },
      },
    },
    required: ["findings"],
  };
}
export function parseCaseTriages(value, itemIds, parseTriage) {
  const findings = value?.findings;
  if (
    !Array.isArray(findings) ||
    findings.length !== itemIds.length ||
    new Set(findings.map((entry) => entry.itemId)).size !== itemIds.length ||
    findings.some((entry) => !itemIds.includes(entry.itemId))
  )
    throw Object.assign(new Error("Every saved case needs exactly one finding"), {code:'REPAIR_CASE_COVERAGE'});
  return {
    findings: findings.map(({ itemId, triage }) => ({
      itemId,
      triage: parseTriage(triage),
    })),
  };
}
