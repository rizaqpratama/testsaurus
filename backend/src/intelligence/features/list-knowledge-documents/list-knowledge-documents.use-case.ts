import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { KnowledgeDocument } from '../../domain/knowledge-document.entity';

@Injectable()
export class ListKnowledgeDocumentsUseCase {
  constructor(
    @InjectRepository(KnowledgeDocument)
    private readonly docRepo: Repository<KnowledgeDocument>,
  ) {}

  async execute(input: { projectId: number }): Promise<KnowledgeDocument[]> {
    const { projectId } = input;
    return this.docRepo.find({
      where: { projectId },
      select: ['id', 'projectId', 'name', 'description', 'sourceType', 'sourceUrl', 'contentLength', 'chunkCount', 'indexedAt', 'createdAt', 'updatedAt'],
      order: { createdAt: 'DESC' },
    });
  }
}
