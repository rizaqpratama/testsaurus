import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { extname } from 'path';
import { DataSource, Repository } from 'typeorm';
import { EmbeddingService } from './embedding/embedding.service';
import { SystemIntegrationCredentialsFacade } from '../../identity/public/system-integration-credentials.facade';
import { StorageService } from '../../platform/public/storage.service';
import { ConfluenceHtmlParser } from './confluence-html-parser';
import { CreateKnowledgeDocumentDto } from './create-knowledge-document.dto';
import { KnowledgeDocument } from './knowledge-document.entity';
// pdf-parse v1 exports its function as module.exports directly
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse: (buffer: Buffer) => Promise<{ text: string }> = require('pdf-parse');

// ── Chunking constants ────────────────────────────────────────────────────────
const CHUNK_SIZE = 1500;
const OVERLAP = 200;
const MIN_CHUNK = 100;

export interface KnowledgeChunkResult {
  content: string;
  documentId: number;
  documentName: string;
}

@Injectable()
export class ProductKnowledge implements OnModuleInit {
  private readonly logger = new Logger(ProductKnowledge.name);
  private readonly confluenceBaseUrl: string | null;
  private readonly confluenceAuthHeader: string | null;
  private readonly confluenceParser = new ConfluenceHtmlParser();

  constructor(
    @InjectRepository(KnowledgeDocument)
    private readonly docRepo: Repository<KnowledgeDocument>,
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly embeddingService: EmbeddingService,
    private readonly credentials: SystemIntegrationCredentialsFacade,
  ) {
    const base =
      config.get<string>('CONFLUENCE_BASE_URL') ||
      config.get<string>('JIRA_BASE_URL') ||
      null;
    const bot = this.credentials.atlassianBot();
    const email = bot.email || null;
    const token = bot.token || null;
    this.confluenceBaseUrl = base ? base.replace(/\/$/, '') : null;
    this.confluenceAuthHeader =
      email && token
        ? `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`
        : null;
  }

  async onModuleInit(): Promise<void> {
    // The vector column type is created by the embedding service's extension setup.
    await this.embeddingService.ready();
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS knowledge_chunks (
          id          SERIAL PRIMARY KEY,
          document_id INTEGER NOT NULL
                      REFERENCES knowledge_documents(id) ON DELETE CASCADE,
          chunk_index INTEGER NOT NULL,
          content     TEXT NOT NULL,
          embedding   vector(768),
          UNIQUE (document_id, chunk_index)
        )
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_kc_embedding
          ON knowledge_chunks
          USING hnsw (embedding vector_cosine_ops)
      `);
      this.logger.log('knowledge_chunks table ready');
    } catch (err: any) {
      this.logger.warn(`knowledge_chunks table init failed: ${err.message}`);
    }
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────

  async findOne(id: number): Promise<KnowledgeDocument> {
    const doc = await this.docRepo.findOne({
      where: { id },
      select: ['id', 'projectId', 'name', 'description', 'sourceType', 'sourceUrl', 'storedFileKey', 'contentLength', 'chunkCount', 'indexedAt', 'createdAt', 'updatedAt'],
    });
    if (!doc) throw new NotFoundException(`Knowledge document #${id} not found`);
    return doc;
  }

  async createFromText(
    projectId: number,
    dto: CreateKnowledgeDocumentDto,
  ): Promise<KnowledgeDocument> {
    if (!dto.content?.trim()) throw new BadRequestException('content is required');
    const doc = await this.docRepo.save(
      this.docRepo.create({
        projectId,
        name: dto.name,
        description: dto.description ?? null,
        sourceType: 'manual',
        sourceUrl: null,
        storedFileKey: null,
        contentLength: 0,
        chunkCount: 0,
        indexedAt: null,
      }),
    );
    await this.indexDocument(doc, dto.content.trim());
    return this.findOne(doc.id);
  }

  async getContent(id: number): Promise<{ content: string }> {
    const doc = await this.docRepo.findOne({ where: { id } });
    if (!doc) throw new NotFoundException(`Knowledge document #${id} not found`);

    const rows = await this.dataSource.query<{ content: string }[]>(
      `SELECT content FROM knowledge_chunks WHERE document_id = $1 ORDER BY chunk_index`,
      [id],
    );
    if (!rows.length) return { content: '' };

    // Re-assemble: chunks overlap by OVERLAP chars, so trim the overlap from each subsequent chunk
    let assembled = rows[0].content;
    for (let i = 1; i < rows.length; i++) {
      const prev = rows[i - 1].content;
      const curr = rows[i].content;
      // Find where current chunk continues after overlap with previous
      const overlapText = prev.slice(-OVERLAP);
      const idx = curr.indexOf(overlapText);
      if (idx === 0) {
        assembled += '\n\n' + curr.slice(OVERLAP).trimStart();
      } else {
        assembled += '\n\n' + curr;
      }
    }
    return { content: assembled };
  }

