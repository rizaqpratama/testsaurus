import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as path from 'path';
import * as fs from 'fs';
import { TestRun } from './test-run.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { CreateTestRunDto } from './dto/create-test-run.dto';
import { UpdateTestRunDto } from './dto/update-test-run.dto';
import { UpdateTestRunItemDto } from './dto/update-test-run-item.dto';

@Injectable()
export class TestRunsService {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunArtifact)
    private readonly artifactRepo: Repository<TestRunArtifact>,
    @InjectRepository(TestCase)
    private readonly testCaseRepo: Repository<TestCase>,
  ) {}

  async findByProject(projectId: number): Promise<TestRun[]> {
    return this.runRepo.find({
      where: { projectId },
      order: { createdAt: 'DESC' },
      relations: ['items'],
    });
  }

  async findOne(id: number): Promise<TestRun> {
    const run = await this.runRepo.findOne({
      where: { id },
      relations: [
        'items',
        'items.testCase',
        'items.testCase.folder',
        'items.testCase.folder.parent',
        'items.testCase.folder.parent.parent',
        'items.artifacts',
      ],
    });
    if (!run) throw new NotFoundException(`Test run #${id} not found`);
    return run;
  }

  async create(projectId: number, dto: CreateTestRunDto): Promise<TestRun> {
    if (!dto.testCaseIds?.length) {
      throw new BadRequestException('At least one test case must be selected');
    }

    const testCases = await this.testCaseRepo.findByIds(dto.testCaseIds);
    const validIds = new Set(testCases.map((tc) => tc.id));
    const invalid = dto.testCaseIds.filter((id) => !validIds.has(id));
    if (invalid.length) {
      throw new NotFoundException(`Test cases not found: ${invalid.join(', ')}`);
    }

    const run = this.runRepo.create({
      name: dto.name,
      description: dto.description ?? null,
      status: 'not_started',
      projectId,
    });
    const savedRun = await this.runRepo.save(run);

    const items = testCases.map((tc) =>
      this.itemRepo.create({
        testRunId: savedRun.id,
        testCaseId: tc.id,
        executionStatus: 'not_executed',
        assignedTo: null,
        notes: null,
      }),
    );
    await this.itemRepo.save(items);

    return this.findOne(savedRun.id);
  }

  async update(id: number, dto: UpdateTestRunDto): Promise<TestRun> {
    const run = await this.findOne(id);
    Object.assign(run, dto);
    await this.runRepo.save(run);
    return this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    const run = await this.findOne(id);
    // Delete artifact files from disk before removing the run
    for (const item of run.items) {
      for (const artifact of item.artifacts) {
        this.deleteFileFromDisk(artifact.storedName);
      }
    }
    await this.runRepo.remove(run);
  }

  async updateItem(id: number, dto: UpdateTestRunItemDto): Promise<TestRunItem> {
    const item = await this.itemRepo.findOne({
      where: { id },
      relations: ['artifacts', 'testCase', 'testCase.folder'],
    });
    if (!item) throw new NotFoundException(`Test run item #${id} not found`);
    Object.assign(item, dto);
    return this.itemRepo.save(item);
  }

  async uploadArtifact(
    itemId: number,
    file: Express.Multer.File,
    stepIndex: number | null = null,
  ): Promise<TestRunArtifact> {
    const item = await this.itemRepo.findOne({ where: { id: itemId } });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    const artifact = this.artifactRepo.create({
      testRunItemId: itemId,
      originalName: file.originalname,
      storedName: file.filename,
      mimeType: file.mimetype,
      size: file.size,
      stepIndex,
    });
    return this.artifactRepo.save(artifact);
  }

  async deleteArtifact(id: number): Promise<void> {
    const artifact = await this.artifactRepo.findOne({ where: { id } });
    if (!artifact) throw new NotFoundException(`Artifact #${id} not found`);
    this.deleteFileFromDisk(artifact.storedName);
    await this.artifactRepo.remove(artifact);
  }

  private deleteFileFromDisk(storedName: string): void {
    const filePath = path.join(process.cwd(), 'uploads', storedName);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
}
