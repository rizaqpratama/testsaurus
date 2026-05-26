import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PromptTemplatesService } from '../prompt-templates/prompt-templates.service';
import { PROMPT_VERSION } from '../ai-chat/prompt-skills';
import { WorkflowRegistryService } from './workflow-registry.service';
import { WorkflowMetadataService } from './workflow-metadata.service';
import { WorkflowRun } from './entities/workflow-run.entity';
import { WorkflowRunEventEntity } from './entities/workflow-run-event.entity';
import { WorkflowRunNodeExecution } from './entities/workflow-run-node-execution.entity';
import { ResolvedPromptSnapshot, WorkflowRunEvent, WorkflowRunRequest, WorkflowRunResult } from './types/workflow.types';
import { AiResponseGuardrailService, GuardrailEventPayload } from '../common/services/ai-response-guardrail.service';
import { WorkflowHandlerRegistryService } from './workflow-handler-registry.service';
import { PersistNodeExecutionInput, WorkflowEventInput } from './workflow-execution-context';

@Injectable()
export class WorkflowRunService {
  constructor(
    private readonly promptTemplates: PromptTemplatesService,
    private readonly registry: WorkflowRegistryService,
    private readonly handlerRegistry: WorkflowHandlerRegistryService,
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
    const handler = this.handlerRegistry.get(req.workflowType);
    const handlerOutput = await handler.execute({
      runId,
      projectId: req.projectId,
      actorUserId: req.actorUserId,
      entrypoint: req.entrypoint,
      input: parsedInput as Record<string, unknown>,
      promptSnapshot,
      emitEvent: (event) => this.emitWorkflowEvent(runId, event),
      persistNodeExecution: (entry) => this.persistNodeExecution(runId, promptSnapshot, entry),
    });
    const validatedOutput = def.outputSchema.parse(handlerOutput);
    return { ...(validatedOutput as Record<string, unknown>), promptSnapshot };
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

  private async emitWorkflowEvent(runId: number, event: WorkflowEventInput): Promise<void> {
    await this.persistEvent({
      type: event.type,
      runId,
      timestamp: new Date().toISOString(),
      nodeKey: event.nodeKey,
      payload: event.payload,
    });
  }

  private async persistNodeExecution(
    runId: number,
    promptSnapshot: ResolvedPromptSnapshot[],
    entry: PersistNodeExecutionInput,
  ): Promise<void> {
    await this.nodeExecRepo.save(this.nodeExecRepo.create({
      runId,
      nodeKey: entry.nodeKey,
      promptTemplateKey: entry.promptTemplateKey,
      promptVersionLabel: PROMPT_VERSION,
      resolvedPromptText: promptSnapshot.find((s) => s.nodeKey === entry.nodeKey)?.resolvedText ?? null,
      input: entry.input,
      output: entry.output,
      latencyMs: Date.now() - entry.startedAt,
      outcome: entry.outcome ?? 'completed',
    }));
  }
}
