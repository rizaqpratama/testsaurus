import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WorkflowRunService } from './workflow-run.service';
import { WorkflowRegistryService } from './workflow-registry.service';
import { WorkflowHandlerRegistryService } from './workflow-handler-registry.service';
import { TestCaseGenerationWorkflowHandler } from './handlers/test-case-generation.workflow';
import { JiraGenerationWorkflowHandler } from './handlers/jira-generation.workflow';
import { CoverageAnalysisWorkflowHandler } from './handlers/coverage-analysis.workflow';
import { AutomationTaskWorkflowHandler } from './handlers/automation-task.workflow';

const makeRepo = () => ({
  findOne: vi.fn(),
  save: vi.fn(),
  update: vi.fn(),
  create: vi.fn((v) => v),
});

describe('WorkflowRunService', () => {
  const aiGeneration = {
    generateFromAC: vi.fn(),
    generateFromJira: vi.fn(),
  } as any;
  const jiraService = {
    getTicketWithSubtasks: vi.fn(),
  } as any;
  const promptTemplates = {
    getActiveBlocks: vi.fn(),
  } as any;
  const registry = new WorkflowRegistryService();
  const dataSource = { query: vi.fn() } as any;
  const handlerRegistry = new WorkflowHandlerRegistryService(
    new TestCaseGenerationWorkflowHandler(aiGeneration),
    new JiraGenerationWorkflowHandler(aiGeneration, jiraService),
    new CoverageAnalysisWorkflowHandler(dataSource),
    new AutomationTaskWorkflowHandler(),
  );
  const workflowMetadata = {
    getWorkflowMetadata: vi.fn(),
  } as any;
  const guardrails = {
    processText: vi.fn((text: string) => ({ text, blocked: false, events: [] })),
  } as any;

  const runRepo = makeRepo();
  const eventRepo = makeRepo();
  const nodeExecRepo = makeRepo();

  const service = new WorkflowRunService(
    promptTemplates,
    registry,
    handlerRegistry,
    workflowMetadata,
    guardrails,
    runRepo as any,
    eventRepo as any,
    nodeExecRepo as any,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    runRepo.findOne.mockResolvedValue(null);
    runRepo.save.mockImplementation(async (v: any) => ({ id: 1, ...v }));
    runRepo.update.mockResolvedValue(undefined);
    eventRepo.save.mockResolvedValue(undefined);
    nodeExecRepo.save.mockResolvedValue(undefined);
    dataSource.query.mockResolvedValue([]);
    promptTemplates.getActiveBlocks.mockResolvedValue({
      base: 'base',
      core: 'core',
      generation: 'gen',
      knowledge: 'know',
      editing: 'edit',
    });
    workflowMetadata.getWorkflowMetadata.mockResolvedValue(null);
    aiGeneration.generateFromAC.mockResolvedValue({ proposals: [], suggestedBackground: null });
    aiGeneration.generateFromJira.mockResolvedValue({
      ticket: { id: 'PROJ-1', summary: 'x', acceptanceCriteria: null, url: 'u' },
      proposals: [],
      suggestedBackground: null,
    });
    jiraService.getTicketWithSubtasks.mockResolvedValue({
      parent: { id: 'PROJ-1', summary: 'Improve login flow', acceptanceCriteria: 'Given..', url: 'u' },
      subTasks: [],
    });
  });

  it('returns equivalent domain result for chat and page test_case_generation', async () => {
    const input = { acText: 'Given user logs in' };
    const chat = await service.run({
      workflowType: 'test_case_generation',
      entrypoint: 'chat',
      actorUserId: 10,
      projectId: 99,
      input,
    });
    const page = await service.run({
      workflowType: 'test_case_generation',
      entrypoint: 'page:ai_generate',
      actorUserId: 10,
      projectId: 99,
      input,
    });

    expect(chat.status).toBe('completed');
    expect(page.status).toBe('completed');
    expect((chat.result as any).proposals).toEqual((page.result as any).proposals);
    expect((chat.result as any).suggestedBackground).toEqual((page.result as any).suggestedBackground);
    expect(aiGeneration.generateFromAC).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid entrypoint for workflow', async () => {
    const result = await service.run({
      workflowType: 'test_case_generation',
      entrypoint: 'page:wrong_entry',
      actorUserId: 10,
      projectId: 99,
      input: { acText: 'Given user logs in' },
    });

    expect(result.status).toBe('failed');
    expect(result.error).toContain('Entrypoint');
  });

  it('runs jira_generation for page entrypoint and passes through jira creds', async () => {
    const result = await service.run({
      workflowType: 'jira_generation',
      entrypoint: 'page:jira_generation',
      actorUserId: 10,
      projectId: 99,
      input: {
        ticketId: 'PROJ-1',
        jiraCreds: { token: 't', baseUrl: 'https://jira.example.com', userEmail: 'x@example.com' },
      },
    });

    expect(result.status).toBe('completed');
    expect(aiGeneration.generateFromJira).toHaveBeenCalledWith(expect.objectContaining({
      ticketId: 'PROJ-1',
      jiraCreds: { token: 't', baseUrl: 'https://jira.example.com', userEmail: 'x@example.com' },
    }));
  });

  it('blocks jira_generation when quality gate is NOT_READY', async () => {
    jiraService.getTicketWithSubtasks.mockResolvedValue({
      parent: { id: 'PROJ-1', summary: 'short', acceptanceCriteria: null, url: 'u' },
      subTasks: [],
    });

    const result = await service.run({
      workflowType: 'jira_generation',
      entrypoint: 'page:jira_generation',
      actorUserId: 10,
      projectId: 99,
      input: { ticketId: 'PROJ-1' },
    });

    expect(result.status).toBe('failed');
    expect(result.error).toContain('quality gate blocked');
    expect(aiGeneration.generateFromJira).not.toHaveBeenCalled();
  });

  it('runs coverage_analysis for page entrypoint with deterministic output', async () => {
    dataSource.query
      .mockResolvedValueOnce([{ active: 10, covered: 6 }])
      .mockResolvedValueOnce([{ id: 1, refId: 'TC-1', title: 'Login works' }]);

    const result = await service.run({
      workflowType: 'coverage_analysis',
      entrypoint: 'page:coverage_analysis',
      actorUserId: 10,
      projectId: 99,
      input: { query: 'login', scope: 'project' },
    });

    expect(result.status).toBe('completed');
    expect((result.result as any).totals.coveragePercent).toBe(60);
    expect((result.result as any).references).toHaveLength(1);
  });

  it('runs automation_task in plan-only mode and requires confirmation', async () => {
    const result = await service.run({
      workflowType: 'automation_task',
      entrypoint: 'page:automation_task',
      actorUserId: 10,
      projectId: 99,
      input: { taskType: 'draft_plan', goal: 'Prepare bulk cleanup plan for duplicate test cases' },
    });

    expect(result.status).toBe('completed');
    expect((result.result as any).requiresConfirmation).toBe(true);
    expect((result.result as any).plan.length).toBeGreaterThan(0);
  });

  it('uses DB metadata bindings when available', async () => {
    workflowMetadata.getWorkflowMetadata.mockResolvedValue({
      workflowType: 'test_case_generation',
      riskLevel: 'safe',
      entrypoints: ['chat', 'page:ai_generate'],
      defaultPromptBlocks: ['core', 'generation'],
      nodePromptBindings: { generate: 'generation' },
    });

    await service.run({
      workflowType: 'test_case_generation',
      entrypoint: 'chat',
      actorUserId: 10,
      projectId: 99,
      input: { acText: 'Given user logs in' },
    });

    expect(nodeExecRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      promptTemplateKey: 'generation',
    }));
  });

  it('returns deterministic promptSnapshot for equivalent workflow input', async () => {
    const req = {
      workflowType: 'test_case_generation' as const,
      entrypoint: 'chat' as const,
      actorUserId: 10,
      projectId: 99,
      input: { acText: 'Given user logs in' },
    };

    const runA = await service.run(req);
    const runB = await service.run(req);

    expect(runA.status).toBe('completed');
    expect(runB.status).toBe('completed');
    expect((runA.result as any).promptSnapshot).toEqual((runB.result as any).promptSnapshot);
  });

  it('persists guardrail event payload when final policy emits guardrails', async () => {
    guardrails.processText.mockReturnValueOnce({
      text: 'sanitized',
      blocked: false,
      events: [
        {
          gate: 'safety',
          action: 'allow',
          reason: 'clean',
        },
      ],
    });

    const result = await service.run({
      workflowType: 'test_case_generation',
      entrypoint: 'chat',
      actorUserId: 10,
      projectId: 99,
      input: { acText: 'Given user logs in' },
    });

    expect(result.status).toBe('completed');
    expect(eventRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      type: 'guardrail',
      payload: expect.objectContaining({
        gate: 'safety',
        action: 'allow',
      }),
    }));
  });
});
