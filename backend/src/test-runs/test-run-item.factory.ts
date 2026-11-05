import { BadRequestException } from '@nestjs/common';
import type { DeepPartial } from 'typeorm';
import type { ExecutionTestDefinition } from '../test-management/public/execution-catalog.types';
import {
  expandScenarioOutline,
  parseStepsWithTables,
  ScenarioOutlineExpansionError,
} from '../test-management/public/gherkin';
import type { TestRunItem } from './test-run-item.entity';
import { buildRowTcRefId, normalizeSourceRefId } from './test-run-reference';
import type { TestRunSnapshot } from './test-run-snapshot.entity';

export interface TestRunItemBlueprint {
  parent: DeepPartial<TestRunItem>;
  children: Array<DeepPartial<TestRunItem>>;
}

export function buildTestRunItemBlueprint(
  testRunId: number,
  testRunExecutionId: number,
  testCase: Pick<ExecutionTestDefinition, 'id' | 'content'>,
  snapshot: TestRunSnapshot,
): TestRunItemBlueprint {
  const rawContent = typeof (snapshot.snapshotSteps as any)?.rawContent === 'string'
    ? (snapshot.snapshotSteps as any).rawContent
    : testCase.content ?? '';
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
        snapshotStepsList: rawContent ? parseStepsWithTables(rawContent) : null,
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
      snapshotStepsList: rawContent ? parseStepsWithTables(rawContent) : null,
    },
    children: expanded.rows.map((row) => ({
      ...common,
      snapshotTitle: row.title,
      snapshotSteps: { rawContent: row.rawContent },
      snapshotStepsList: row.steps,
      outlineIdx: row.outlineIdx,
      tcRefId: buildRowTcRefId(snapshotRefId, row.outlineIdx),
    })),
  };
}
