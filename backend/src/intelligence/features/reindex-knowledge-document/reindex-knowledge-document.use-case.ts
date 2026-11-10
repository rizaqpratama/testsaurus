import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { StorageService } from '../../../platform/public/storage.service';
import { KnowledgeDocument } from '../../domain/knowledge-document.entity';
import { ProductKnowledge } from '../../domain/product-knowledge';

@Injectable()
export class ReindexKnowledgeDocumentUseCase {
  constructor(
    @InjectRepository(KnowledgeDocument)
    private readonly docRepo: Repository<KnowledgeDocument>,
    private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly knowledge: ProductKnowledge,
  ) {}

  async execute(input: { id: number; userCreds?: { confluenceToken: string; confluenceBaseUrl: string; confluenceEmail: string | null } }): Promise<{ documentId: number; chunksCreated: number; contentLength: number; indexedAt: string }> {
    const { id, userCreds } = input;
    const doc = await this.docRepo.findOne({ where: { id } });
    if (!doc) throw new NotFoundException(`Knowledge document #${id} not found`);

    let text: string;

    if (doc.sourceType === 'manual') {
      // Re-assemble text from existing chunks
      const rows = await this.dataSource.query<{ content: string }[]>(
        `SELECT content FROM knowledge_chunks WHERE document_id = $1 ORDER BY chunk_index`,
        [id],
      );
      if (!rows.length) throw new BadRequestException('No content to reindex — document has no chunks');
      text = rows.map((r) => r.content).join('\n\n');
    } else if (doc.sourceType === 'file') {
      if (!doc.storedFileKey) throw new BadRequestException('No stored file found for reindex');
      // Re-download from S3 and re-extract
      const url = await this.storage.getPresignedUrl(doc.storedFileKey);
      const res = await fetch(url);
      if (!res.ok) throw new ServiceUnavailableException('Failed to retrieve file from storage');
      const buffer = Buffer.from(await res.arrayBuffer());
      const mime = doc.storedFileKey.endsWith('.pdf') ? 'application/pdf' : 'text/plain';
      text = await this.knowledge.extractTextFromBuffer(buffer, mime, doc.storedFileKey);
    } else {
      // confluence: re-fetch live
      const { baseUrl, authHeader } = this.knowledge.resolveConfluenceCreds(userCreds);
      if (!baseUrl || !authHeader) {
        throw new BadRequestException('Confluence not configured — set your Confluence credentials in Settings → Integrations.');
      }
      const pageId = this.knowledge.parseConfluencePageId(doc.sourceUrl!);
      text = await this.knowledge.fetchConfluencePage(pageId, baseUrl, authHeader);
    }

    await this.knowledge.indexDocument(doc, text);
    const updated = await this.knowledge.findOne(id);
    return {
      documentId: updated.id,
      chunksCreated: updated.chunkCount,
      contentLength: updated.contentLength,
      indexedAt: updated.indexedAt!.toISOString(),
    };
  }
}
