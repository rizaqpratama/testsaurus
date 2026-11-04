import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestSuite } from '../../../test-suites/test-suite.entity';
import { CreateTestSuiteDto } from './create-test-suite.dto';

@Injectable()
export class CreateTestSuiteUseCase {
  constructor(@InjectRepository(TestSuite) private readonly repo: Repository<TestSuite>) {}

  async execute(input: { projectId: number; dto: CreateTestSuiteDto }): Promise<TestSuite> {
    const { projectId, dto } = input;
    const suite = this.repo.create({
      ...dto,
      projectId,
      position: dto.position ?? 0,
      isDefault: false,
    });
    return this.repo.save(suite);
  }
}
