import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { toReportOutcome, TestRunReportScenarioDetail } from '@testsaurus/shared';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { type ParsedAllureStep } from '../../domain/allure-zip-parser';
import { TestRunReportAttachment } from '../../domain/test-run-report-attachment.entity';
import { TestRunReportScenario } from '../../domain/test-run-report-scenario.entity';
import { attachmentIndexKeys, isAttachmentPreviewable, serializeStepTree } from '../../domain/report-presenters';
import { TestRunReportLifecycle } from '../../domain/test-run-report-lifecycle';

@Injectable()
export class GetTestRunReportScenarioUseCase {
  constructor(
    @InjectRepository(TestRunReportAttachment)
    private readonly attachmentRepo: Repository<TestRunReportAttachment>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunReportScenario)
    private readonly scenarioRepo: Repository<TestRunReportScenario>,
    private readonly lifecycle: TestRunReportLifecycle,
  ) {}

  async execute(input: { projectId: number; runId: number; build: number; scenarioUuid: string; attemptUuid?: string }): Promise<TestRunReportScenarioDetail> {
    const { projectId, runId, build, scenarioUuid, attemptUuid } = input;
    const execution = await this.lifecycle.resolveExecution(projectId, runId, build);
    const generation = await this.lifecycle.activeGeneration(execution.id);
    if (!generation || generation.status !== 'ready') {
      throw new NotFoundException('Report is not ready');
    }

    const selectedUuid = attemptUuid ?? scenarioUuid;
    const scenario = await this.scenarioRepo.findOne({
      where: { generationId: generation.id, allureUuid: selectedUuid },
    });
    if (!scenario) throw new NotFoundException('Scenario not found');

    const historyKey = scenario.historyId;
    const attempts = historyKey
      ? await this.scenarioRepo.find({
          where: { generationId: generation.id, historyId: historyKey },
          order: { attemptOrder: 'ASC' },
        })
      : [scenario];

    const attachments = await this.attachmentRepo.find({
      where: { generationId: generation.id, scenarioUuid: scenario.allureUuid },
    });
    const attachmentIndex = new Map<string, { id: string; name: string; mediaType: string; size: number | null; previewable: boolean }>();
    for (const attachment of attachments) {
      const ref = {
        id: attachment.id,
        name: attachment.displayName,
        mediaType: attachment.mediaType,
        size: attachment.size,
        previewable: isAttachmentPreviewable(attachment.mediaType),
      };
      for (const key of attachmentIndexKeys({
        stepPath: attachment.stepPath,
        fixtureKind: attachment.fixtureKind,
        zipSourcePath: attachment.zipSourcePath,
      })) {
        attachmentIndex.set(key, ref);
      }
    }

    const mapSteps = (steps: Record<string, unknown>[], fixtureKind: string | null = null) =>
      serializeStepTree(steps as ParsedAllureStep[], attachmentIndex, [], fixtureKind);

    const linkedItem = scenario.testRunItemId
      ? await this.itemRepo.findOne({ where: { id: scenario.testRunItemId }, select: ['testCaseId'] })
      : null;

    return {
      status: 'ready',
      uuid: scenario.allureUuid,
      historyId: scenario.historyId,
      name: scenario.name,
      fullName: scenario.fullName,
      outcome: toReportOutcome(scenario.originalStatus),
      statusMessage: scenario.statusDetails?.message ?? null,
      statusTrace: scenario.statusDetails?.trace ?? null,
      start: scenario.start != null ? Number(scenario.start) : null,
      stop: scenario.stop != null ? Number(scenario.stop) : null,
      durationMs:
        scenario.start != null && scenario.stop != null ? Number(scenario.stop) - Number(scenario.start) : null,
      description: scenario.description,
      labels: scenario.labels,
      links: scenario.links,
      parameters: scenario.parameters as unknown as TestRunReportScenarioDetail['parameters'],
      steps: mapSteps(scenario.steps) as unknown as TestRunReportScenarioDetail['steps'],
      setup: mapSteps(scenario.fixtures?.setup ?? [], 'setup') as unknown as TestRunReportScenarioDetail['setup'],
      teardown: mapSteps(scenario.fixtures?.teardown ?? [], 'teardown') as unknown as TestRunReportScenarioDetail['teardown'],
      attachments: attachments
        .filter((a) => !a.stepPath && !a.fixtureKind)
        .map((a) => ({
          id: a.id,
          name: a.displayName,
          mediaType: a.mediaType,
          size: a.size,
          previewable: isAttachmentPreviewable(a.mediaType),
        })),
      mappingState: scenario.mappingState,
      testRunItemId: scenario.testRunItemId,
      testCaseId: linkedItem?.testCaseId ?? null,
      attempts: attempts.map((a) => ({
        uuid: a.allureUuid,
        outcome: toReportOutcome(a.originalStatus),
        start: a.start != null ? Number(a.start) : null,
        stop: a.stop != null ? Number(a.stop) : null,
      })),
      flags: scenario.flags ?? {},
    };
  }
}
