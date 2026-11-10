import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { StorageService } from '../../../platform/public/storage.service';
import { TestRunItem } from '../../domain/test-run-item.entity';
import {
  parseAllureZip,
  type ParsedAllureContainer,
  type ParsedAllureScenario,
  type ParsedAllureStep,
} from '../../domain/allure-zip-parser';
import { TestRunReportAttachment } from '../../domain/test-run-report-attachment.entity';
import { TestRunReportGeneration } from '../../domain/test-run-report-generation.entity';
import { TestRunReportScenario } from '../../domain/test-run-report-scenario.entity';
import { emptyStatusCounts, sanitizeDiagnostic } from '../../domain/report-presenters';
import { computeLatestAttempts, matchScenarioToItems } from '../../domain/scenario-matcher';
import { TestRunReportLifecycle } from '../../domain/test-run-report-lifecycle';

const MAX_GENERATION_ATTEMPTS = 3;
/** One INSERT stays under Postgres' bind limit. A full suite is hundreds of scenarios and thousands of files. */
const SAVE_CHUNK = 40;

/** Claims queued report generations and builds them from the retained Allure archive. */
@Injectable()
export class ProcessTestRunReportGenerationUseCase {
  private readonly logger = new Logger(ProcessTestRunReportGenerationUseCase.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(TestRunReportGeneration)
    private readonly generationRepo: Repository<TestRunReportGeneration>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    private readonly lifecycle: TestRunReportLifecycle,
  ) {}

