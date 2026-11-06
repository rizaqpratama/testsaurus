import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { canonicalArtifactStorageKey } from '../../../test-runs/artifact-storage-key';
import { TestRunArtifact } from '../../domain/test-run-artifact.entity';

@Injectable()
export class ServeTestRunArtifactUseCase {
  constructor(
    @InjectRepository(TestRunArtifact)
    private readonly artifactRepo: Repository<TestRunArtifact>,
  ) {}

  /**
   * The filename offered to the browser when an artifact is downloaded. Falls
   * back to the stored key for objects with no artifact row (the bucket also
   * holds files written by other flows).
   */
  async execute(input: { storedKey: string }): Promise<string> {
    const { storedKey } = input;
    const canonical = canonicalArtifactStorageKey(storedKey);
    const artifact = await this.artifactRepo.findOne({ where: { storedName: canonical } });
    return artifact?.originalName || storedKey.split('/').pop() || 'download';
  }
}
