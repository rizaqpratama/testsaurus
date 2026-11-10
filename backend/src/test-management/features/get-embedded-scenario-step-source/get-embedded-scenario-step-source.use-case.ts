import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestCase } from '../../domain/test-case.entity';

@Injectable()
export class GetEmbeddedScenarioStepSourceUseCase {
  constructor(@InjectRepository(TestCase) private readonly repo: Repository<TestCase>) {}

  /**
   * Title and content of every embedded scenario, trashed ones included, trashed
   * first so a live scenario with the same title wins when callers key by title.
   */
  async execute(input: { projectId: number }): Promise<{ title: string; content: string; deletedAt: Date | null }[]> {
    const rows = await this.repo.find({
      where: { projectId: input.projectId, isEmbedded: true },
      select: ['id', 'title', 'content', 'deletedAt'],
      withDeleted: true,
    });
    return rows
      .sort((a, b) => Number(b.deletedAt != null) - Number(a.deletedAt != null))
      .map(({ title, content, deletedAt }) => ({ title, content, deletedAt }));
  }
}
