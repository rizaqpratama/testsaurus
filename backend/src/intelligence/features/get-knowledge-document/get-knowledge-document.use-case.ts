import { Injectable } from '@nestjs/common';
import { KnowledgeDocument } from '../../domain/knowledge-document.entity';
import { ProductKnowledge } from '../../domain/product-knowledge';

@Injectable()
export class GetKnowledgeDocumentUseCase {
  constructor(private readonly knowledge: ProductKnowledge) {}

  execute(input: { id: number }): Promise<KnowledgeDocument> {
    const { id } = input;
    return this.knowledge.findOne(id);
  }
}
