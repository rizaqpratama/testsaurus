import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CucumberMigrationSkip } from '../../../cucumber-import/cucumber-migration-skip.entity';
import { CucumberMigrationState } from '../../domain/cucumber-migration-state';

@Injectable()
export class RemoveCucumberMigrationSkipUseCase {
  constructor(
    @InjectRepository(CucumberMigrationSkip) private readonly skipRepo: Repository<CucumberMigrationSkip>,
    private readonly state: CucumberMigrationState
  ) {}

  async execute(input: { testsaurusProjectId: number; body: { cucumberProjectId: string; entityType: 'folder' | 'scenario'; entityId: string } }): Promise<void> {
    const { testsaurusProjectId, body } = input;
    const existing = await this.skipRepo.findOne({
      where: {
        projectId: testsaurusProjectId,
        cucumberProjectId: body.cucumberProjectId,
        entityType: body.entityType,
        entityId: body.entityId,
      },
    });
    if (!existing) return;

    await this.skipRepo.remove(existing);
    await this.state.bumpStateGeneration(testsaurusProjectId, body.cucumberProjectId);
  }
}
