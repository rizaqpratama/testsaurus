import { createHash } from "node:crypto";
import { BadRequestException, ConflictException } from "@nestjs/common";
import {
  buildDiagnosisComplete,
  buildWorkComplete,
  normalizeCaseFindings,
  repairEligibleIds,
  redactRepairText,
  type RepairBuildState,
  type AutomationRepairUsage,
} from "@testsaurus/shared";
import { parseRepairPatch } from "./automation-repair-publisher.service";
import type { AutomationRepairJob } from "./automation-repair-job.entity";
import type { RepairBuildCheckpointDto } from "./dto/automation-repair-build.dto";

export function acceptBuildCheckpoint(
  job: AutomationRepairJob,
  dto: RepairBuildCheckpointDto,
) {
  if (job.protocolVersion !== 2 || !job.buildState)
    throw new ConflictException("This job does not support build checkpoints");
  const state: RepairBuildState = structuredClone(job.buildState);
  if (state.revision !== dto.revision)
    throw new ConflictException("Stale build checkpoint");
  const batch = state.batches[dto.batchIndex];
  if (!batch || batch.index !== dto.batchIndex)
    throw new BadRequestException("Unknown batch");
  if (
    dto.usage &&
    Object.values(dto.usage).some(
      (value) =>
        value &&
        (value.cachedInputTokens > value.inputTokens ||
          [value.inputTokens, value.cachedInputTokens, value.outputTokens].some(
            (count) => !Number.isSafeInteger(count) || count < 0,
          )),
    )
  )
    throw new BadRequestException("Invalid token usage");
  let patchDiff = job.patchDiff;
  if (dto.stage === "triage") {
    if (
      batch.findings.length ||
      dto.patchDiff !== undefined ||
      dto.outcomes !== undefined
    )
      throw new ConflictException(
        "This batch is already diagnosed or includes premature edits",
      );
    if (
      state.batches
        .slice(0, dto.batchIndex)
        .some((entry) => !entry.findings.length)
    )
      throw new ConflictException("Diagnose batches in order");
    try {
      batch.findings = normalizeCaseFindings(dto.findings!, batch.itemIds).map(
        ({ itemId, triage }) => ({
          itemId,
          triage: {
            ...triage,
            headline: triage.headline && redactRepairText(triage.headline, 100),
            summary: triage.summary && redactRepairText(triage.summary, 240),
            reasoning: redactRepairText(triage.reasoning, 12000),
            evidence: triage.evidence.map((text) =>
              redactRepairText(text, 2000),
            ),
            limitations: triage.limitations.map((text) =>
              redactRepairText(text, 2000),
            ),
          },
        }),
      );
    } catch {
      throw new BadRequestException(
        "Every case needs one valid finding matching its saved item ID",
      );
    }
    batch.triageUsage = dto.usage;
    batch.triageAttempt = job.attemptCount;
    if (!repairEligibleIds(batch).length) batch.repaired = true;
  } else {
    if (
      !buildDiagnosisComplete(state) ||
      batch.repaired ||
      dto.findings !== undefined
    )
      throw new ConflictException(
        "Diagnose every case before accepting a repair, once per batch",
      );
    if (state.batches.slice(0, dto.batchIndex).some((entry) => !entry.repaired))
      throw new ConflictException("Prepare repairs in order");
    const eligible = repairEligibleIds(batch);
    const outcomes = dto.outcomes;
    if (
      !outcomes ||
      outcomes.length !== eligible.length ||
      new Set(outcomes.map((entry) => entry.itemId)).size !== eligible.length ||
      outcomes.some(
        (entry) =>
          !eligible.includes(entry.itemId) ||
          !["prepared", "no_change", "blocked"].includes(entry.status) ||
          !entry.summary?.trim() ||
          entry.summary.length > 240,
      )
    )
      throw new BadRequestException(
        "Every authorized automation case needs one repair outcome",
      );
    if (dto.patchDiff !== undefined) {
      try {
        parseRepairPatch(dto.patchDiff);
      } catch {
        throw new BadRequestException("Invalid cumulative automation patch");
      }
      patchDiff = dto.patchDiff;
    }
    if (
      outcomes.some((entry) => entry.status === "prepared") &&
      !patchDiff?.trim()
    )
      throw new BadRequestException(
        "A prepared change requires a cumulative patch",
      );
    if (
      dto.patchDiff !== undefined &&
      dto.patchDiff !== job.patchDiff &&
      !outcomes.some((entry) => entry.status === "prepared")
    )
      throw new BadRequestException(
        "A new patch requires an authorized prepared outcome",
      );
    batch.outcomes = outcomes.map((entry) => ({
      ...entry,
      summary: redactRepairText(entry.summary, 240),
    }));
    batch.repaired = true;
    batch.repairUsage = dto.usage;
    batch.repairAttempt = job.attemptCount;
    state.patchChecksum = patchDiff
      ? createHash("sha256").update(patchDiff).digest("hex")
      : null;
  }
  state.revision += 1;
  return { state, patchDiff, complete: buildWorkComplete(state) };
}

export function buildUsage(
  state: RepairBuildState,
  attemptNumber?: number,
): AutomationRepairUsage {
  const result: AutomationRepairUsage = {};
  for (const batch of state.batches)
    for (const usage of [
      attemptNumber === undefined || batch.triageAttempt === attemptNumber
        ? batch.triageUsage
        : undefined,
      attemptNumber === undefined || batch.repairAttempt === attemptNumber
        ? batch.repairUsage
        : undefined,
    ])
      for (const phase of ["triage", "repair"] as const) {
        if (!usage || !(phase in usage)) continue;
        const value = usage[phase];
        if (!value) {
          if (!(phase in result)) result[phase] = null;
          continue;
        }
        const previous = result[phase];
        result[phase] = {
          ...value,
          inputTokens: (previous?.inputTokens ?? 0) + value.inputTokens,
          cachedInputTokens:
            (previous?.cachedInputTokens ?? 0) + value.cachedInputTokens,
          outputTokens: (previous?.outputTokens ?? 0) + value.outputTokens,
          maxContextTokens: Math.max(
            previous?.maxContextTokens ?? 0,
            value.maxContextTokens ?? 0,
          ),
        };
      }
  return result;
}
