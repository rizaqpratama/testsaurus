import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestSuite } from '../../../test-suites/test-suite.entity';


@Injectable()
export class GetTestSuiteUseCase {
  constructor(@InjectRepository(TestSuite) private readonly repo: Repository<TestSuite>) {}

  async execute(input: { projectId: number; id: number }): Promise<TestSuite> {
    const { projectId, id } = input;
    const suite = await this.repo.findOne({ where: { id, projectId } });
    if (!suite) throw new NotFoundException(`TestSuite #${id} not found`);
    return suite;
  }
}
