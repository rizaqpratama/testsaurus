import { Injectable } from '@nestjs/common';
import type { TestCaseDeleteImpact } from '@testsaurus/shared';
import { TestCaseTrashImpact } from '../../domain/trash/test-case-trash-impact';

@Injectable()
export class GetTestCaseDeleteImpactUseCase {
  constructor(private readonly impact: TestCaseTrashImpact) {}

  execute(input: { projectId: number; ids: number[]; folderIds: number[] }): Promise<TestCaseDeleteImpact> {
    return this.impact.getImpact(input.projectId, input.ids, input.folderIds);
  }
}
