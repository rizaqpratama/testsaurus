import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestCase } from '../../../test-cases/test-case.entity';

@Injectable()
export class ListProjectStepsUseCase {
  constructor(@InjectRepository(TestCase) private readonly repo: Repository<TestCase>, @Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async execute(input: { projectId: number }): Promise<string[]> {
    const { projectId } = input;
    const cacheKey = `steps:${projectId}`;
    const hit = await this.cache.get<string[]>(cacheKey);
    if (hit) return hit;

    const rows = await this.repo.find({
      where: { projectId },
      select: ['content'],
    });

    const stepPattern = /^\s*(Given|When|Then|And|But)\s+.+/i;
    const seen = new Set<string>();

    for (const row of rows) {
      if (!row.content) continue;
      for (const line of row.content.split('\n')) {
        if (stepPattern.test(line)) {
          seen.add(line.trim());
        }
      }
    }

    const result = Array.from(seen).sort();
    await this.cache.set(cacheKey, result, 900_000);
    return result;
  }
}
