import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestSuite } from '../../../test-suites/test-suite.entity';
import { requireSuite } from '../../domain/suite-rules';
import { UpdateTestSuiteDto } from './update-test-suite.dto';

@Injectable()
export class UpdateTestSuiteUseCase {
  constructor(@InjectRepository(TestSuite) private readonly repo: Repository<TestSuite>) {}

  async execute(input: { projectId: number; id: number; dto: UpdateTestSuiteDto }): Promise<TestSuite> {
    const { projectId, id, dto } = input;
    const suite = await requireSuite(this.repo, projectId, id);
    Object.assign(suite, dto);
    return this.repo.save(suite);
  }
}
