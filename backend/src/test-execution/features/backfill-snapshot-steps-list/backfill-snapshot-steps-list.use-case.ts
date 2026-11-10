import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { extractRawContent, parseStepsWithTables } from '../../../test-management/public/gherkin';
import { TestRunItem } from '../../domain/test-run-item.entity';

@Injectable()
export class BackfillSnapshotStepsListUseCase {
  constructor(
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
  ) {}

  async execute(input: Record<string, never>): Promise<{ processed: number; skipped: number }> {
    const items = await this.itemRepo.find({
      where: { snapshotStepsList: null },
    });

    let processed = 0;
    let skipped = 0;

    for (const item of items) {
      const rawContent = extractRawContent(item.snapshotSteps);
      if (!rawContent) {
        skipped++;
        continue;
      }

      const steps = parseStepsWithTables(rawContent);
      if (steps.length === 0) {
        skipped++;
        continue;
      }

      item.snapshotStepsList = steps;
      await this.itemRepo.save(item);
      processed++;
    }

    return { processed, skipped };
  }
}