  async claimNext(): Promise<string | null> {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(
        `SELECT id FROM test_run_report_generations
         WHERE status = 'queued'
         ORDER BY "createdAt" ASC
         FOR UPDATE SKIP LOCKED
         LIMIT 1`,
      );
      const id = rows[0]?.id as string | undefined;
      if (!id) return null;
      const token = randomUUID();
      await manager.query(
        `UPDATE test_run_report_generations
         SET status = 'processing', "claimToken" = $2, "attemptCount" = "attemptCount" + 1, "updatedAt" = now()
         WHERE id = $1`,
        [id, token],
      );
      return id;
    });
  }

  async recoverStale(): Promise<void> {
    await this.generationRepo
      .createQueryBuilder()
      .update(TestRunReportGeneration)
      .set({ status: 'queued', claimToken: null })
      .where(`status = 'processing'`)
      .execute();
  }

  async execute(input: { generationId: string }): Promise<void> {
    const { generationId } = input;
    const generation = await this.generationRepo.findOne({
      where: { id: generationId },
      relations: ['source', 'testRunExecution'],
    });
    if (!generation || generation.status !== 'processing') return;

    try {
      const stillActive = await this.lifecycle.activeGeneration(generation.testRunExecutionId);
      if (stillActive && stillActive.id !== generation.id) {
        await this.generationRepo.update(generation.id, { status: 'superseded', claimToken: null });
        return;
      }

      if (!generation.source.storageKey) {
        await this.failGeneration(generation, 'Missing Allure source archive.');
        return;
      }

      const storage = this.lifecycle.storageForKey(generation.source.storageKey);
      const { buffer } = await storage.getObjectBuffer(generation.source.storageKey);
      const parsed = await parseAllureZip(buffer);

      if (!parsed.hasAllureResults) {
        await this.generationRepo.update(generation.id, {
          status: 'unavailable',
          errorSummary: sanitizeDiagnostic('This build has no Allure result files.'),
          publishedAt: new Date(),
          claimToken: null,
        });
        return;
      }

      const items = await this.itemRepo.find({ where: { testRunExecutionId: generation.testRunExecutionId } });
      const containerFixtures = this.buildContainerFixtures(parsed.containers);

      const scenarioRows: Partial<TestRunReportScenario>[] = [];
      for (const scenario of parsed.scenarios) {
        const match = matchScenarioToItems(scenario, items);
        const fixtures = containerFixtures.get(scenario.uuid) ?? { setup: [], teardown: [] };
        scenarioRows.push({
          generationId: generation.id,
          allureUuid: scenario.uuid,
          historyId: scenario.historyId,
          allureTestCaseId: scenario.testCaseId,
          fullName: scenario.fullName,
          name: scenario.name,
          originalStatus: scenario.status,
          statusDetails: scenario.statusDetails,
          start: scenario.start != null ? String(scenario.start) : null,
          stop: scenario.stop != null ? String(scenario.stop) : null,
          labels: scenario.labels,
          links: scenario.links,
          parameters: scenario.parameters,
          description: scenario.description,
          steps: scenario.steps as unknown as Record<string, unknown>[],
          fixtures,
          testRunItemId: match.testRunItemId,
          mappingState: match.mappingState,
          isLatestAttempt: false,
          attemptOrder: 0,
          flags: scenario.flags,
        });
      }

      const latestUuids = computeLatestAttempts(
        scenarioRows.map((r) => ({
          historyId: r.historyId ?? null,
          uuid: r.allureUuid!,
          start: r.start != null ? Number(r.start) : null,
        })),
      );
      for (const row of scenarioRows) {
        row.isLatestAttempt = latestUuids.has(row.allureUuid!);
      }

      const historyGroups = new Map<string, Partial<TestRunReportScenario>[]>();
      for (const row of scenarioRows) {
        const key = row.historyId ?? row.allureUuid!;
        const group = historyGroups.get(key) ?? [];
        group.push(row);
        historyGroups.set(key, group);
      }
      for (const group of historyGroups.values()) {
        group.sort((a, b) => (Number(b.start ?? 0) - Number(a.start ?? 0)));
        group.forEach((row, idx) => {
          row.attemptOrder = idx;
        });
      }

      await this.dataSource.transaction(async (manager) => {
        const check = await manager.findOne(TestRunReportGeneration, { where: { id: generation.id } });
        if (!check || check.status !== 'processing') return;

        const active = await this.lifecycle.activeGeneration(generation.testRunExecutionId);
        if (active && active.id !== generation.id) {
          await manager.update(TestRunReportGeneration, { id: generation.id }, { status: 'superseded', claimToken: null });
          return;
        }

        await manager.delete(TestRunReportScenario, { generationId: generation.id });
        await manager.delete(TestRunReportAttachment, { generationId: generation.id });

        for (let index = 0; index < scenarioRows.length; index += SAVE_CHUNK) {
          await manager.save(TestRunReportScenario, scenarioRows.slice(index, index + SAVE_CHUNK));
        }

        const attachmentRows: Partial<TestRunReportAttachment>[] = [];
        for (const scenario of parsed.scenarios) {
          await this.collectAttachmentRefs(parsed, scenario, generation.id, attachmentRows, storage);
        }
        for (let index = 0; index < attachmentRows.length; index += SAVE_CHUNK) {
          const chunk = attachmentRows.slice(index, index + SAVE_CHUNK);
          for (const row of chunk) {
            const zipPath = row.zipSourcePath!;
            const entry = parsed.zipEntries.get(zipPath) ?? [...parsed.zipEntries.entries()].find(([k]) => k.endsWith(zipPath))?.[1];
            if (entry) {
              const buffer = await entry.async('nodebuffer');
              row.size = buffer.length;
              await storage.upload(buffer, row.storageKey!, row.mediaType ?? 'application/octet-stream');
            }
          }
          await manager.save(TestRunReportAttachment, chunk);
        }

        await manager.update(TestRunReportGeneration, { id: generation.id }, {
          status: 'ready',
          publishedAt: new Date(),
          claimToken: null,
          environment: parsed.environment,
          executor: parsed.executor,
          overviewCache: { ...emptyStatusCounts() },
          errorSummary: null,
        });
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Report generation failed';
      await this.failGeneration(generation, message);
    }
  }

  private async failGeneration(generation: TestRunReportGeneration, message: string): Promise<void> {
    const nextAttempt = generation.attemptCount + 1;
    if (nextAttempt >= MAX_GENERATION_ATTEMPTS) {
      await this.generationRepo.update(generation.id, {
        status: 'failed',
        errorSummary: sanitizeDiagnostic(message),
        claimToken: null,
      });
      return;
    }
    await this.generationRepo.update(generation.id, {
      status: 'queued',
      claimToken: null,
      errorSummary: sanitizeDiagnostic(message),
    });
  }

  private buildContainerFixtures(containers: ParsedAllureContainer[]) {
    const childToContainer = new Map<string, ParsedAllureContainer>();
    for (const container of containers) {
      for (const child of container.children) {
        childToContainer.set(child, container);
      }
    }
    const out = new Map<string, { setup: ParsedAllureStep[]; teardown: ParsedAllureStep[] }>();
    for (const [child, container] of childToContainer) {
      out.set(child, { setup: container.befores, teardown: container.afters });
    }
    return out;
  }

  private async collectAttachmentRefs(
    parsed: Awaited<ReturnType<typeof parseAllureZip>>,
    scenario: ParsedAllureScenario,
    generationId: string,
    rows: Partial<TestRunReportAttachment>[],
    storage: StorageService,
  ): Promise<void> {
    const visitSteps = (steps: ParsedAllureStep[], path: string[]) => {
      for (const step of steps) {
        const nextPath = [...path, step.name];
        for (const att of step.attachments) {
          rows.push(this.attachmentRow(parsed, scenario.uuid, att.source, att.name, att.type, nextPath.join('\0'), null, generationId, storage));
        }
        visitSteps(step.steps, nextPath);
      }
    };
    visitSteps(scenario.steps, []);
    for (const att of scenario.attachments) {
      rows.push(this.attachmentRow(parsed, scenario.uuid, att.source, att.name, att.type, null, null, generationId, storage));
    }
    for (const container of parsed.containers) {
      if (!container.children.includes(scenario.uuid)) continue;
      const visitFixture = (steps: ParsedAllureStep[], fixtureKind: 'setup' | 'teardown', path: string[]) => {
        for (const step of steps) {
          const nextPath = [...path, step.name];
          for (const att of step.attachments) {
            rows.push(this.attachmentRow(parsed, scenario.uuid, att.source, att.name, att.type, nextPath.join('\0'), fixtureKind, generationId, storage));
          }
          visitFixture(step.steps, fixtureKind, nextPath);
        }
      };
      visitFixture(container.befores, 'setup', []);
      visitFixture(container.afters, 'teardown', []);
    }
  }

  private attachmentRow(
    parsed: Awaited<ReturnType<typeof parseAllureZip>>,
    scenarioUuid: string,
    source: string,
    displayName: string,
    mediaType: string,
    stepPath: string | null,
    fixtureKind: string | null,
    generationId: string,
    storage: StorageService,
  ): Partial<TestRunReportAttachment> {
    const zipPath = this.resolveZipPath(parsed.zipEntries, source);
    const storageKey = `test-run-reports/${generationId}/files/${createHash('sha256').update(`${scenarioUuid}\0${fixtureKind ?? ''}\0${stepPath ?? ''}\0${zipPath}`).digest('hex')}`;
    return {
      generationId,
      scenarioUuid,
      stepPath,
      fixtureKind,
      zipSourcePath: zipPath,
      displayName,
      mediaType,
      size: null,
      storageKey,
    };
  }

  private resolveZipPath(entries: Map<string, { async(type: 'nodebuffer'): Promise<Buffer> }>, source: string): string {
    if (entries.has(source)) return source;
    const match = [...entries.keys()].find((k) => k.endsWith(`/${source}`) || k.endsWith(source));
    if (!match) return source;
    return match;
  }
}
