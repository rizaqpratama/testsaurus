import { BadRequestException } from '@nestjs/common';
import type { DeepPartial } from 'typeorm';
import type { SnapshotStep } from '@testsaurus/shared';
import type { ExecutionTestDefinition } from '../test-management/public/execution-catalog.types';
import {
  expandScenarioOutline,
  parseStepsWithTables,
  ScenarioOutlineExpansionError,
} from '../test-management/public/gherkin';
import type { TestRunItem } from '../test-execution/domain/test-run-item.entity';
import { buildRowTcRefId, normalizeSourceRefId } from './test-run-reference';
import type { TestRunSnapshot } from '../test-execution/domain/test-run-snapshot.entity';

export interface TestRunItemBlueprint {
  parent: DeepPartial<TestRunItem>;
  children: Array<DeepPartial<TestRunItem>>;
}

export function buildTestRunItemBlueprint(
  testRunId: number,
  testRunExecutionId: number,
  testCase: Pick<ExecutionTestDefinition, 'id' | 'content'>,
  snapshot: TestRunSnapshot,
  embeddedDefinitions: Array<{ title: string; content: string }> = [],
): TestRunItemBlueprint {
  const rawContent = typeof (snapshot.snapshotSteps as any)?.rawContent === 'string'
    ? (snapshot.snapshotSteps as any).rawContent
    : testCase.content ?? '';
  // Resolve calls while capturing the execution, so future catalog edits cannot
  // change the meaning or evidence indices of an existing execution.
  const embedded = new Map<string, SnapshotStep[]>();
  const duplicateTitles = new Set<string>();
  for (const definition of embeddedDefinitions) {
    const key = definition.title.toLocaleLowerCase();
    if (embedded.has(key)) duplicateTitles.add(key);
    embedded.set(key, parseStepsWithTables(definition.content));
  }
  const resolve = (steps: SnapshotStep[], seen = new Set<string>(), depth = 10): SnapshotStep[] =>
    steps.flatMap(step => {
      const name = step.text.match(/^\s*(?:Given|When|Then|And|But)\s+call\s*\(\s*"([^"]+)"\s*\)/i)?.[1]?.toLocaleLowerCase();
      if (!name || !embedded.has(name) || duplicateTitles.has(name) || seen.has(name) || depth <= 0) return [step];
      return resolve(embedded.get(name)!, new Set([...seen, name]), depth - 1);
    }).map((step, index) => ({ ...step, index }));
  const snapshotRefId = normalizeSourceRefId(snapshot.snapshotRefId);
  const common: DeepPartial<TestRunItem> = {
    testRunId,
    testRunExecutionId,
    testCaseId: testCase.id,
    testRunSnapshotId: snapshot.id,
    snapshotTags: snapshot.snapshotTags,
    snapshotFolderId: snapshot.snapshotFolderId,
    snapshotBackground: snapshot.snapshotBackground ?? null,
    executionStatus: 'not_executed',
    assignedTo: null,
    notes: null,
    stepStatuses: null,
    parentOutlineId: null,
    outlineIdx: null,
    tcRefId: null,
  };

  let expanded;
  try {
    expanded = expandScenarioOutline(rawContent);
  } catch (error) {
    if (error instanceof ScenarioOutlineExpansionError) {
      throw new BadRequestException(`Invalid Scenario Outline for test case #${testCase.id}: ${error.message}`);
    }
    throw error;
  }

  if (!expanded) {
    return {
      parent: {
        ...common,
        snapshotTitle: snapshot.snapshotTitle,
        snapshotSteps: { rawContent },
        snapshotStepsList: rawContent ? resolve(parseStepsWithTables(rawContent)) : null,
        tcRefId: snapshotRefId,
      },
      children: [],
    };
  }

  return {
    parent: {
      ...common,
      snapshotTitle: snapshot.snapshotTitle,
      snapshotSteps: { rawContent },
      snapshotStepsList: rawContent ? resolve(parseStepsWithTables(rawContent)) : null,
    },
    children: expanded.rows.map((row) => ({
      ...common,
      snapshotTitle: row.title,
      snapshotSteps: { rawContent: row.rawContent },
      snapshotStepsList: resolve(row.steps),
      outlineIdx: row.outlineIdx,
      tcRefId: buildRowTcRefId(snapshotRefId, row.outlineIdx),
    })),
  };
}
