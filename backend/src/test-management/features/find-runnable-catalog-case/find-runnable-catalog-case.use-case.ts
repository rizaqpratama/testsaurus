import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TestCase } from '../../domain/test-case.entity';
import { RunnableCatalogCase } from '../../public/catalog-cases.types';

@Injectable()
export class FindRunnableCatalogCaseUseCase {
  constructor(private readonly source: DataSource) {}
  async execute(input: { projectId: number; selection: { id: number } | { refId: string } }): Promise<RunnableCatalogCase | null> {
    const row = await this.source.getRepository(TestCase).findOne({
      where: { ...input.selection, projectId: input.projectId, isEmbedded: false },
      select: ['id', 'refId', 'title', 'content'],
    });
    return row ? { id: row.id, refId: row.refId, title: row.title, content: row.content } : null;
  }
}