  async restoreContent(id: number, content: string): Promise<void> {
    const doc = await this.docRepo.findOne({ where: { id } });
    if (!doc) throw new NotFoundException(`Knowledge document #${id} not found`);
    await this.indexDocument(doc, content);
  }

  // ── RAG retrieval (called by TestCaseGeneration) ─────────────────────────

  async searchChunks(
    projectId: number,
    queryText: string,
    limit = 3,
  ): Promise<KnowledgeChunkResult[]> {
    if (!this.embeddingService.isEnabled) return [];

    const embedding = await this.embeddingService.generateEmbedding(queryText);
    if (!embedding) return [];

    const vectorLiteral = `[${embedding.join(',')}]`;
    // Strip non-word characters so plainto_tsquery never throws
    const bm25Query = queryText.replace(/[^\w\s]/g, ' ').trim();

    if (!bm25Query) {
      // Pure vector fallback when query has no text tokens
      return this.dataSource.query<KnowledgeChunkResult[]>(
        `SELECT kc.content, kd.id AS "documentId", kd.name AS "documentName"
         FROM knowledge_chunks kc
         JOIN knowledge_documents kd ON kc.document_id = kd.id
         WHERE kd."projectId" = $2 AND kc.embedding IS NOT NULL
         ORDER BY kc.embedding <=> $1::vector
         LIMIT $3`,
        [vectorLiteral, projectId, limit],
      );
    }

    // Hybrid: 70% vector similarity + 30% BM25 (ts_rank via inline tsvector)
    return this.dataSource.query<KnowledgeChunkResult[]>(
      `SELECT kc.content, kd.id AS "documentId", kd.name AS "documentName"
       FROM knowledge_chunks kc
       JOIN knowledge_documents kd ON kc.document_id = kd.id
       WHERE kd."projectId" = $2 AND kc.embedding IS NOT NULL
       ORDER BY (
         0.7 * (1 - (kc.embedding <=> $1::vector)) +
         0.3 * ts_rank(to_tsvector('english', kc.content), plainto_tsquery('english', $4))
       ) DESC
       LIMIT $3`,
      [vectorLiteral, projectId, limit, bm25Query],
    );
  }

  // ── Indexing pipeline ─────────────────────────────────────────────────────

  async indexDocument(doc: KnowledgeDocument, text: string): Promise<void> {
    const chunks = this.chunkText(text);

    // Delete existing chunks for this document
    await this.dataSource.query(
      `DELETE FROM knowledge_chunks WHERE document_id = $1`,
      [doc.id],
    );

    // Insert new chunks
    for (let i = 0; i < chunks.length; i++) {
      let embedding: number[] | null = null;
      if (this.embeddingService.isEnabled) {
        embedding = await this.embeddingService.generateEmbedding(chunks[i]);
      }
      const vectorValue = embedding ? `[${embedding.join(',')}]` : null;
      await this.dataSource.query(
        `
        INSERT INTO knowledge_chunks (document_id, chunk_index, content, embedding)
        VALUES ($1, $2, $3, $4::vector)
        ON CONFLICT (document_id, chunk_index) DO UPDATE
          SET content = EXCLUDED.content, embedding = EXCLUDED.embedding
        `,
        [doc.id, i, chunks[i], vectorValue],
      );
    }

    // Update document counters
    await this.docRepo.update(doc.id, {
      contentLength: text.length,
      chunkCount: chunks.length,
      indexedAt: new Date(),
    });
  }

  // ── Text chunking ─────────────────────────────────────────────────────────

