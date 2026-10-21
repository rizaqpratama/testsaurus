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
  type AutomationRepairTokenUsage,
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
  const independent = state.optimizationVersion === 1 && dto.stage === 'triage';
  if (!independent && state.revision !== dto.revision)
    throw new ConflictException("Stale build checkpoint");
  const batch = state.batches[dto.batchIndex];
  if (!batch || batch.index !== dto.batchIndex)
    throw new BadRequestException("Unknown batch");
  const checkpointHash = createHash('sha256').update(JSON.stringify({ findings: dto.findings,
    usage: dto.usage, executionId: dto.executionId, evidenceSha256: dto.evidenceSha256 }, (_key, value) =>
    value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value)).digest('hex');
  if (independent && batch.triageCheckpointHash) {
    if (batch.triageCheckpointHash === checkpointHash) return { state, patchDiff: job.patchDiff, complete: buildWorkComplete(state) };
    throw new ConflictException('Batch checkpoint already accepted differently');
  }
  if (dto.usage && hasInvalidRepairUsage(dto.usage))
    throw new BadRequestException("Invalid token usage");
  let patchDiff = job.patchDiff;
  if (dto.stage === "triage") {
    if (independent && batch.evidenceSnapshot && dto.evidenceSha256 !== batch.evidenceSnapshot.sha256)
      throw new ConflictException('Checkpoint does not match saved evidence');
    if (
      (!independent && batch.findings.length) ||
      dto.patchDiff !== undefined ||
      dto.outcomes !== undefined
    )
      throw new ConflictException(
        "This batch is already diagnosed or includes premature edits",
      );
    if (
      !independent && state.batches
        .slice(0, dto.batchIndex)
        .some((entry) => !entry.findings.length)
    )
      throw new ConflictException("Diagnose batches in order");
    try {
      const pendingIds = batch.itemIds.filter(itemId => !batch.findings.some(finding => finding.itemId === itemId));
      const findings = normalizeCaseFindings(dto.findings!, independent ? pendingIds : batch.itemIds).map(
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
      batch.findings = [...batch.findings, ...findings].sort((a, b) => batch.itemIds.indexOf(a.itemId) - batch.itemIds.indexOf(b.itemId));
    } catch {
      throw new BadRequestException(
        "Every case needs one valid finding matching its saved item ID",
      );
    }
    batch.triageUsage = dto.usage;
    batch.triageAttempt = job.attemptCount;
    if (independent) batch.triageCheckpointHash = checkpointHash;
    if (!repairEligibleIds(batch).length) batch.repaired = true;
  } else {
    if (state.stage === 'review')
      throw new ConflictException('QA must request a draft PR before preparing code changes');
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

/** Structural view shared by persisted usage and validated worker DTOs. */
interface RepairUsageLike {
  triage?: unknown;
  repair?: unknown;
}

interface RepairTokenUsageLike {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  cacheWriteTokens?: number;
  modelUncertain?: unknown;
  reasoningTokens?: number;
  textOutputTokens?: number;
  requestCount?: number;
  maxContextTokens?: number;
}

/** One validation for checkpoints, legacy completion, and triage submissions. */
export function hasInvalidRepairUsage(usage?: RepairUsageLike | null): boolean {
  for (const entry of Object.values(usage ?? {}) as Array<unknown>) {
    if (!entry || typeof entry !== "object") continue;
    const value = entry as RepairTokenUsageLike;
    const counts: readonly number[] = [
      value.inputTokens,
      value.cachedInputTokens,
      value.outputTokens,
      ...(value.cacheWriteTokens === undefined
        ? []
        : [value.cacheWriteTokens]),
      ...[value.reasoningTokens, value.textOutputTokens, value.requestCount, value.maxContextTokens].filter((n): n is number => n !== undefined),
    ];
    if (counts.some((count) => !Number.isSafeInteger(count) || count < 0))
      return true;
    if ((value.reasoningTokens ?? 0) + (value.textOutputTokens ?? 0) > value.outputTokens) return true;
    if ((value.maxContextTokens ?? 0) > value.inputTokens) return true;
    // Cache reads and writes are subsets of inclusive input.
    if (
      value.cachedInputTokens + (value.cacheWriteTokens ?? 0) >
      value.inputTokens
    )
      return true;
    if (
      value.modelUncertain !== undefined &&
      typeof value.modelUncertain !== "boolean"
    )
      return true;
  }
  return false;
}

/** Merged batch usage must retain uncertain model pricing rather than one rate. */
function mergeBatchUsage(
  previous: AutomationRepairTokenUsage,
  next: AutomationRepairTokenUsage,
): AutomationRepairTokenUsage | null {
  const uncertain = Boolean(
    previous.modelUncertain || next.modelUncertain ||
    !previous.model || !next.model || previous.model !== next.model,
  );
  const inputTokens = previous.inputTokens + next.inputTokens;
  const cachedInputTokens = previous.cachedInputTokens + next.cachedInputTokens;
  const outputTokens = previous.outputTokens + next.outputTokens;
  // Usage is optional: an unrepresentable total becomes unavailable without
  // preventing an otherwise valid repair checkpoint from being accepted.
  if (![inputTokens, cachedInputTokens, outputTokens].every(Number.isSafeInteger))
    return null;
  const cacheWrites =
    previous.cacheWriteTokens === undefined || next.cacheWriteTokens === undefined
      ? undefined
      : Number.isSafeInteger(previous.cacheWriteTokens + next.cacheWriteTokens)
        ? previous.cacheWriteTokens + next.cacheWriteTokens
        : undefined;
  return {
    inputTokens,
    cachedInputTokens,
    outputTokens,
    ...Object.fromEntries(['reasoningTokens', 'textOutputTokens', 'requestCount'].flatMap(key => {
      const a = previous[key as keyof AutomationRepairTokenUsage], b = next[key as keyof AutomationRepairTokenUsage];
      return typeof a === 'number' && typeof b === 'number' && Number.isSafeInteger(a + b) ? [[key, a + b]] : [];
    })),
    ...(cacheWrites === undefined ? {} : { cacheWriteTokens: cacheWrites }),
    ...(uncertain ? { modelUncertain: true } : { ...(previous.model || next.model ? { model: previous.model ?? next.model } : {}) }),
    maxContextTokens: Math.max(
      previous.maxContextTokens ?? 0,
      next.maxContextTokens ?? 0,
    ),
    ...(mergeAccounting(previous.accounting, next.accounting)
      ? { accounting: mergeAccounting(previous.accounting, next.accounting) }
      : {}),
  };
}

function mergeAccounting(
  previous: AutomationRepairTokenUsage["accounting"],
  next: AutomationRepairTokenUsage["accounting"],
): AutomationRepairTokenUsage["accounting"] | undefined {
  const source =
    previous?.source === next?.source ? previous?.source ?? next?.source : undefined;
  const coverage =
    previous?.coverage === "partial" || next?.coverage === "partial"
      ? "partial"
      : previous?.coverage ?? next?.coverage;
  return source === undefined && coverage === undefined
    ? undefined
    : { ...(source === undefined ? {} : { source }), ...(coverage === undefined ? {} : { coverage }) };
}

export function buildUsage(
  state: RepairBuildState,
  attemptNumber?: number,
): AutomationRepairUsage {
  const result: AutomationRepairUsage = {};
  const missing = new Set<"triage" | "repair">();
  const overflowed = new Set<"triage" | "repair">();
  for (const batch of [...(state.reviewedBatches ?? []), ...state.batches])
    for (const usage of [
      attemptNumber === undefined || batch.triageAttempt === attemptNumber
        ? batch.triageUsage
        : undefined,
      attemptNumber === undefined || batch.repairAttempt === attemptNumber
        ? batch.repairUsage
        : undefined,
    ])
      for (const phase of ["triage", "repair"] as const) {
        if (!usage || !(phase in usage) || overflowed.has(phase)) continue;
        const value = usage[phase];
        if (!value) {
          if (!(phase in result)) result[phase] = null;
          // An unmeasured batch mixed with measured batches must not present a
          // measured-only total as complete coverage.
          missing.add(phase);
          continue;
        }
        const previous = result[phase];
        result[phase] =
          previous && previous !== null
            ? mergeBatchUsage(previous, value)
            : { ...value };
        if (result[phase] === null) overflowed.add(phase);
      }
  // Totals sharing a phase with unmeasured batches keep their summed counts but
  // are explicitly marked partial accounting coverage.
  for (const phase of ["triage", "repair"] as const) {
    const total = result[phase];
    if (total && missing.has(phase)) {
      const accounting = mergeAccounting(total.accounting, {
        coverage: "partial",
      });
      result[phase] = { ...total, ...(accounting ? { accounting } : {}) };
    }
  }
  return result;
}
