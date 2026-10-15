import { AutomationRepairReviewService } from './automation-repair-review.service';
import { RepairReviewDto, RepairClarificationDto, ReviseRepairDto, FollowUpRepairDto } from './dto/automation-repair-review.dto';
import { AutomationRepairEvidenceService } from './automation-repair-evidence.service';
import {
  Body,
  Controller,
  Get,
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
import { ClaimAutomationRepairJobDto, CompleteAutomationRepairJobDto, HeartbeatAutomationRepairJobDto, SubmitAutomationRepairTriageDto, AutomationRepairEvidenceDto } from './dto/automation-repair-worker.dto';
import { AutomationRepairWorkerTokenGuard } from './automation-repair-worker-token.guard';
import { AutomationRepairPublisherService } from './automation-repair-publisher.service';

@Controller('test-runs/:runId/automation-repairs')
export class AutomationRepairsController {
  constructor(private readonly repairs: AutomationRepairsService, private readonly publisher: AutomationRepairPublisherService, private readonly reviews: AutomationRepairReviewService) {}

  @Post(':jobId/reviews')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  review(@Param('runId', ParseIntPipe) runId: number, @Param('jobId', ParseIntPipe) jobId: number, @Body() dto: RepairReviewDto, @Req() req: { user: User }) { return this.reviews.review(runId, jobId, req.user.id, dto); }
  @Post(':jobId/clarifications')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  clarify(@Param('runId', ParseIntPipe) runId: number, @Param('jobId', ParseIntPipe) jobId: number, @Body() dto: RepairClarificationDto, @Req() req: { user: User }) { return this.reviews.clarify(runId, jobId, req.user.id, dto); }
  @Post(':jobId/revise')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  revise(@Param('runId', ParseIntPipe) runId: number, @Param('jobId', ParseIntPipe) jobId: number, @Body() dto: ReviseRepairDto) { return this.reviews.revise(runId, jobId, dto.reviewId); }
  @Post(':jobId/follow-up')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  followUp(@Param('runId', ParseIntPipe) runId: number, @Param('jobId', ParseIntPipe) jobId: number, @Body() dto: FollowUpRepairDto, @Req() req: { user: User }) { return this.reviews.followUp(runId, jobId, req.user.id, dto); }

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
  ) {
    return this.repairs.getForRun(runId, jobId);
  }

  @Post(':jobId/retry')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  retry(@Param('runId', ParseIntPipe) runId: number, @Param('jobId', ParseIntPipe) jobId: number) {
    return this.repairs.retryForRun(runId, jobId);
  }

  @Post(':jobId/publish')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  async publish(@Param('runId', ParseIntPipe) runId: number, @Param('jobId', ParseIntPipe) jobId: number) {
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
