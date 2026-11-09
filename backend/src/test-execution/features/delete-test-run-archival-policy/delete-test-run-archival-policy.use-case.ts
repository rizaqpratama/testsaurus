import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { TestRunArchivalPolicies } from '../../domain/test-run-archival-policies';
import { TestRunArchivalPolicyEntity } from '../../domain/test-run-archival-policy.entity';

@Injectable()
export class DeleteTestRunArchivalPolicyUseCase {
  constructor(
    @InjectRepository(TestRunArchivalPolicyEntity)
    private readonly policyRepo: Repository<TestRunArchivalPolicyEntity>,
    private readonly schedulerService: SchedulerAdministrationFacade,
    private readonly policies: TestRunArchivalPolicies,
  ) {}

  async execute(input: { projectId: number; id: string }): Promise<{ deleted: true }> {
    const entity = await this.policies.findOwned(input.projectId, input.id);
    await this.schedulerService.remove(entity.scheduleId);
    await this.policyRepo.delete({ id: entity.id });
    return { deleted: true };
  }
}
