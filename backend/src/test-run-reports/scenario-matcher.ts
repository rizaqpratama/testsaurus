import { tryNormalizeTcRefId } from '../test-runs/test-run-ingest-match';
import { parseTcRefId } from '../test-runs/test-run-reference';
import type { ParsedAllureScenario } from './allure-zip-parser';
import type { TestRunReportScenarioMappingState } from '@testsaurus/shared';
import type { TestRunItem } from '../test-execution/domain/test-run-item.entity';

export type ScenarioMatchResult = {
  testRunItemId: number | null;
  mappingState: TestRunReportScenarioMappingState;
  testCaseId: number | null;
};

function extractTcRefFromScenario(scenario: ParsedAllureScenario): string | null {
  for (const param of scenario.parameters) {
    if (param.name === 'tcRefId' && param.value) return tryNormalizeTcRefId(param.value) ?? null;
  }
  for (const label of scenario.labels) {
    if (label.name === 'testsaurus.ref' || label.name === 'tcRefId') {
      return tryNormalizeTcRefId(label.value) ?? null;
    }
  }
  return null;
}

export function matchScenarioToItems(
  scenario: ParsedAllureScenario,
  items: TestRunItem[],
): ScenarioMatchResult {
  const tcRef = extractTcRefFromScenario(scenario);
  const title = scenario.name.trim().toLowerCase();

  const executableItems = items.filter(
    (item) => item.parentOutlineId != null || item.tcRefId != null || item.outlineIdx == null,
  );

  if (tcRef) {
    try {
      const parsed = parseTcRefId(tcRef);
      const candidates = executableItems.filter((item) => {
        const itemRef = tryNormalizeTcRefId(item.tcRefId ?? undefined);
        if (!itemRef) return false;
        try {
          const itemParsed = parseTcRefId(itemRef);
          if (itemParsed.refId !== parsed.refId) return false;
          if (parsed.outlineIdx != null && itemParsed.outlineIdx !== parsed.outlineIdx) return false;
          return true;
        } catch {
          return itemRef === tcRef;
        }
      });
      if (candidates.length === 1) {
        return {
          testRunItemId: candidates[0].id,
          mappingState: 'matched',
          testCaseId: candidates[0].testCaseId,
        };
      }
      if (candidates.length > 1) {
        return { testRunItemId: null, mappingState: 'ambiguous', testCaseId: null };
      }
    } catch {
      // fall through to title matching
    }
  }

  const titleMatches = executableItems.filter(
    (item) => (item.snapshotTitle ?? '').trim().toLowerCase() === title,
  );
  if (titleMatches.length === 0) {
    return { testRunItemId: null, mappingState: 'unmatched', testCaseId: null };
  }
  if (titleMatches.length === 1 && scenario.parameters.length === 0) {
    return {
      testRunItemId: titleMatches[0].id,
      mappingState: 'matched',
      testCaseId: titleMatches[0].testCaseId,
    };
  }

  if (titleMatches.length > 1) {
    return { testRunItemId: null, mappingState: 'ambiguous', testCaseId: null };
  }

  return {
    testRunItemId: titleMatches[0].id,
    mappingState: 'matched',
    testCaseId: titleMatches[0].testCaseId,
  };
}

export function computeLatestAttempts<T extends { historyId: string | null; uuid: string; start: number | null }>(
  rows: T[],
): Set<string> {
  const byHistory = new Map<string, T[]>();
  const noHistory: T[] = [];
  for (const row of rows) {
    if (row.historyId) {
      const group = byHistory.get(row.historyId) ?? [];
      group.push(row);
      byHistory.set(row.historyId, group);
    } else {
      noHistory.push(row);
    }
  }
  const latestUuids = new Set<string>();
  for (const group of byHistory.values()) {
    group.sort((a, b) => (b.start ?? 0) - (a.start ?? 0));
    latestUuids.add(group[0].uuid);
  }
  for (const row of noHistory) {
    latestUuids.add(row.uuid);
  }
  return latestUuids;
}
