import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHash } from 'node:crypto';
import {
  redactRepairText,
  type AutomationRepairFailureSnapshot,
  type RepairContext,
  type RepairDecisionContext,
  type RepairExpectationSource,
  type RepairHistoryComparison,
} from '@testsaurus/shared';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { ProductKnowledgeService } from '../product-knowledge/product-knowledge.service';
import { UsersService } from '../users/users.service';
import { Scope } from '../common/scopes';
import { AutomationRepairExpectation } from './automation-repair-review.entity';
import { RepairContextDto } from './dto/automation-repair-review.dto';

export const repairHash = (value: unknown) =>
  createHash('sha256')
    .update(typeof value === 'string' ? value : JSON.stringify(value))
    .digest('hex');
export function caseExpectationContent(f: AutomationRepairFailureSnapshot) {
  return JSON.stringify({
    title: f.title,
    background: f.background,
    steps: f.steps,
    outlineIndex: f.outlineIndex,
  });
}

/** Include readable Gherkin so exact citations preserve literal quotes rather than JSON escapes. */
export function caseExpectationSourceContent(
  f: AutomationRepairFailureSnapshot,
) {
  const steps = Array.isArray(f.steps)
    ? f.steps
        .map((step) =>
          typeof step === 'string'
            ? step
            : step && typeof step === 'object' && typeof step.text === 'string'
              ? step.text
              : JSON.stringify(step),
        )
        .join('\n')
    : typeof f.steps === 'string'
      ? f.steps
      : JSON.stringify(f.steps);
  return `Scenario: ${f.title}\n${f.background ?? ''}\n${steps ?? ''}\nFrozen snapshot metadata:\n${caseExpectationContent(f)}`;
}

/** Excerpts are visible, and omitted expectation text cannot silently authorize repair. */
export function boundRepairSources(
  manifest: RepairDecisionContext,
): RepairDecisionContext {
  let remaining = 300000;
  const notices: string[] = [];
  const sources: RepairExpectationSource[] = [];
  const seen = new Set<string>();
  for (const source of manifest.sources) {
    if (seen.has(source.id)) continue;
    seen.add(source.id);
    const limit = Math.min(remaining, source.kind === 'case' ? 24000 : 20000);
    const content = source.content.slice(0, Math.max(0, limit));
    remaining -= content.length;
    if (!content.trim()) {
      notices.push(
        `Expectation source ${source.id} was omitted from the bounded evidence budget; narrow the case selection or provide a focused reference.`,
      );
      continue;
    }
    const truncated =
      Boolean(source.truncated) || content.length < source.content.length;
    if (truncated)
      notices.push(
        `Expectation source ${source.id} is truncated; QA must confirm the applicable intent before automatic repair.`,
      );
    sources.push({ ...source, content, truncated });
  }
  return {
    ...manifest,
    sources,
    limitations: [...new Set([...manifest.limitations, ...notices])],
  };
}

