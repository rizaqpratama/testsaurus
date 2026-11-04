import { Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ProjectOwnershipRegistry, ProjectResourceReference } from '../../identity/public/project-ownership.registry';
import { Folder } from '../../folders/folder.entity';
import { TestCase } from '../../test-cases/test-case.entity';
import { Tag } from '../../tags/tag.entity';

@Injectable()
export class CatalogProjectOwnershipAdapter implements OnModuleInit {
  constructor(private readonly dataSource: DataSource, private readonly registry: ProjectOwnershipRegistry) {}

  onModuleInit(): void {
    for (const kind of ['Folder', 'TestCase', 'Tag'] as const) {
      this.registry.register(kind, (reference) => this.resolve(reference));
    }
  }

  private async resolve(reference: ProjectResourceReference): Promise<number | null> {
    const id = reference.id;
    switch (reference.kind) {
      case 'Folder': {
        const row = await this.dataSource.getRepository(Folder).findOne({ where: { id }, select: ['projectId'] });
        return row?.projectId ?? null;
      }
      case 'TestCase': {
        const row = await this.dataSource.getRepository(TestCase).findOne({ where: { id }, select: ['projectId'] });
        return row?.projectId ?? null;
      }
      case 'Tag': {
        const row = await this.dataSource.getRepository(Tag).findOne({ where: { id }, select: ['projectId'] });
        return row?.projectId ?? null;
      }
      default: return null;
    }
  }
}
