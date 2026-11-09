import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UpdateKnowledgeDocumentDto } from './update-knowledge-document.dto';
import { KnowledgeDocument } from '../../domain/knowledge-document.entity';
import { ProductKnowledge } from '../../domain/product-knowledge';

@Injectable()
export class UpdateKnowledgeDocumentUseCase {
  constructor(
    @InjectRepository(KnowledgeDocument)
    private readonly docRepo: Repository<KnowledgeDocument>,
    private readonly knowledge: ProductKnowledge,
  ) {}

  async execute(input: { id: number; dto: UpdateKnowledgeDocumentDto }): Promise<KnowledgeDocument> {
    const { id, dto } = input;
    const doc = await this.docRepo.findOne({ where: { id } });
    if (!doc) throw new NotFoundException(`Knowledge document #${id} not found`);

    if (dto.name !== undefined) doc.name = dto.name;
    if (dto.description !== undefined) doc.description = dto.description;
    await this.docRepo.save(doc);

    // Re-index when content is provided for manual documents
    if (dto.content && doc.sourceType === 'manual') {
      await this.knowledge.indexDocument(doc, dto.content.trim());
    }

    return this.knowledge.findOne(id);
  }
}
