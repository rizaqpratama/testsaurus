import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestSuite } from '../../domain/test-suite.entity';


@Injectable()
export class ListTestSuitesUseCase {
  constructor(@InjectRepository(TestSuite) private readonly repo: Repository<TestSuite>) {}

  async execute(input: { projectId: number }): Promise<TestSuite[]> {
    const { projectId } = input;
    return this.repo.find({
      where: { projectId },
      order: { position: 'ASC', name: 'ASC' },
    });
  }
}
