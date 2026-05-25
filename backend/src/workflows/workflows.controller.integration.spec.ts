import { Test, TestingModule } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkflowsController } from './workflows.controller';
import { WorkflowRunService } from './workflow-run.service';
import { WorkflowMetadataService } from './workflow-metadata.service';

function makeSseResponse() {
  const writes: string[] = [];
  const headers = new Map<string, string>();
  let ended = false;
  return {
    writes,
    headers,
    get ended() {
      return ended;
    },
    setHeader: (key: string, value: string) => headers.set(key, value),
    flushHeaders: () => undefined,
    write: (chunk: string) => {
      writes.push(chunk);
      return true;
    },
    end: () => {
      ended = true;
    },
  } as any;
}

function parseSseWrites(writes: string[]) {
  return writes.map((chunk) => {
    const lines = chunk.trim().split('\n');
    return {
      eventType: lines[0].replace('event: ', '').trim(),
      envelope: JSON.parse(lines[1].replace('data: ', '').trim()) as Record<string, any>,
    };
  });
}

describe('WorkflowsController SSE integration', () => {
  let controller: WorkflowsController;
  const runService = {
    stream: vi.fn(),
  } as any;
  const metadataService = {
    listWorkflowGraphs: vi.fn(),
    getWorkflowGraph: vi.fn(),
  } as any;

  beforeEach(async () => {
    vi.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WorkflowsController],
      providers: [
        { provide: WorkflowRunService, useValue: runService },
        { provide: WorkflowMetadataService, useValue: metadataService },
      ],
    }).compile();
    controller = module.get(WorkflowsController);
  });

  it('envelopes workflow stream events using workflow_stream lane', async () => {
    runService.stream.mockImplementation(async function* () {
      yield { type: 'status', runId: 1, timestamp: new Date().toISOString(), payload: { status: 'running' } };
      yield { type: 'guardrail', runId: 1, timestamp: new Date().toISOString(), payload: { gate: 'policy' } };
      yield { runId: 1, workflowType: 'test_case_generation', status: 'completed', result: { ok: true } };
    });

    const res = makeSseResponse();
    await controller.runStream(
      { user: { id: 9 } as any },
      {
        workflowType: 'test_case_generation',
        entrypoint: 'chat',
        projectId: 99,
        input: { acText: 'Given...' },
      } as any,
      res,
    );

    expect(res.headers.get('Content-Type')).toBe('text/event-stream');
    expect(res.ended).toBe(true);

    const parsed = parseSseWrites(res.writes);
    expect(parsed[0].eventType).toBe('status');
    expect(parsed[1].eventType).toBe('guardrail');
    expect(parsed[2].eventType).toBe('done');
    expect(parsed[0].envelope.meta.lane).toBe('workflow_stream');
    expect(parsed[1].envelope.meta.lane).toBe('workflow_stream');
    expect(parsed[2].envelope.meta.eventType).toBe('done');
  });
});
