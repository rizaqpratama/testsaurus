import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiGenerationService } from '../ai-generation/ai-generation.service';
import { JiraService } from '../jira/jira.service';
import { PromptTemplatesService } from '../prompt-templates/prompt-templates.service';
import { PROMPT_VERSION } from '../ai-chat/prompt-skills';
import { WorkflowRegistryService } from './workflow-registry.service';
import { WorkflowMetadataService } from './workflow-metadata.service';
import { WorkflowRun } from './entities/workflow-run.entity';
import { WorkflowRunEventEntity } from './entities/workflow-run-event.entity';
import { WorkflowRunNodeExecution } from './entities/workflow-run-node-execution.entity';
import { ResolvedPromptSnapshot, WorkflowRunEvent, WorkflowRunRequest, WorkflowRunResult } from './types/workflow.types';
import { AiResponseGuardrailService, GuardrailEventPayload } from '../common/services/ai-response-guardrail.service';

@Injectable()
export class WorkflowRunService {
  constructor(
    private readonly aiGeneration: AiGenerationService,
    private readonly jiraService: JiraService,
    private readonly promptTemplates: PromptTemplatesService,
    private readonly registry: WorkflowRegistryService,
    private readonly workflowMetadata: WorkflowMetadataService,
    private readonly guardrails: AiResponseGuardrailService,
    @InjectRepository(WorkflowRun)
    private readonly runRepo: Repository<WorkflowRun>,
    @InjectRepository(WorkflowRunEventEntity)
    private readonly eventRepo: Repository<WorkflowRunEventEntity>,
    @InjectRepository(WorkflowRunNodeExecution)
    private readonly nodeExecRepo: Repository<WorkflowRunNodeExecution>,
  ) {}

  async run<TInput = Record<string, unknown>, TResult = Record<string, unknown>>(
    req: WorkflowRunRequest<TInput>,
  ): Promise<WorkflowRunResult<TResult>> {
    if (req.idempotencyKey) {
      const existing = await this.runRepo.findOne({
        where: {
          workflowType: req.workflowType,
          entrypoint: req.entrypoint,
          idempotencyKey: req.idempotencyKey,
          actorUserId: req.actorUserId,
        },
      });
      if (existing?.status === 'completed' && existing.result) {
        return {
          runId: existing.id,
          workflowType: req.workflowType,
          status: 'completed',
          result: existing.result as TResult,
        };
      }
    }

    const run = await this.runRepo.save(this.runRepo.create({
      workflowType: req.workflowType,
      entrypoint: req.entrypoint,
      actorUserId: req.actorUserId,
      projectId: req.projectId,
      sessionId: req.sessionId ?? null,
      idempotencyKey: req.idempotencyKey ?? null,
      status: 'running',
      input: (req.input as Record<string, unknown>) ?? {},
    }));

    await this.persistEvent({ type: 'status', runId: run.id, timestamp: new Date().toISOString(), payload: { status: 'running' } });

    try {
      const result = await this.executeWorkflow(run.id, req);
      const guarded = this.applyFinalPolicyToResult(result as Record<string, unknown>, req.workflowType);
      for (const guardrail of guarded.events) {
        await this.persistEvent({
          type: 'guardrail',
          runId: run.id,
          timestamp: new Date().toISOString(),
          payload: guardrail as unknown as Record<string, unknown>,
        });
      }
      await this.runRepo.update(run.id, { status: 'completed', result: guarded.result });
      await this.persistEvent({ type: 'result', runId: run.id, timestamp: new Date().toISOString(), payload: guarded.result });
      return { runId: run.id, workflowType: req.workflowType, status: 'completed', result: guarded.result as unknown as TResult };
    } catch (error: any) {
      await this.runRepo.update(run.id, { status: 'failed', error: error?.message ?? 'Workflow failed' });
      await this.persistEvent({
        type: 'error',
        runId: run.id,
        timestamp: new Date().toISOString(),
        payload: { message: error?.message ?? 'Workflow failed' },
      });
      return { runId: run.id, workflowType: req.workflowType, status: 'failed', error: error?.message ?? 'Workflow failed' };
    }
  }

