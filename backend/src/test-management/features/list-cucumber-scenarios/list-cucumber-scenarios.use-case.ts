import { Injectable } from '@nestjs/common';
import { CucumberScenariosPage } from '@testsaurus/shared';
import { CucumberScenariosQuery } from '../../domain/cucumber-scenarios-query';

@Injectable()
export class ListCucumberScenariosUseCase {
  constructor(
    private readonly scenarios: CucumberScenariosQuery
  ) {}

  execute(input: { cucumberProjectId: string; options?: {
      folderId?: string;
      page?: number;
      perPage?: number;
      search?: string;
      testsaurusProjectId?: number;
      userId?: number;
    } }): Promise<CucumberScenariosPage> { return this.scenarios.listScenarios(input.cucumberProjectId, input.options); }
}
