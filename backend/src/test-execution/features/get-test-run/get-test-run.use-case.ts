import { Injectable } from '@nestjs/common';
import { TestRunReader } from '../../domain/test-run-reader';
import { TestRun } from '../../domain/test-run.entity';

@Injectable()
export class GetTestRunUseCase {
  constructor(private readonly reader: TestRunReader) {}

  execute(input: { id: number; executionId?: number; includeItems?: boolean }): Promise<TestRun> {
    return input.includeItems === false
      ? this.reader.findOne(input.id, input.executionId, { includeItems: false })
      : this.reader.findOne(input.id, input.executionId);
  }
}