  async *stream<TInput = Record<string, unknown>, TResult = Record<string, unknown>>(
    req: WorkflowRunRequest<TInput>,
  ): AsyncGenerator<WorkflowRunEvent | WorkflowRunResult<TResult>> {
    const result = await this.run<TInput, TResult>(req);
    yield { type: 'status', runId: result.runId, timestamp: new Date().toISOString(), payload: { status: result.status } };
    if (result.status === 'failed') {
      yield { type: 'error', runId: result.runId, timestamp: new Date().toISOString(), payload: { message: result.error ?? 'Workflow failed' } };
    } else {
      yield { type: 'result', runId: result.runId, timestamp: new Date().toISOString(), payload: { result: result.result as Record<string, unknown> } };
    }
    yield result;
  }

  async getRun(runId: number): Promise<WorkflowRun> {
    const run = await this.runRepo.findOne({ where: { id: runId } });
    if (!run) throw new NotFoundException(`Workflow run ${runId} not found`);
    return run;
  }

  async getRunReplayMetadata(runId: number) {
    const run = await this.getRun(runId);
    const [events, nodeExecutions] = await Promise.all([
      this.eventRepo.find({ where: { runId }, order: { createdAt: 'ASC' } }),
      this.nodeExecRepo.find({ where: { runId }, order: { createdAt: 'ASC' } }),
    ]);
    return { run, events, nodeExecutions };
  }

