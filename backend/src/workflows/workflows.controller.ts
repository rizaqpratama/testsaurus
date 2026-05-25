import { Body, Controller, Get, Param, ParseIntPipe, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { User } from '../users/user.entity';
import { RunWorkflowDto } from './dto/workflow-run.dto';
import { WorkflowMetadataService } from './workflow-metadata.service';
import { WorkflowRunService } from './workflow-run.service';
import { WorkflowType } from './types/workflow.types';

@ApiTags('Workflows')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('workflows')
export class WorkflowsController {
  constructor(
    private readonly workflowRunService: WorkflowRunService,
    private readonly workflowMetadataService: WorkflowMetadataService,
  ) {}

  @Post('run')
  @ApiOperation({ summary: 'Execute a workflow in sync mode' })
  @ApiBody({ type: RunWorkflowDto })
  async runSync(@Req() req: { user: User }, @Body() body: RunWorkflowDto) {
    return this.workflowRunService.run({
      workflowType: body.workflowType,
      entrypoint: body.entrypoint,
      input: body.input,
      actorUserId: req.user.id,
      projectId: body.projectId,
      idempotencyKey: body.idempotencyKey,
      sessionId: body.sessionId,
    });
  }

  @Post('run/stream')
  @ApiOperation({ summary: 'Execute a workflow in stream mode (SSE)' })
  @ApiBody({ type: RunWorkflowDto })
  async runStream(@Req() req: { user: User }, @Body() body: RunWorkflowDto, @Res() res: Response): Promise<void> {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const write = (eventType: string, data: unknown, error?: string) => {
      const envelope = {
        data,
        meta: {
          timestamp: new Date().toISOString(),
          lane: 'workflow_stream',
          eventType,
        },
        ...(error ? { error } : {}),
      };
      res.write(`event: ${eventType}\ndata: ${JSON.stringify(envelope)}\n\n`);
    };

    for await (const event of this.workflowRunService.stream({
      workflowType: body.workflowType,
      entrypoint: body.entrypoint,
      input: body.input,
      actorUserId: req.user.id,
      projectId: body.projectId,
      idempotencyKey: body.idempotencyKey,
      sessionId: body.sessionId,
    })) {
      if ('type' in event) {
        write(event.type, event);
      } else {
        write('done', event);
      }
    }

    res.end();
  }

  @Get('runs/:runId')
  @ApiOperation({ summary: 'Fetch workflow run header' })
  getRun(@Param('runId', ParseIntPipe) runId: number) {
    return this.workflowRunService.getRun(runId);
  }

  @Get('runs/:runId/replay-metadata')
  @ApiOperation({ summary: 'Fetch workflow run replay metadata (run, node executions, events)' })
  getRunReplayMetadata(@Param('runId', ParseIntPipe) runId: number) {
    return this.workflowRunService.getRunReplayMetadata(runId);
  }

  @Get('graphs')
  @ApiOperation({ summary: 'List active workflow graph metadata' })
  listGraphs() {
    return this.workflowMetadataService.listWorkflowGraphs();
  }

  @Get('graphs/:workflowType')
  @ApiOperation({ summary: 'Get workflow graph detail for a workflow type' })
  getGraph(@Param('workflowType') workflowType: WorkflowType) {
    return this.workflowMetadataService.getWorkflowGraph(workflowType);
  }
}
