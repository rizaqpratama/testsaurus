import { RepairBuildBatchDto, RepairBuildCheckpointDto } from './dto/automation-repair-build.dto';
import { AutomationRepairEvidenceService } from './automation-repair-evidence.service';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Scope } from '../common/scopes';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { SkipAuth } from '../common/decorators/skip-auth.decorator';
import { User } from '../users/user.entity';
import { AutomationRepairsService } from './automation-repairs.service';
import { CreateAutomationRepairJobDto } from './dto/create-automation-repair-job.dto';
import { SaveAutomationRepairTraceDto, ClaimAutomationRepairJobDto, CompleteAutomationRepairJobDto, HeartbeatAutomationRepairJobDto, SubmitAutomationRepairTriageDto, AutomationRepairEvidenceDto } from './dto/automation-repair-worker.dto';
import { AutomationRepairWorkerTokenGuard } from './automation-repair-worker-token.guard';
import { AutomationRepairPublisherService } from './automation-repair-publisher.service';

@Controller('test-runs/:runId/automation-repairs')
export class AutomationRepairsController {
  constructor(private readonly repairs: AutomationRepairsService, private readonly publisher: AutomationRepairPublisherService) {}

  @Get()
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  list(
    @Param('runId', ParseIntPipe) runId: number,
    @Query('executionId') executionId?: string,
  ) {
    const parsedExecutionId = executionId ? Number(executionId) : undefined;
    return this.repairs.listForRun(runId, parsedExecutionId && Number.isInteger(parsedExecutionId) ? parsedExecutionId : undefined);
  }

  @Post()
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  create(
    @Param('runId', ParseIntPipe) runId: number,
    @Body() dto: CreateAutomationRepairJobDto,
    @Req() request: { user: User },
  ) {
    return this.repairs.createForExecution(runId, request.user.id, dto);
  }

  @Get(':jobId')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  get(
    @Param('runId', ParseIntPipe) runId: number,
    @Param('jobId', ParseIntPipe) jobId: number,
    @Query('offset') offset?: string,
  ) {
    return this.repairs.getForRun(runId, jobId, Math.max(0, Math.floor(Number(offset) || 0)));
  }

  @Get(':jobId/trace')
  @Header('Cache-Control', 'no-store')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  trace(@Param('runId', ParseIntPipe) runId: number, @Param('jobId', ParseIntPipe) jobId: number) {
    return this.repairs.traceForRun(runId,jobId);
  }

  @Post(':jobId/retry')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  retry(@Param('runId', ParseIntPipe) runId: number, @Param('jobId', ParseIntPipe) jobId: number) {
    return this.repairs.retryForRun(runId, jobId);
  }

  @Post(':jobId/publish')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  async publish(@Param('runId', ParseIntPipe) runId: number, @Param('jobId', ParseIntPipe) jobId: number) {
    if (!await this.repairs.requestFixForRun(runId, jobId))
      await this.publisher.queueForRun(runId, jobId);
    return this.repairs.getForRun(runId, jobId);
  }
}

@Controller('automation-repairs/worker')
@SkipAuth()
@UseGuards(AutomationRepairWorkerTokenGuard)
export class AutomationRepairsWorkerController {
  constructor(private readonly repairs: AutomationRepairsService, private readonly evidence: AutomationRepairEvidenceService) {}

  @Post('claim')
  claim(@Body() dto: ClaimAutomationRepairJobDto) {
    return this.repairs.claim(dto);
  }

  @Post('jobs/:jobId/batch')
  async batch(@Param('jobId', ParseIntPipe) id: number, @Body() dto: RepairBuildBatchDto) {
    const job = await this.repairs.batchForWorker(id, dto);
    return { failures: job.failures, evidence: await this.evidence.collect(job) };
  }
  @Post('jobs/:jobId/checkpoint')
  checkpoint(@Param('jobId', ParseIntPipe) id: number, @Body() dto: RepairBuildCheckpointDto) { return this.repairs.checkpointBuild(id, dto); }
  @Post('jobs/:jobId/finish-build')
  finishBuild(@Param('jobId', ParseIntPipe) id: number, @Body() dto: AutomationRepairEvidenceDto) { return this.repairs.finishBuild(id, dto.leaseToken); }

  @Post('jobs/:jobId/trace')
  trace(@Param('jobId', ParseIntPipe) jobId: number, @Body() dto: SaveAutomationRepairTraceDto) {
    return this.repairs.saveTrace(jobId,dto.leaseToken,dto.trace);
  }

  @Post('jobs/:jobId/heartbeat')
  heartbeat(
    @Param('jobId', ParseIntPipe) jobId: number,
    @Body() dto: HeartbeatAutomationRepairJobDto,
  ) {
    return this.repairs.heartbeat(jobId, dto);
  }

  @Post('jobs/:jobId/evidence')
  async collectEvidence(@Param('jobId', ParseIntPipe) jobId: number, @Body() dto: AutomationRepairEvidenceDto) {
    return this.evidence.collect(await this.repairs.jobForWorkerEvidence(jobId, dto.leaseToken));
  }

  @Post('jobs/:jobId/triage')
  triage(@Param('jobId', ParseIntPipe) jobId: number, @Body() dto: SubmitAutomationRepairTriageDto) {
    return this.repairs.submitTriage(jobId, dto);
  }

  @Post('jobs/:jobId/complete')
  complete(
    @Param('jobId', ParseIntPipe) jobId: number,
    @Body() dto: CompleteAutomationRepairJobDto,
  ) {
    return this.repairs.complete(jobId, dto);
  }
}