  private async executeWorkflow<TInput>(runId: number, req: WorkflowRunRequest<TInput>): Promise<Record<string, unknown>> {
    const def = this.registry.getDefinition(req.workflowType);
    const metadata = await this.workflowMetadata.getWorkflowMetadata(req.workflowType);
    const entrypoints = metadata?.entrypoints?.length ? metadata.entrypoints : def.entrypoints;
    const defaultPromptBlocks = metadata?.defaultPromptBlocks?.length ? metadata.defaultPromptBlocks : def.defaultPromptBlocks;
    const nodePromptBindings = Object.keys(metadata?.nodePromptBindings ?? {}).length
      ? metadata!.nodePromptBindings
      : def.nodePromptBindings;

    if (!entrypoints.includes(req.entrypoint)) {
      throw new BadRequestException(`Entrypoint "${req.entrypoint}" is not allowed for workflow "${req.workflowType}"`);
    }
    const parsedInput = def.inputSchema.parse((req.input as Record<string, unknown>) ?? {});
    const promptSnapshot = await this.resolvePromptSnapshot(defaultPromptBlocks, nodePromptBindings, parsedInput as Record<string, unknown>);

    const input = parsedInput as Record<string, unknown>;
    if (req.workflowType === 'test_case_generation') {
      const startedAt = Date.now();
      const output = await this.aiGeneration.generateFromAC({
        projectId: req.projectId,
        userId: req.actorUserId,
        acText: String(input.acText ?? input.prompt ?? ''),
        ticketRef: typeof input.ticketRef === 'string' ? input.ticketRef : undefined,
        profileId: typeof input.profileId === 'number' ? input.profileId : undefined,
        folderId: typeof input.folderId === 'number' ? input.folderId : undefined,
        modelCardId: typeof input.modelCardId === 'number' ? input.modelCardId : undefined,
      });

      await this.nodeExecRepo.save(this.nodeExecRepo.create({
        runId,
        nodeKey: 'generate',
        promptTemplateKey: 'generation',
        promptVersionLabel: PROMPT_VERSION,
        resolvedPromptText: promptSnapshot.find((s) => s.nodeKey === 'generate')?.resolvedText ?? null,
        input,
        output: output as unknown as Record<string, unknown>,
        latencyMs: Date.now() - startedAt,
        outcome: 'completed',
      }));

      const validatedOutput = def.outputSchema.parse(output);
      return { ...(validatedOutput as Record<string, unknown>), promptSnapshot };
    }

    if (req.workflowType === 'jira_generation') {
      const quality = await this.evaluateJiraGenerationQuality(
        String(input.ticketId),
        (typeof input.jiraCreds === 'object' && input.jiraCreds !== null)
          ? (input.jiraCreds as { token: string; baseUrl: string; userEmail?: string })
          : undefined,
      );
      await this.persistEvent({
        type: 'guardrail',
        runId,
        timestamp: new Date().toISOString(),
        payload: {
          gate: 'jira_quality',
          action: quality.readiness === 'NOT_READY' || quality.generationMode === 'BLOCKED' ? 'block' : 'allow',
          reason: `Jira quality readiness=${quality.readiness} mode=${quality.generationMode}`,
          details: quality,
        },
      });
      if (quality.readiness === 'NOT_READY' || quality.generationMode === 'BLOCKED') {
        const questions = quality.recommendedClarifyingQuestions.length
          ? ` Clarifying questions: ${quality.recommendedClarifyingQuestions.join(' | ')}`
          : '';
        throw new BadRequestException(`Jira quality gate blocked generation for ${input.ticketId}.${questions}`);
      }

      const startedAt = Date.now();
      const output = await this.aiGeneration.generateFromJira({
        projectId: req.projectId,
        userId: req.actorUserId,
        ticketId: String(input.ticketId),
        profileId: typeof input.profileId === 'number' ? input.profileId : undefined,
        modelCardId: typeof input.modelCardId === 'number' ? input.modelCardId : undefined,
        jiraCreds: (typeof input.jiraCreds === 'object' && input.jiraCreds !== null)
          ? (input.jiraCreds as { token: string; baseUrl: string; userEmail?: string })
          : undefined,
      });

      await this.nodeExecRepo.save(this.nodeExecRepo.create({
        runId,
        nodeKey: 'generate',
        promptTemplateKey: 'generation',
        promptVersionLabel: PROMPT_VERSION,
        resolvedPromptText: promptSnapshot.find((s) => s.nodeKey === 'generate')?.resolvedText ?? null,
        input,
        output: output as unknown as Record<string, unknown>,
        latencyMs: Date.now() - startedAt,
        outcome: 'completed',
      }));

      const validatedOutput = def.outputSchema.parse(output);
      return { ...(validatedOutput as Record<string, unknown>), promptSnapshot };
    }

    if (req.workflowType === 'coverage_analysis') {
      const startedAt = Date.now();
      const scope = String(input.scope ?? 'project');
      const query = String(input.query ?? '');
      const folderId = typeof input.folderId === 'number' ? input.folderId : null;
      const tagIds = Array.isArray(input.tagIds) ? input.tagIds.filter((v): v is number => typeof v === 'number') : [];

      const baseWhere: string[] = ['tc."projectId" = $1', 'tc."isEmbedded" = false', `tc."status" = 'active'`];
      const params: unknown[] = [req.projectId];
      if (scope === 'folder' && folderId) {
        params.push(folderId);
        baseWhere.push(`tc."folderId" = $${params.length}`);
      }
      if (scope === 'tag' && tagIds.length > 0) {
        params.push(tagIds);
        baseWhere.push(
          `EXISTS (
            SELECT 1 FROM test_case_tags_tag tct
            WHERE tct."testCaseId" = tc."id"
              AND tct."tagId" = ANY($${params.length}::int[])
          )`,
        );
      }
      const whereSql = baseWhere.join(' AND ');

      const [totals] = await this.runRepo.manager.query(
        `SELECT
          COUNT(*)::int AS active,
          COUNT(*) FILTER (WHERE tc."automationTestCoverage" IN ('auto', 'modified'))::int AS covered
        FROM test_cases tc
        WHERE ${whereSql}`,
        params,
      );
      const active = Number(totals?.active ?? 0);
      const covered = Number(totals?.covered ?? 0);
      const uncovered = Math.max(0, active - covered);
      const coveragePercent = active > 0 ? Number(((covered / active) * 100).toFixed(2)) : 0;

      const refs = await this.runRepo.manager.query(
        `SELECT tc."id", tc."refId", tc."title"
         FROM test_cases tc
         WHERE ${whereSql}
           AND (tc."title" ILIKE $${params.length + 1} OR tc."content" ILIKE $${params.length + 1})
         ORDER BY tc."updatedAt" DESC
         LIMIT 10`,
        [...params, `%${query}%`],
      );

      const output = {
        summary: `Coverage for ${scope} scope is ${coveragePercent}% (${covered}/${active})`,
        totals: { active, covered, uncovered, coveragePercent },
        gaps: [
          {
            type: 'coverage',
            label: 'Uncovered active test cases',
            count: uncovered,
            recommendation: uncovered > 0
              ? 'Prioritize converting high-value manual cases to automated/modified coverage.'
              : 'Coverage target met for current active scope.',
          },
        ],
        references: (refs ?? []).map((r: any) => ({
          id: Number(r.id),
          refId: String(r.refId ?? `TC-${r.id}`),
          title: String(r.title ?? ''),
        })),
      };

      await this.nodeExecRepo.save(this.nodeExecRepo.create({
        runId,
        nodeKey: 'analyze',
        promptTemplateKey: 'knowledge',
        promptVersionLabel: PROMPT_VERSION,
        resolvedPromptText: promptSnapshot.find((s) => s.nodeKey === 'analyze')?.resolvedText ?? null,
        input,
        output,
        latencyMs: Date.now() - startedAt,
        outcome: 'completed',
      }));

      const validatedOutput = def.outputSchema.parse(output);
      return { ...(validatedOutput as Record<string, unknown>), promptSnapshot };
    }

    if (req.workflowType === 'automation_task') {
      const startedAt = Date.now();
      const goal = String(input.goal ?? '');
      const constraints = Array.isArray(input.constraints) ? input.constraints.map((c) => String(c)) : [];
      const output = {
        taskType: 'draft_plan' as const,
        plan: [
          { title: 'Clarify desired outcome', action: `Refine objective: ${goal}`, risk: 'low' as const },
          { title: 'Assess impacted artifacts', action: 'Identify affected test cases, folders, and integrations.', risk: 'medium' as const },
          { title: 'Create execution checklist', action: 'Draft ordered actions and rollback checkpoints for approval.', risk: 'medium' as const },
          { title: 'Await explicit confirmation', action: 'Do not execute side effects until user confirmation is provided.', risk: 'high' as const },
        ],
        requiresConfirmation: true as const,
        safetyNotes: [
          'This workflow is plan-only in M1 and executes no side effects.',
          ...(constraints.length ? [`User constraints: ${constraints.join('; ')}`] : []),
        ],
      };

      await this.persistEvent({
        type: 'guardrail',
        runId,
        timestamp: new Date().toISOString(),
        payload: {
          gate: 'side_effect_confirmation',
          action: 'confirm_required',
          reason: 'automation_task is side_effect risk profile',
          details: { requiresConfirmation: true },
        },
      });

      await this.nodeExecRepo.save(this.nodeExecRepo.create({
        runId,
        nodeKey: 'run',
        promptTemplateKey: 'core',
        promptVersionLabel: PROMPT_VERSION,
        resolvedPromptText: promptSnapshot.find((s) => s.nodeKey === 'run')?.resolvedText ?? null,
        input,
        output,
        latencyMs: Date.now() - startedAt,
        outcome: 'completed',
      }));

      const validatedOutput = def.outputSchema.parse(output);
      return { ...(validatedOutput as Record<string, unknown>), promptSnapshot };
    }

    return { ok: true, promptSnapshot };
  }

