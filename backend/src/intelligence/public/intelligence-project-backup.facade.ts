import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { DataSource, Repository } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { StorageService } from '../../platform/public/storage.service';
import { BackupFileMap, BackupRow, IntelligenceBackupParticipant } from '../../test-management/public/project-backup-participants';
import { AiChatFeedback } from '../domain/ai-chat-feedback.entity';
import { AiChatMessage } from '../domain/ai-chat-message.entity';
import { AiChatSession } from '../domain/ai-chat-session.entity';
import { EmbeddingService } from '../domain/embedding/embedding.service';
import { GenerationProfile } from '../domain/generation-profile.entity';
import { KnowledgeDocument } from '../domain/knowledge-document.entity';
import { ProductKnowledge } from '../domain/product-knowledge';

@Injectable()
export class IntelligenceProjectBackupFacade implements IntelligenceBackupParticipant {
  private readonly logger = new Logger(IntelligenceProjectBackupFacade.name);

  constructor(
    @InjectRepository(GenerationProfile) private readonly profiles: Repository<GenerationProfile>,
    @InjectRepository(KnowledgeDocument) private readonly documents: Repository<KnowledgeDocument>,
    @InjectRepository(AiChatSession) private readonly sessions: Repository<AiChatSession>,
    @InjectRepository(AiChatFeedback) private readonly feedback: Repository<AiChatFeedback>,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly knowledge: ProductKnowledge,
    private readonly embeddings: EmbeddingService,
  ) {}

  async exportProject(scope: DatabaseTransactionScope, projectId: number): Promise<{
    profiles: BackupRow[]; knowledgeDocuments: BackupRow[]; sessions: BackupRow[]; feedback: BackupRow[];
  }> {
    return this.transactions.within(scope, async () => {
      const profiles = await this.profiles.find({ where: { projectId }, order: { createdAt: 'ASC' } });
      const docs = await this.documents.find({ where: { projectId }, order: { createdAt: 'ASC' } });
      const sessions = await this.sessions.find({ where: { projectId }, relations: ['messages'], order: { createdAt: 'ASC', messages: { createdAt: 'ASC' } } });
      const feedback = await this.feedback.find({ where: { projectId }, order: { createdAt: 'ASC' } });
      return {
        profiles: profiles.map(item => ({ id: item.id, name: item.name, description: item.description, content: item.content })),
        knowledgeDocuments: docs.map(item => ({ id: item.id, name: item.name, description: item.description,
          sourceType: item.sourceType, sourceUrl: item.sourceUrl, storedFileKey: item.storedFileKey })),
        sessions: sessions.map(item => ({ id: item.id, userId: item.userId, title: item.title,
          messages: (item.messages ?? []).map(message => ({ id: message.id, role: message.role,
            content: message.content, references: message.references, knowledgeReferences: message.knowledgeReferences })) })),
        feedback: feedback.map(item => ({ id: item.id, messageId: item.messageId, sessionId: item.sessionId,
          userId: item.userId, rating: item.rating, payload: item.payload })),
      };
    });
  }

  async attachFiles(documents: BackupRow[]): Promise<BackupFileMap> {
    const files: BackupFileMap = new Map();
    for (const item of documents) {
      const content = await this.knowledge.getContent(item.id).catch(() => ({ content: '' }));
      item.content = content.content;
      item.filePath = null;
      item.mimeType = null;
      if (item.storedFileKey) {
        const stored = await this.storage.getObjectBuffer(item.storedFileKey).catch((err: any) => {
          this.logger.warn(`Backup: skipping missing knowledge file key="${item.storedFileKey}" for doc ${item.id}: ${err?.message ?? err}`);
          return null;
        });
        if (stored) {
          item.filePath = `files/knowledge/${item.id}-${this.safeName(item.name)}${extname(item.sourceUrl || item.storedFileKey)}`;
          item.mimeType = stored.contentType;
          files.set(item.filePath, stored.buffer);
        }
      }
      delete item.storedFileKey;
    }
    return files;
  }

