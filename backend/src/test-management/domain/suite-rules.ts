import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { TestSuite } from '../../test-suites/test-suite.entity';

export async function requireSuite(repo: Repository<TestSuite>, projectId: number, id: number): Promise<TestSuite> {
  const suite = await repo.findOne({ where: { id, projectId } });
  if (!suite) throw new NotFoundException(`TestSuite #${id} not found`);
  return suite;
}

export function normalizeWorkflowPath(path: string): string {
  const value = path.trim().replace(/^\/+/, '');
  if (!value) return value;
  if (value.startsWith('.github/workflows/')) return value;
  return `.github/workflows/${value}`;
}
