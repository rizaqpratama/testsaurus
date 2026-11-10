import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { KnowledgeDocument } from '../../domain/knowledge-document.entity';
import { ProductKnowledge } from '../../domain/product-knowledge';

@Injectable()
export class CreateKnowledgeDocumentFromConfluenceUseCase {
  constructor(
    @InjectRepository(KnowledgeDocument)
    private readonly docRepo: Repository<KnowledgeDocument>,
    private readonly knowledge: ProductKnowledge,
  ) {}

  async execute(input: { projectId: number; name: string; description: string | undefined; url: string; userCreds?: { confluenceToken: string; confluenceBaseUrl: string; confluenceEmail: string | null } }): Promise<KnowledgeDocument> {
    const { projectId, name, description, url, userCreds } = input;
    const { baseUrl, authHeader } = this.knowledge.resolveConfluenceCreds(userCreds);
    if (!baseUrl || !authHeader) {
      throw new BadRequestException(
        'Confluence is not configured. Set your Confluence Base URL and Personal Access Token in Settings → Integrations.',
      );
    }
    const pageId = this.knowledge.parseConfluencePageId(url);
    const text = await this.knowledge.fetchConfluencePage(pageId, baseUrl, authHeader);

    const doc = await this.docRepo.save(
      this.docRepo.create({
        projectId,
        name,
        description: description ?? null,
        sourceType: 'confluence',
        sourceUrl: url,
        storedFileKey: null,
        contentLength: 0,
        chunkCount: 0,
        indexedAt: null,
      }),
    );
    await this.knowledge.indexDocument(doc, text);
    return this.knowledge.findOne(doc.id);
  }
}