  async clearProject(scope: DatabaseTransactionScope, projectId: number): Promise<void> {
    await this.transactions.within(scope, async () => {
      const em = this.dataSource.manager;
      await em.query(`DELETE FROM ai_chat_feedback WHERE "projectId" = $1`, [projectId]);
      await em.query(`DELETE FROM ai_chat_sessions WHERE "projectId" = $1`, [projectId]);
      await em.query(`DELETE FROM generation_profiles WHERE "projectId" = $1`, [projectId]);
      await em.query(`DELETE FROM knowledge_documents WHERE "projectId" = $1`, [projectId]);
    });
  }

  async restoreProfiles(scope: DatabaseTransactionScope, projectId: number, profiles: BackupRow[]): Promise<void> {
    await this.transactions.within(scope, async () => {
      for (const item of profiles) await this.dataSource.manager.insert(GenerationProfile,
        { projectId, name: item.name, description: item.description, content: item.content });
    });
  }

  async restoreKnowledge(scope: DatabaseTransactionScope, projectId: number, documents: BackupRow[], files: BackupFileMap,
    uploadedKeys: string[], warnings: string[]): Promise<Array<{ id: number; content: string }>> {
    return this.transactions.within(scope, async () => {
      const restored: Array<{ id: number; content: string }> = [];
      for (const item of documents) {
        let storedFileKey: string | null = null;
        if (item.filePath) {
          const fileBuffer = files.get(item.filePath);
          if (!fileBuffer) warnings.push(`Skipped file payload for knowledge document ${item.name}.`);
          else {
            storedFileKey = `knowledge/${randomUUID()}${extname(item.sourceUrl || item.filePath)}`;
            await this.storage.upload(fileBuffer, storedFileKey, item.mimeType || 'application/octet-stream');
            uploadedKeys.push(storedFileKey);
          }
        }
        const inserted = await this.dataSource.manager.insert(KnowledgeDocument, {
          projectId, name: item.name, description: item.description, sourceType: item.sourceType,
          sourceUrl: item.sourceUrl, storedFileKey, contentLength: 0, chunkCount: 0, indexedAt: null,
        });
        restored.push({ id: Number(inserted.identifiers[0].id), content: item.content ?? '' });
      }
      return restored;
    });
  }

  async restoreChat(scope: DatabaseTransactionScope, projectId: number, sessions: BackupRow[], feedback: BackupRow[],
    usersByEmail: Map<string, { id: number }>): Promise<void> {
    await this.transactions.within(scope, async () => {
      const em = this.dataSource.manager;
      const sessionMap = new Map<number, number>();
      const messageMap = new Map<number, number>();
      for (const item of sessions) {
        const user = item.userEmail ? usersByEmail.get(String(item.userEmail).toLowerCase()) : null;
        if (!user) continue;
        const inserted = await em.insert(AiChatSession, { projectId, userId: user.id, title: item.title });
        const newSessionId = Number(inserted.identifiers[0].id);
        sessionMap.set(item.id, newSessionId);
        for (const message of item.messages ?? []) {
          const insertedMessage = await em.insert(AiChatMessage, {
            sessionId: newSessionId, role: message.role, content: message.content,
            references: message.references, knowledgeReferences: message.knowledgeReferences,
          });
          messageMap.set(message.id, Number(insertedMessage.identifiers[0].id));
        }
      }
      for (const item of feedback) {
        const sessionId = sessionMap.get(item.sessionId);
        const user = item.userEmail ? usersByEmail.get(String(item.userEmail).toLowerCase()) : null;
        if (!sessionId || !user) continue;
        await em.insert(AiChatFeedback, {
          messageId: item.messageId ? messageMap.get(item.messageId) ?? null : null,
          sessionId, projectId, userId: user.id, rating: item.rating, payload: item.payload,
        });
      }
    });
  }

  async afterRestore(projectId: number, documents: Array<{ id: number; content: string }>): Promise<void> {
    for (const item of documents) await this.knowledge.restoreContent(item.id, item.content);
    await this.embeddings.reembedProject(projectId);
  }

  private safeName(value: string): string { return value.replace(/[^a-zA-Z0-9._-]/g, '_'); }
}
