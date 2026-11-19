import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { CronJob } from 'cron';
import * as cronParser from 'cron-parser';
import { In, Repository } from 'typeorm';
import { CreateScheduleDto } from '../public/create-schedule.dto';
import { UpdateScheduleDto } from '../public/update-schedule.dto';
import { ScheduleExecution } from './entities/schedule-execution.entity';
import { Schedule } from './entities/schedule.entity';
import { SchedulePayloadPolicyRegistry } from './schedule-payload-policy.registry';
import { ScheduleRunnerService } from './schedule-runner.service';

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    @InjectRepository(Schedule) private readonly scheduleRepo: Repository<Schedule>,
    @InjectRepository(ScheduleExecution) private readonly executionRepo: Repository<ScheduleExecution>,
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly runner: ScheduleRunnerService,
    private readonly payloadPolicies: SchedulePayloadPolicyRegistry,
  ) {}

  async list(options?: { projectId?: number | null }): Promise<Schedule[]> {
    const where: Record<string, unknown> = {};
    if (options?.projectId !== undefined) {
      where.projectId = options.projectId;
    }
    return this.scheduleRepo.find({ where, order: { createdAt: 'DESC' } });
  }

  async findById(id: string): Promise<Schedule> {
    const schedule = await this.scheduleRepo.findOne({ where: { id } });
    if (!schedule) throw new NotFoundException(`Schedule ${id} not found`);
    return schedule;
  }

  async findLatest(options: {
    jobType: string;
    payloadEquals?: Record<string, string | number | boolean>;
    projectId?: number;
  }): Promise<Schedule | null> {
    const query = this.scheduleRepo.createQueryBuilder('schedule')
      .where('schedule.jobType = :jobType', { jobType: options.jobType });
    for (const [index, [key, value]] of Object.entries(options.payloadEquals ?? {}).entries()) {
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key)) {
        throw new BadRequestException('Invalid schedule payload field');
      }
      query.andWhere(`schedule.payload ->> :payloadKey${index} = :payloadValue${index}`, {
        [`payloadKey${index}`]: key,
        [`payloadValue${index}`]: String(value),
      });
    }
    if (options.projectId !== undefined) {
      query.andWhere('schedule.projectId = :projectId', { projectId: options.projectId });
    }
    return query.orderBy('schedule.createdAt', 'DESC').getOne();
  }

  async latestExecution(scheduleId: string): Promise<ScheduleExecution | null> {
    return this.executionRepo.findOne({ where: { scheduleId }, order: { startedAt: 'DESC' } });
  }

  async latestExecutions(scheduleIds: string[]): Promise<ScheduleExecution[]> {
    if (scheduleIds.length === 0) return [];
    const executions = await this.executionRepo.find({
      where: { scheduleId: In(scheduleIds) }, order: { startedAt: 'DESC' },
    });
    const seen = new Set<string>();
    return executions.filter((execution) => {
      if (seen.has(execution.scheduleId)) return false;
      seen.add(execution.scheduleId);
      return true;
    });
  }

  async create(dto: CreateScheduleDto): Promise<Schedule> {
    this.validateCron(dto.cronExpression);
    const payload = this.payloadPolicies.normalize(dto.jobType, dto.payload ?? null);
    const schedule = this.scheduleRepo.create({
      ...dto,
      timezone: dto.timezone ?? 'UTC',
      isEnabled: dto.isEnabled ?? true,
      payload,
    });
    const saved = await this.scheduleRepo.save(schedule);
    await this.syncScheduleToCron(saved);
    return saved;
  }

  async update(id: string, dto: UpdateScheduleDto): Promise<Schedule> {
    const schedule = await this.findById(id);
    if (dto.cronExpression) {
      this.validateCron(dto.cronExpression);
    }
    const jobType = dto.jobType ?? schedule.jobType;
    let mergedPayload: Record<string, unknown> = dto.payload !== undefined
      ? { ...(schedule.payload ?? {}), ...dto.payload }
      : { ...(schedule.payload ?? {}) };
    const policy = this.payloadPolicies.get(jobType);
    if (dto.payload !== undefined && policy?.prepareUpdate) {
      mergedPayload = policy.prepareUpdate(schedule.payload, dto.payload);
    }
    const payload = dto.payload !== undefined
      || policy?.normalizeOnUnchangedUpdate
      ? this.payloadPolicies.normalize(jobType, mergedPayload)
      : schedule.payload;
    Object.assign(schedule, dto, { payload });
    const saved = await this.scheduleRepo.save(schedule);
    await this.syncScheduleToCron(saved);
    return saved;
  }

  async remove(id: string): Promise<{ deleted: true }> {
    const schedule = await this.findById(id);
    this.removeCronJob(id);
    await this.scheduleRepo.remove(schedule);
    return { deleted: true };
  }

  async trigger(id: string): Promise<ScheduleExecution> {
    const schedule = await this.findById(id);
    return this.runner.run(schedule);
  }

  async getExecutions(scheduleId: string): Promise<ScheduleExecution[]> {
    return this.executionRepo.find({
      where: { scheduleId },
      order: { startedAt: 'DESC' },
      take: 50,
    });
  }

  async syncAll(): Promise<void> {
    const schedules = await this.scheduleRepo.find({ where: { isEnabled: true } });
    for (const schedule of schedules) {
      await this.syncScheduleToCron(schedule);
    }
    this.logger.log(`Synced ${schedules.length} active schedule(s) to cron registry`);
  }

  private async syncScheduleToCron(schedule: Schedule): Promise<void> {
    this.removeCronJob(schedule.id);

    if (!schedule.isEnabled) {
      return;
    }

    try {
      const job: CronJob = new CronJob(
        schedule.cronExpression,
        () => {
          this.runScheduledTick(schedule.id, job).catch((error: unknown) => {
            this.logger.error(`Scheduled run failed for ${schedule.id}: ${error instanceof Error ? error.message : String(error)}`);
          });
        },
        null,
        true,
        schedule.timezone,
      );

      this.schedulerRegistry.addCronJob(schedule.id, job);

      // Compute nextRunAt
      const nextDate = job.nextDate().toJSDate();
      await this.scheduleRepo.update(schedule.id, { nextRunAt: nextDate });
    } catch (error: unknown) {
      this.logger.error(`Failed to register cron for schedule ${schedule.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Reloads the row on every tick: the cron closure outlives the entity it was
   * registered with, so reusing that copy would count runs from a stale
   * executionCount and leave nextRunAt at the first slot.
   */
  private async runScheduledTick(id: string, job: Pick<CronJob, 'nextDate'>): Promise<void> {
    await this.scheduleRepo.update(id, { nextRunAt: job.nextDate().toJSDate() });
    const schedule = await this.scheduleRepo.findOne({ where: { id } });
    if (!schedule?.isEnabled) return;
    await this.runner.run(schedule);
  }

  private removeCronJob(id: string): void {
    try {
      const job = this.schedulerRegistry.getCronJob(id);
      if (job) {
        job.stop();
        this.schedulerRegistry.deleteCronJob(id);
      }
    } catch {
      // Job didn't exist — that's fine
    }
  }

  private validateCron(expression: string): void {
    try {
      cronParser.CronExpressionParser.parse(expression);
    } catch {
      throw new BadRequestException(`Invalid cron expression: "${expression}"`);
    }
  }
}
