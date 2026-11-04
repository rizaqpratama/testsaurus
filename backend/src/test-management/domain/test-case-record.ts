import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { TestCase } from '../../test-cases/test-case.entity';

export async function loadTestCase(repo: Repository<TestCase>, id: number): Promise<TestCase> {
  const tc = await repo.findOne({
    where: { id },
    relations: ['folder', 'folder.parent', 'folder.parent.parent', 'tags', 'metadata'],
  });
  if (!tc) throw new NotFoundException(`Test case #${id} not found`);
  return tc;
}

export function snapshotTestCase(tc: TestCase): Record<string, any> {
  return {
    title: tc.title,
    content: tc.content,
    description: tc.description ?? null,
    status: tc.status,
    priority: tc.priority,
    automationTestCoverage: tc.automationTestCoverage,
    folderId: tc.folderId,
    projectId: tc.projectId,
    isEmbedded: tc.isEmbedded,
    tags: tc.tags?.map((t) => t.name) ?? [],
    metadata:
      tc.metadata?.map((item) => ({
        key: item.key,
        value: item.value,
      })) ?? [],
  };
}