@Injectable()
export class AutomationRepairContextService {
  constructor(
    private readonly db: DataSource,
    private readonly knowledge: ProductKnowledgeService,
    private readonly users: UsersService,
  ) {}
  async get(runId: number) {
    const run = await this.db
      .getRepository(TestRun)
      .findOne({
        where: { id: runId },
        relations: [
          'project',
          'automationConfig',
          'automationConfig.workflow',
          'testSuiteWorkflow',
        ],
      });
    if (!run) throw new NotFoundException('Test run not found');
    const workflow = run.automationConfig?.workflow ?? run.testSuiteWorkflow;
    const repository =
      run.project?.githubRepoOwner && workflow?.githubRepoName
        ? `${run.project.githubRepoOwner}/${workflow.githubRepoName}`
        : undefined;
    return {
      context: run.repairContext,
      limitations: await this.check(
        run.repairContext,
        run.projectId,
        repository,
      ),
    };
  }
  async save(
    runId: number,
    dto: RepairContextDto,
    user: { id: number; isSuperAdmin?: boolean },
    keyScopes?: string[],
  ) {
    const repo = this.db.getRepository(TestRun);
    const run = await repo.findOne({
      where: { id: runId },
      relations: [
        'project',
        'automationConfig',
        'automationConfig.workflow',
        'testSuiteWorkflow',
      ],
    });
    if (!run) throw new NotFoundException('Test run not found');
    if (dto.documentIds.length) {
      const readable = [Scope.READ_PRODUCT_KNOWLEDGE, Scope.READ_TEST_CASES];
      const roles = await this.users.getUserProjectRoles(
        user.id,
        run.projectId,
      );
      if (
        (!user.isSuperAdmin &&
          !roles.some((r) =>
            r.scopes?.some((s) => readable.includes(s as Scope)),
          )) ||
        (keyScopes && !keyScopes.some((s) => readable.includes(s as Scope)))
      )
        throw new ForbiddenException(
          'Product Knowledge read access is required',
        );
    }
    const sources: RepairExpectationSource[] = [];
    for (const id of dto.documentIds) {
      const doc = await this.knowledge.findOne(id);
      if (doc.projectId !== run.projectId)
        throw new ForbiddenException(
          'Expectation document belongs to another project',
        );
      const raw = (await this.knowledge.getContent(id)).content;
      if (!doc.indexedAt || !raw.trim())
        throw new BadRequestException(
          'Index the selected expectation document before saving repair context',
        );
      sources.push({
        id: `document:${id}`,
        kind: 'document',
        documentId: id,
        itemIds: [],
        title: redactRepairText(doc.name, 200),
        content: redactRepairText(raw, 20000),
        contentHash: repairHash(raw),
        recordedAt: doc.indexedAt.toISOString(),
        sourceUrl: doc.sourceUrl ? redactRepairText(doc.sourceUrl, 2000) : null,
        truncated: raw.length > 20000,
      });
    }
    const workflow = run.automationConfig?.workflow ?? run.testSuiteWorkflow;
    const repository =
      run.project?.githubRepoOwner && workflow?.githubRepoName
        ? `${run.project.githubRepoOwner}/${workflow.githubRepoName}`
        : null;
    const body = {
      repository,
      label: redactRepairText(dto.label, 200),
      applicability: redactRepairText(dto.applicability, 4000),
      sources,
    };
    const context: RepairContext = {
      ...body,
      revision: repairHash(body),
      savedBy: user.id,
      savedAt: new Date().toISOString(),
    };
    await repo.update(runId, { repairContext: context });
    return { context, limitations: [] };
  }
  async check(
    context: RepairContext | null | undefined,
    projectId: number,
    repository?: string,
  ) {
    const limitations: string[] = [];
    if (
      repository &&
      context?.sources.length &&
      context.repository !== repository
    )
      limitations.push(
        'Repair context belongs to a different or unknown repository; refresh context for this workflow before repairing historical failures.',
      );
    for (const source of context?.sources ?? []) {
      if (!source.documentId) continue;
      try {
        const doc = await this.knowledge.findOne(source.documentId);
        if (
          doc.projectId !== projectId ||
          repairHash((await this.knowledge.getContent(doc.id)).content) !==
            source.contentHash
        )
          limitations.push(
            `Expectation source ${source.id} changed; QA must refresh the run context.`,
          );
      } catch {
        limitations.push(
          `Expectation source ${source.id} is unavailable; QA must refresh the run context.`,
        );
      }
    }
    return limitations;
  }
  async build(
    run: TestRun,
    execution: TestRunExecution,
    failures: AutomationRepairFailureSnapshot[],
    repository: string,
  ): Promise<RepairDecisionContext> {
    const sources: RepairExpectationSource[] = failures.map((f) => {
      const content = caseExpectationSourceContent(f);
      return {
        id: `case:${f.itemId}`,
        kind: 'case',
        itemIds: [f.itemId],
        title: f.refId,
        content,
        contentHash: repairHash(content),
        recordedAt:
          execution.createdAt?.toISOString() ?? new Date().toISOString(),
      };
    });
    sources.push(
      ...(run.repairContext?.sources ?? []).map((s) => ({
        ...s,
        itemIds: failures.map((f) => f.itemId),
      })),
    );
    for (const f of failures) {
      const saved = await this.db
        .getRepository(AutomationRepairExpectation)
        .find({
          where: {
            projectId: run.projectId,
            testRunId: run.id,
            repository,
            refId: f.refId,
            contextRevision: run.repairContext?.revision ?? 'none',
            caseHash: repairHash(caseExpectationContent(f)),
            reusable: true,
          },
          order: { id: 'DESC' },
          take: 5,
        });
      sources.push(...saved.map((s) => ({ ...s.source, itemIds: [f.itemId] })));
    }
    const limitations = await this.check(
      run.repairContext,
      run.projectId,
      repository,
    );
    return boundRepairSources({
      protocolVersion: 2,
      context: run.repairContext ?? null,
      sources,
      comparisons: await this.compare(execution, failures),
      limitations,
    });
  }
  private async compare(
    current: TestRunExecution,
    failures: AutomationRepairFailureSnapshot[],
  ): Promise<RepairHistoryComparison[]> {
    const comparisons: RepairHistoryComparison[] = [];
    const executions = await this.db
      .getRepository(TestRunExecution)
      .createQueryBuilder('execution')
      .where(
        'execution.testRunId = :runId AND execution.executionIndex < :index',
        { runId: current.testRunId, index: current.executionIndex },
      )
      .andWhere('execution.finishedAt IS NOT NULL')
      .andWhere(
        'execution.githubRepoOwner = :owner AND execution.githubRepoName = :name',
        { owner: current.githubRepoOwner, name: current.githubRepoName },
      )
      .orderBy('execution.executionIndex', 'DESC')
      .take(30)
      .getMany();
    const historyIds = executions.map((e) => e.id);

    for (const f of failures) {
      const history = historyIds.length
        ? await this.db
            .getRepository(TestRunItem)
            .createQueryBuilder('item')
            .innerJoinAndSelect('item.execution', 'execution')
            .where('item.testRunId = :runId AND item.tcRefId = :ref', {
              runId: current.testRunId,
              ref: f.refId,
            })
            .andWhere('item.outlineIdx IS NOT DISTINCT FROM :outlineIndex', {
              outlineIndex: f.outlineIndex ?? null,
            })
            .andWhere('execution.executionIndex < :index', {
              index: current.executionIndex,
            })
            .andWhere('execution.finishedAt IS NOT NULL')
            .andWhere('execution.id IN (:...historyIds)', { historyIds })
            .andWhere(
              'execution.githubRepoOwner = :owner AND execution.githubRepoName = :name',
              { owner: current.githubRepoOwner, name: current.githubRepoName },
            )
            .andWhere('item.executionStatus IN (:...statuses)', {
              statuses: ['passed', 'failed', 'error'],
            })
            .orderBy('execution.executionIndex', 'DESC')
            .take(30)
            .getMany()
        : [];
      const describe = (item: TestRunItem) => {
        const old = item.execution;
        const differences: string[] = [];
        const missing = [
          'Product release identity is unavailable',
          'Environment and test-data identity are unavailable',
        ];
        if (!old.commit || !current.commit)
          missing.push('Automation SHA is unavailable');
        else if (old.commit !== current.commit)
          differences.push('Automation SHA changed');
        if (!old.githubWorkflowFile || !current.githubWorkflowFile)
          missing.push('Workflow identity is unavailable');
        if (
          !item.snapshotTitle ||
          (!item.snapshotStepsList && !item.snapshotSteps)
        )
          missing.push('Case expectation snapshot is unavailable');
        if (old.githubWorkflowFile !== current.githubWorkflowFile)
          differences.push('Workflow changed');
        if (old.configurationVersion !== current.configurationVersion)
          differences.push('Configuration version changed');
        if (
          old.configurationVersion == null ||
          current.configurationVersion == null
        )
          missing.push('Configuration version is unavailable');
        if (!old.jobPlanYaml || !current.jobPlanYaml)
          missing.push('Execution plan is unavailable');
        else if (
          repairHash(old.jobPlanYaml) !== repairHash(current.jobPlanYaml)
        )
          differences.push('Execution plan changed');
        const previous = {
          ...f,
          title: item.snapshotTitle ?? '',
          steps: item.snapshotStepsList ?? item.snapshotSteps,
          background: item.snapshotBackground,
          outlineIndex: item.outlineIdx,
        };
        if (
          repairHash(caseExpectationContent(previous)) !==
          repairHash(caseExpectationContent(f))
        )
          differences.push('Case expectations changed');
        // Code changes are the point of the comparison; they do not exclude an otherwise matching automation context.
        const comparable =
          differences.every((d) => d === 'Automation SHA changed') &&
          missing.length === 2;
        return {
          itemId: f.itemId,
          lastPassingExecutionId: old.id,
          lastPassingExecutionIndex: old.executionIndex,
          lastPassingCommit: old.commit,
          comparable,
          differences,
          missing,
        };
      };
      const passes = history.filter((h) => h.executionStatus === 'passed');
      const match =
        passes.map(describe).find((h) => h.comparable) ??
        (passes[0] ? describe(passes[0]) : null);
      comparisons.push(
        match ?? {
          itemId: f.itemId,
          lastPassingExecutionId: null,
          lastPassingCommit: null,
          comparable: false,
          differences: [],
          missing: [
            'No preceding comparable passing result was found',
            'Product release and environment identity are unavailable',
          ],
        },
      );
    }
    return comparisons;
  }
}