  private async resolvePromptSnapshot(
    blocks: string[],
    bindings: Record<string, string>,
    input: Record<string, unknown>,
  ): Promise<ResolvedPromptSnapshot[]> {
    const active = await this.promptTemplates.getActiveBlocks();
    const list: ResolvedPromptSnapshot[] = [];
    const inherited = ['base', 'core']
      .map((k) => active?.[k])
      .filter((v): v is string => typeof v === 'string' && v.length > 0)
      .join('\n\n');
    const workflowScoped = blocks
      .filter((k) => k !== 'base' && k !== 'core')
      .map((k) => active?.[k])
      .filter((v): v is string => typeof v === 'string' && v.length > 0)
      .join('\n\n');
    const vars: Record<string, string> = {};
    for (const [k, v] of Object.entries(input)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        vars[k] = String(v);
      }
    }

    for (const [nodeKey, templateKey] of Object.entries(bindings)) {
      const nodeTemplate = active?.[templateKey] ?? '';
      const combined = [nodeTemplate, inherited, workflowScoped].filter(Boolean).join('\n\n');
      list.push({
        nodeKey,
        templateKey,
        promptVersionLabel: PROMPT_VERSION,
        resolvedText: this.interpolatePrompt(combined, vars),
      });
    }

    return list;
  }

  private interpolatePrompt(text: string, vars: Record<string, string>): string {
    return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) => {
      return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : full;
    });
  }

  private applyFinalPolicyToResult(result: Record<string, unknown>, workflowType: string): { result: Record<string, unknown>; events: GuardrailEventPayload[] } {
    const events: GuardrailEventPayload[] = [];
    const walk = (value: unknown): unknown => {
      if (typeof value === 'string') {
        const processed = this.guardrails.processText(value);
        events.push(...processed.events);
        return processed.text;
      }
      if (Array.isArray(value)) return value.map((v) => walk(v));
      if (value && typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = walk(v);
        return out;
      }
      return value;
    };

    const sanitized = walk(result) as Record<string, unknown>;
    if (workflowType === 'automation_task') {
      events.push({
        gate: 'side_effect_confirmation',
        action: 'confirm_required',
        reason: 'Side-effect workflow requires explicit confirmation before execution.',
      });
    }
    return { result: sanitized, events };
  }

  private async persistEvent(event: WorkflowRunEvent): Promise<void> {
    await this.eventRepo.save(this.eventRepo.create({
      runId: event.runId,
      type: event.type,
      nodeKey: event.nodeKey ?? null,
      payload: event.payload,
    }));
  }

  private async evaluateJiraGenerationQuality(
    ticketId: string,
    jiraCreds?: { token: string; baseUrl: string; userEmail?: string },
  ): Promise<{
    ticketId: string;
    readiness: 'READY_FOR_TEST_GENERATION' | 'PARTIAL_GENERATION_ONLY' | 'NOT_READY';
    generationMode: 'FULL' | 'HAPPY_PATH_ONLY' | 'SKELETON_ONLY' | 'BLOCKED';
    recommendedClarifyingQuestions: string[];
  }> {
    const { parent, subTasks } = await this.jiraService.getTicketWithSubtasks(ticketId, jiraCreds);
    const parentAc = (parent.acceptanceCriteria ?? '').trim();
    const hasParentAc = parentAc.length > 0;
    const subTaskAcCount = subTasks.filter((st) => (st.acceptanceCriteria ?? '').trim().length > 0).length;
    const summaryLength = (parent.summary ?? '').trim().length;

    const questions: string[] = [];
    if (!hasParentAc) {
      questions.push('Add explicit acceptance criteria to the parent ticket.');
    }
    if (summaryLength < 12) {
      questions.push('Provide a clearer ticket summary with expected behavior.');
    }
    if (subTasks.length > 0 && subTaskAcCount === 0) {
      questions.push('Add acceptance criteria to at least one sub-task or consolidate into the parent AC.');
    }

    if (!hasParentAc && subTaskAcCount === 0) {
      return {
        ticketId: parent.id,
        readiness: 'NOT_READY',
        generationMode: 'BLOCKED',
        recommendedClarifyingQuestions: questions,
      };
    }

    if (!hasParentAc || summaryLength < 12) {
      return {
        ticketId: parent.id,
        readiness: 'PARTIAL_GENERATION_ONLY',
        generationMode: 'HAPPY_PATH_ONLY',
        recommendedClarifyingQuestions: questions,
      };
    }

    return {
      ticketId: parent.id,
      readiness: 'READY_FOR_TEST_GENERATION',
      generationMode: 'FULL',
      recommendedClarifyingQuestions: questions,
    };
  }
}
