import { Injectable } from '@nestjs/common';
import { ProductKnowledge } from '../../domain/product-knowledge';

@Injectable()
export class GetKnowledgeDocumentContentUseCase {
  constructor(private readonly knowledge: ProductKnowledge) {}

  execute(input: { id: number }): Promise<{ content: string }> {
    const { id } = input;
    return this.knowledge.getContent(id);
  }
}
