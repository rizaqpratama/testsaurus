import { Injectable, NotFoundException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestSuite } from './test-suite.entity';
import { CreateTestSuiteDto } from './dto/create-test-suite.dto';
import { UpdateTestSuiteDto } from './dto/update-test-suite.dto';

@Injectable()
export class TestSuitesService {
  constructor(
    @InjectRepository(TestSuite)
    private readonly repo: Repository<TestSuite>,
  ) {}

  async findAll(projectId: number): Promise<TestSuite[]> {
    return this.repo.find({
      where: { projectId },
      order: { position: 'ASC', name: 'ASC' },
    });
  }

  async findOne(projectId: number, id: number): Promise<TestSuite> {
    const suite = await this.repo.findOne({ where: { id, projectId } });
    if (!suite) throw new NotFoundException(`TestSuite #${id} not found`);
    return suite;
  }

  async findDefault(projectId: number): Promise<TestSuite | null> {
    return this.repo.findOne({ where: { projectId, isDefault: true } });
  }

  async createDefault(projectId: number): Promise<TestSuite> {
    const suite = this.repo.create({
      name: 'Default TestSuite',
      description: 'Default test suite',
      projectId,
      position: 0,
      isDefault: true,
    });
    return this.repo.save(suite);
  }

  async create(projectId: number, dto: CreateTestSuiteDto): Promise<TestSuite> {
    const suite = this.repo.create({
      ...dto,
      projectId,
      position: dto.position ?? 0,
      isDefault: false,
    });
    return this.repo.save(suite);
  }

  async update(
    projectId: number,
    id: number,
    dto: UpdateTestSuiteDto,
  ): Promise<TestSuite> {
    const suite = await this.findOne(projectId, id);
    if (suite.isDefault && dto.name && dto.name !== suite.name) {
      // Allow renaming default suite but warn? For now just allow.
    }
    Object.assign(suite, dto);
    return this.repo.save(suite);
  }

  async remove(projectId: number, id: number): Promise<void> {
    const suite = await this.findOne(projectId, id);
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
