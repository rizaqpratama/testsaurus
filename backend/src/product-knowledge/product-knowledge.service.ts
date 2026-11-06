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
import { v4 as uuidv4 } from 'uuid';
import { EmbeddingService } from '../embedding/embedding.service';
import { SystemIntegrationCredentialsFacade } from '../identity/public/system-integration-credentials.facade';
import { StorageService } from '../storage/storage.service';
import { ConfluenceHtmlParser } from './confluence-html-parser';
import { CreateKnowledgeDocumentDto } from './dto/create-knowledge-document.dto';
import { UpdateKnowledgeDocumentDto } from './dto/update-knowledge-document.dto';
import { KnowledgeDocument } from '../intelligence/domain/knowledge-document.entity';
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
export class ProductKnowledgeService implements OnModuleInit {
  private readonly logger = new Logger(ProductKnowledgeService.name);
  private readonly confluenceBaseUrl: string | null;
  private readonly confluenceAuthHeader: string | null;
  private readonly confluenceParser = new ConfluenceHtmlParser();

  constructor(
    @InjectRepository(KnowledgeDocument)
    private readonly docRepo: Repository<KnowledgeDocument>,
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly embeddingService: EmbeddingService,
    private readonly storage: StorageService,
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

  async findByProject(projectId: number): Promise<KnowledgeDocument[]> {
    return this.docRepo.find({
      where: { projectId },
      select: ['id', 'projectId', 'name', 'description', 'sourceType', 'sourceUrl', 'contentLength', 'chunkCount', 'indexedAt', 'createdAt', 'updatedAt'],
      order: { createdAt: 'DESC' },
    });
  }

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

  async createFromFile(
    projectId: number,
    name: string,
    description: string | undefined,
    file: Express.Multer.File,
  ): Promise<KnowledgeDocument> {
    const text = await this.extractTextFromBuffer(file.buffer, file.mimetype, file.originalname);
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
    await this.indexDocument(doc, text);
    return this.findOne(doc.id);
  }

  async createFromConfluence(
    projectId: number,
    name: string,
    description: string | undefined,
    url: string,
    userCreds?: { confluenceToken: string; confluenceBaseUrl: string; confluenceEmail: string | null },
  ): Promise<KnowledgeDocument> {
    const { baseUrl, authHeader } = this.resolveConfluenceCreds(userCreds);
    if (!baseUrl || !authHeader) {
      throw new BadRequestException(
        'Confluence is not configured. Set your Confluence Base URL and Personal Access Token in Settings → Integrations.',
      );
    }
    const pageId = this.parseConfluencePageId(url);
    const text = await this.fetchConfluencePage(pageId, baseUrl, authHeader);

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
    await this.indexDocument(doc, text);
    return this.findOne(doc.id);
  }

  async update(id: number, dto: UpdateKnowledgeDocumentDto): Promise<KnowledgeDocument> {
    const doc = await this.docRepo.findOne({ where: { id } });
    if (!doc) throw new NotFoundException(`Knowledge document #${id} not found`);

    if (dto.name !== undefined) doc.name = dto.name;
    if (dto.description !== undefined) doc.description = dto.description;
    await this.docRepo.save(doc);

    // Re-index when content is provided for manual documents
    if (dto.content && doc.sourceType === 'manual') {
      await this.indexDocument(doc, dto.content.trim());
    }

    return this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    const doc = await this.docRepo.findOne({ where: { id } });
    if (!doc) throw new NotFoundException(`Knowledge document #${id} not found`);
    if (doc.storedFileKey) {
      await this.storage.delete(doc.storedFileKey).catch((err) =>
        this.logger.warn(`Failed to delete S3 file ${doc.storedFileKey}: ${err.message}`),
      );
    }
    await this.docRepo.remove(doc);
  }

  async reindex(id: number, userCreds?: { confluenceToken: string; confluenceBaseUrl: string; confluenceEmail: string | null }): Promise<{ documentId: number; chunksCreated: number; contentLength: number; indexedAt: string }> {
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
      text = await this.extractTextFromBuffer(buffer, mime, doc.storedFileKey);
    } else {
      // confluence: re-fetch live
      const { baseUrl, authHeader } = this.resolveConfluenceCreds(userCreds);
      if (!baseUrl || !authHeader) {
        throw new BadRequestException('Confluence not configured — set your Confluence credentials in Settings → Integrations.');
      }
      const pageId = this.parseConfluencePageId(doc.sourceUrl!);
      text = await this.fetchConfluencePage(pageId, baseUrl, authHeader);
    }

    await this.indexDocument(doc, text);
    const updated = await this.findOne(id);
    return {
      documentId: updated.id,
      chunksCreated: updated.chunkCount,
      contentLength: updated.contentLength,
      indexedAt: updated.indexedAt!.toISOString(),
    };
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

  // ── RAG retrieval (called by AiGenerationService) ─────────────────────────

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

  private async indexDocument(doc: KnowledgeDocument, text: string): Promise<void> {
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

  private async extractTextFromBuffer(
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

  private resolveConfluenceCreds(userCreds?: { confluenceToken: string; confluenceBaseUrl: string; confluenceEmail: string | null }): { baseUrl: string | null; authHeader: string | null } {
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

  private parseConfluencePageId(url: string): string {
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

  private async fetchConfluencePage(pageId: string, baseUrl: string, authHeader: string): Promise<string> {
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
