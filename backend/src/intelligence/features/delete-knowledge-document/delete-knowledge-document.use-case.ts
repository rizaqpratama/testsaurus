import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StorageService } from '../../../platform/public/storage.service';
import { KnowledgeDocument } from '../../domain/knowledge-document.entity';

@Injectable()
export class DeleteKnowledgeDocumentUseCase {
  private readonly logger = new Logger(DeleteKnowledgeDocumentUseCase.name);

  constructor(
    @InjectRepository(KnowledgeDocument)
    private readonly docRepo: Repository<KnowledgeDocument>,
    private readonly storage: StorageService,
  ) {}

  async execute(input: { id: number }): Promise<void> {
    const { id } = input;
    const doc = await this.docRepo.findOne({ where: { id } });
    if (!doc) throw new NotFoundException(`Knowledge document #${id} not found`);
    if (doc.storedFileKey) {
      await this.storage.delete(doc.storedFileKey).catch((err) =>
        this.logger.warn(`Failed to delete S3 file ${doc.storedFileKey}: ${err.message}`),
      );
    }
    await this.docRepo.remove(doc);
  }
}
