import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditActor } from '../../../identity/public/audit-record';
import { loadTestCase } from '../../domain/test-case-record';
import { TestCase } from '../../domain/test-case.entity';
import { TestCaseTrasher } from '../../domain/trash/test-case-trasher';

@Injectable()
export class DeleteTestCaseUseCase {
  constructor(
    @InjectRepository(TestCase) private readonly repo: Repository<TestCase>,
    private readonly trasher: TestCaseTrasher,
  ) {}

  /**
   * Deleting moves the case to the project Trash; `confirm` is required when
   * the case is used by a test run.
   */
  async execute(input: { id: number; actor?: AuditActor; confirm?: string }): Promise<void> {
    const { id, actor = { id: null, sub: null }, confirm } = input;
    const tc = await loadTestCase(this.repo, id);
    await this.trasher.trash(tc.projectId, [tc.id], actor, confirm);
  }
}
