import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StorageService } from '../../../platform/public/storage.service';
import { TestRunArtifact } from '../../domain/test-run-artifact.entity';

@Injectable()
export class DeleteTestRunArtifactUseCase {
  constructor(
    @InjectRepository(TestRunArtifact)
    private readonly artifactRepo: Repository<TestRunArtifact>,
    private readonly storage: StorageService,
  ) {}

  async execute(input: { id: number }): Promise<void> {
    const { id } = input;
    const artifact = await this.artifactRepo.findOne({ where: { id } });
    if (!artifact) throw new NotFoundException(`Artifact #${id} not found`);
    await this.storage.delete(artifact.storedName);
    await this.artifactRepo.remove(artifact);
  }
}
