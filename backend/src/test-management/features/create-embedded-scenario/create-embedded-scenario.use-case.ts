import { Injectable } from '@nestjs/common';
import { CatalogCaseActor as AuditActor } from '../../public/catalog-cases.types';
import { TestCase } from '../../../test-cases/test-case.entity';
import { TestCaseCreation } from '../../domain/test-case-creation';
import { CreateTestCaseDto } from './create-test-case.dto';

@Injectable()
export class CreateEmbeddedScenarioUseCase {
  constructor(
    private readonly creation: TestCaseCreation
  ) {}

  async execute(input: { projectId: number; dto: CreateTestCaseDto; actor?: AuditActor }): Promise<TestCase> {
    const { projectId, dto, actor = { id: null, sub: null } } = input;
    return this.creation.create(projectId, null, true, dto, actor);
  }
}
