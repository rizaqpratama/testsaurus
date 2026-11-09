import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityAuditFacade, } from '../../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../../identity/public/audit-record';
import { UpdateTestRunDto } from './update-test-run.dto';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRun } from '../../domain/test-run.entity';
import { snapshotTestRun } from '../../domain/test-run-support';
import { TestRunReader } from '../../domain/test-run-reader';

@Injectable()
export class UpdateTestRunUseCase {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly reader: TestRunReader,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  async execute(input: { id: number; dto: UpdateTestRunDto; actor?: AuditActor }): Promise<TestRun> {
    const { id, dto, actor = { id: null, sub: null } } = input;
    const run = await this.reader.findOne(id);
    const before = snapshotTestRun(run);

    if (dto.status && run.executionMode === 'automated') {
      throw new BadRequestException('Automated run status is reported by the automation pipeline');
    }
    if (run.executionMode === 'automated' && (dto.name !== undefined || dto.description !== undefined)) {
      throw new BadRequestException('Update automated run metadata through the automation configuration endpoint');
    }
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) throw new BadRequestException('Test run name is required');
      run.name = name;
    }
    if (dto.description !== undefined) run.description = dto.description?.trim() || null;
    if (dto.status !== undefined) run.status = dto.status;
    await this.runRepo.save(run);
    if (dto.status && run.currentExecutionId) {
      await this.executionRepo.update({ id: run.currentExecutionId }, { status: dto.status });
    }
    const updated = await this.reader.findOne(id);
    const after = snapshotTestRun(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }
}
