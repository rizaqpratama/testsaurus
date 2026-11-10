import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StorageService } from '../../../platform/public/storage.service';
import { assertAllowedArtifactUpload, canonicalArtifactMimeType } from '../../domain/artifact-file-types';
import { TestRunArtifact } from '../../domain/test-run-artifact.entity';
import { TestRunItem } from '../../domain/test-run-item.entity';

@Injectable()
export class UploadTestRunArtifactUseCase {
  private readonly logger = new Logger(UploadTestRunArtifactUseCase.name);

  constructor(
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunArtifact)
    private readonly artifactRepo: Repository<TestRunArtifact>,
    private readonly storage: StorageService,
  ) {}

  async execute(input: { itemId: number; file: Express.Multer.File; key: string; stepIndex?: number | null }): Promise<TestRunArtifact> {
    const { itemId, file, key, stepIndex = null } = input;
    assertAllowedArtifactUpload(file);
    const item = await this.itemRepo.findOne({ where: { id: itemId } });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    // Record the MIME type our own policy assigns to this extension, not the
    // one the client declared — so the stored row matches what the serve route
    // will actually send.
    const mimeType = canonicalArtifactMimeType(file.originalname) ?? 'application/octet-stream';
    this.logger.log(
      `Uploading artifact itemId=${itemId} key="${key}" originalName="${file.originalname}" size=${file.size} declaredMimeType="${file.mimetype}" storedMimeType="${mimeType}" stepIndex=${stepIndex ?? 'null'}`,
    );
    await this.storage.upload(file.buffer, key, mimeType);

    const artifact = this.artifactRepo.create({
      testRunItemId: itemId,
      testRunIngestId: null,
      originalName: file.originalname,
      storedName: key,
      mimeType,
      size: file.size,
      stepIndex,
    });
    const saved = await this.artifactRepo.save(artifact);
    this.logger.log(
      `Saved artifact row artifactId=${saved.id} itemId=${itemId} key="${saved.storedName}"`,
    );
    return saved;
  }
}
