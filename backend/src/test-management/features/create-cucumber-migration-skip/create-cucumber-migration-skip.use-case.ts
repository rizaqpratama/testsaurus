import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CucumberMigrationSkip } from '../../../cucumber-import/cucumber-migration-skip.entity';
import { CucumberMigrationState } from '../../domain/cucumber-migration-state';
import { AuditActor } from '../../domain/cucumber-source.types';

@Injectable()
export class CreateCucumberMigrationSkipUseCase {
  constructor(
    @InjectRepository(CucumberMigrationSkip) private readonly skipRepo: Repository<CucumberMigrationSkip>,
    private readonly state: CucumberMigrationState
  ) {}

  async execute(input: { testsaurusProjectId: number; body: { cucumberProjectId: string; entityType: 'folder' | 'scenario'; entityId: string; reason?: string }; actor: AuditActor }): Promise<CucumberMigrationSkip> {
    const { testsaurusProjectId, body, actor } = input;
    const existing = await this.skipRepo.findOne({
      where: {
        projectId: testsaurusProjectId,
        cucumberProjectId: body.cucumberProjectId,
        entityType: body.entityType,
        entityId: body.entityId,
      },
    });

    if (existing) {
      existing.reason = body.reason?.trim() || null;
      existing.actorId = actor.id;
      existing.actorSub = actor.sub;
      const saved = await this.skipRepo.save(existing);
      await this.state.bumpStateGeneration(testsaurusProjectId, body.cucumberProjectId);
      return saved;
    }

    const saved = await this.skipRepo.save(
      this.skipRepo.create({
        projectId: testsaurusProjectId,
        cucumberProjectId: body.cucumberProjectId,
        entityType: body.entityType,
        entityId: body.entityId,
        reason: body.reason?.trim() || null,
        actorId: actor.id,
        actorSub: actor.sub,
      }),
    );
    await this.state.bumpStateGeneration(testsaurusProjectId, body.cucumberProjectId);
    return saved;
  }
}
