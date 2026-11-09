import { Injectable } from '@nestjs/common';
import { CreateKnowledgeDocumentDto } from '../../domain/create-knowledge-document.dto';
import { KnowledgeDocument } from '../../domain/knowledge-document.entity';
import { ProductKnowledge } from '../../domain/product-knowledge';

@Injectable()
export class CreateKnowledgeDocumentFromTextUseCase {
  constructor(private readonly knowledge: ProductKnowledge) {}

  execute(input: { projectId: number; dto: CreateKnowledgeDocumentDto }): Promise<KnowledgeDocument> {
    const { projectId, dto } = input;
    return this.knowledge.createFromText(projectId, dto);
  }
}
