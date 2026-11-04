import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestCase } from '../../../test-cases/test-case.entity';
import { loadTestCase } from '../../domain/test-case-record';

@Injectable()
export class GetTestCaseUseCase {
  constructor(
    @InjectRepository(TestCase) private readonly repo: Repository<TestCase>
  ) {}

  async execute(input: { id: number }): Promise<TestCase> {
    const { id } = input;
    return loadTestCase(this.repo, id);
  }
}
