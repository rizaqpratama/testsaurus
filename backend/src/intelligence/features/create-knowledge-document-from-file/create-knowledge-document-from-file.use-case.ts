import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { extname } from 'path';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { StorageService } from '../../../platform/public/storage.service';
import { KnowledgeDocument } from '../../domain/knowledge-document.entity';
import { ProductKnowledge } from '../../domain/product-knowledge';

@Injectable()
export class CreateKnowledgeDocumentFromFileUseCase {
  constructor(
    @InjectRepository(KnowledgeDocument)
    private readonly docRepo: Repository<KnowledgeDocument>,
    private readonly storage: StorageService,
    private readonly knowledge: ProductKnowledge,
  ) {}

  async execute(input: { projectId: number; name: string; description: string | undefined; file: Express.Multer.File }): Promise<KnowledgeDocument> {
    const { projectId, name, description, file } = input;
    const text = await this.knowledge.extractTextFromBuffer(file.buffer, file.mimetype, file.originalname);
    const key = `knowledge/${uuidv4()}${extname(file.originalname)}`;
    await this.storage.upload(file.buffer, key, file.mimetype);

    const doc = await this.docRepo.save(
      this.docRepo.create({
        projectId,
        name,
        description: description ?? null,
        sourceType: 'file',
        sourceUrl: file.originalname,
        storedFileKey: key,
        contentLength: 0,
        chunkCount: 0,
        indexedAt: null,
      }),
    );
    await this.knowledge.indexDocument(doc, text);
    return this.knowledge.findOne(doc.id);
  }
}