  private chunkText(text: string): string[] {
    // Normalize whitespace
    const normalized = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

    if (normalized.length <= CHUNK_SIZE) {
      return normalized.length >= MIN_CHUNK ? [normalized] : [];
    }

    const chunks: string[] = [];
    let start = 0;

    while (start < normalized.length) {
      let end = start + CHUNK_SIZE;

      if (end < normalized.length) {
        // Try to break at paragraph boundary within last 300 chars
        const window = normalized.slice(Math.max(start, end - 300), end);
        const paraIdx = window.lastIndexOf('\n\n');
        if (paraIdx !== -1) {
          end = Math.max(start, end - 300) + paraIdx;
        } else {
          const lineIdx = window.lastIndexOf('\n');
          if (lineIdx !== -1) {
            end = Math.max(start, end - 300) + lineIdx;
          } else {
            const sentIdx = window.lastIndexOf('. ');
            if (sentIdx !== -1) {
              end = Math.max(start, end - 300) + sentIdx + 1;
            }
          }
        }
      }

      const chunk = normalized.slice(start, end).trim();
      if (chunk.length >= MIN_CHUNK) {
        chunks.push(chunk);
      }
      start = end - OVERLAP;
    }

    return chunks;
  }

  // ── File extraction ───────────────────────────────────────────────────────

  async extractTextFromBuffer(
    buffer: Buffer,
    mimeType: string,
    filename: string,
  ): Promise<string> {
    const ext = extname(filename).toLowerCase();
    if (mimeType === 'application/pdf' || ext === '.pdf') {
      return this.extractPdfText(buffer);
    }
    if (
      mimeType.startsWith('text/') ||
      ext === '.txt' ||
      ext === '.md' ||
      ext === '.markdown'
    ) {
      return buffer.toString('utf-8');
    }
    throw new BadRequestException(
      `Unsupported file type "${ext}". Accepted: .txt, .md, .pdf`,
    );
  }

  private async extractPdfText(buffer: Buffer): Promise<string> {
    try {
      const data = await pdfParse(buffer);
      const text = data.text?.trim();
      if (!text || text.length < 10) {
        throw new BadRequestException(
          'PDF appears to be image-only or empty — use a text-based PDF',
        );
      }
      return text;
    } catch (err: any) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(`PDF parsing failed: ${err.message}`);
    }
  }

  // ── Confluence ────────────────────────────────────────────────────────────

  resolveConfluenceCreds(userCreds?: { confluenceToken: string; confluenceBaseUrl: string; confluenceEmail: string | null }): { baseUrl: string | null; authHeader: string | null } {
    if (userCreds?.confluenceToken && userCreds?.confluenceBaseUrl) {
      const base = userCreds.confluenceBaseUrl.replace(/\/$/, '');
      const isCloud = base.includes('.atlassian.net');
      const authHeader = isCloud && userCreds.confluenceEmail
        ? `Basic ${Buffer.from(`${userCreds.confluenceEmail}:${userCreds.confluenceToken}`).toString('base64')}`
        : `Bearer ${userCreds.confluenceToken}`;
      return { baseUrl: base, authHeader };
    }
    return { baseUrl: this.confluenceBaseUrl, authHeader: this.confluenceAuthHeader };
  }

  parseConfluencePageId(url: string): string {
    const newFormat = url.match(/\/pages\/(\d+)/);
    if (newFormat) return newFormat[1];

    try {
      const legacy = new URL(url).searchParams.get('pageId');
      if (legacy && /^\d+$/.test(legacy)) return legacy;
    } catch {
      // fall through
    }

    throw new BadRequestException(
      'Cannot extract Confluence page ID from URL. ' +
        'Expected: /wiki/spaces/SPACE/pages/123456789/Title or ?pageId=123456789',
    );
  }

  async fetchConfluencePage(pageId: string, baseUrl: string, authHeader: string): Promise<string> {
    const url = `${baseUrl}/wiki/rest/api/content/${pageId}?expand=body.storage`;
    let res: Response;
    try {
      res = await fetch(url, {
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
        },
      });
    } catch (err: any) {
      throw new ServiceUnavailableException(`Confluence request failed (URL: ${url}): ${err.message}`);
    }

    if (res.status === 401) throw new ServiceUnavailableException('Confluence authentication failed — check your email and API token in Settings → Integrations.');
    if (res.status === 403) throw new ServiceUnavailableException('Confluence access denied — your account may not have permission to read this page.');
    if (res.status === 404) throw new NotFoundException(`Confluence page ${pageId} not found — verify the URL and that your account can access it.`);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new ServiceUnavailableException(`Confluence API returned ${res.status}: ${text.slice(0, 200)}`);
    }

    const body = await res.json() as { body?: { storage?: { value?: string } }; title?: string };
    const rawHtml: string = body?.body?.storage?.value ?? '';
    const title: string = body?.title ?? '';
    return `# ${title}\n\n${this.confluenceParser.convert(rawHtml)}`;
  }

}
