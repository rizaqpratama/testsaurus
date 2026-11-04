import { Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ProjectOwnershipRegistry, ProjectResourceReference } from '../../identity/public/project-ownership.registry';
import { TestRun } from '../../test-runs/test-run.entity';
import { TestRunItem } from '../../test-runs/test-run-item.entity';
import { TestRunArtifact } from '../../test-runs/test-run-artifact.entity';
import { canonicalArtifactStorageKey } from '../../test-runs/artifact-storage-key';

@Injectable()
export class ExecutionProjectOwnershipAdapter implements OnModuleInit {
  constructor(private readonly dataSource: DataSource, private readonly registry: ProjectOwnershipRegistry) {}

  onModuleInit(): void {
    for (const kind of ['TestRun', 'TestRunItem', 'TestRunArtifact', 'TestRunArtifactKey'] as const) {
      this.registry.register(kind, (reference) => this.resolve(reference));
    }
  }

  private async resolve(reference: ProjectResourceReference): Promise<number | null> {
    const id = reference.id;
    switch (reference.kind) {
      case 'TestRun': {
        const row = await this.dataSource.getRepository(TestRun).findOne({ where: { id }, select: ['projectId'] });
        return row?.projectId ?? null;
      }
      case 'TestRunItem': {
        const row = await this.dataSource.getRepository(TestRunItem).findOne({ where: { id }, relations: ['testRun'] });
        return row?.testRun?.projectId ?? null;
      }
      case 'TestRunArtifact': {
        const artifact = await this.dataSource.getRepository(TestRunArtifact).findOne({ where: { id }, relations: ['testRunItem', 'testRunItem.testRun'] });
        return artifact?.testRunItem?.testRun?.projectId ?? null;
      }
      case 'TestRunArtifactKey': {
        const artifact = await this.dataSource.getRepository(TestRunArtifact).findOne({ where: { storedName: canonicalArtifactStorageKey(reference.key ?? '') }, relations: ['testRunItem', 'testRunItem.testRun'] });
        return artifact?.testRunItem?.testRun?.projectId ?? null;
      }
      default: return null;
    }
  }
}
