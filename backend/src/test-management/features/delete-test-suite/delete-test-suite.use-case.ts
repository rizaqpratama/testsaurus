import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestSuite } from '../../../test-suites/test-suite.entity';
import { requireSuite } from '../../domain/suite-rules';


@Injectable()
export class DeleteTestSuiteUseCase {
  constructor(@InjectRepository(TestSuite) private readonly repo: Repository<TestSuite>) {}

  async execute(input: { projectId: number; id: number }): Promise<void> {
    const { projectId, id } = input;
    const suite = await requireSuite(this.repo, projectId, id);
    if (suite.isDefault) {
      throw new ForbiddenException('Cannot delete the default test suite');
    }
    const folderCount = await this.repo.manager
      .createQueryBuilder()
      .select('COUNT(*)', 'count')
      .from('folders', 'f')
      .where('f."testSuiteId" = :testSuiteId', { testSuiteId: id })
      .getRawOne();

    if (Number(folderCount?.count ?? 0) > 0) {
      throw new ConflictException('Cannot delete test suite that contains folders');
    }

    await this.repo.remove(suite);
  }
}
