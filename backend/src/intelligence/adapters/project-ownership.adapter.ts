import { Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ProjectOwnershipRegistry, ProjectResourceReference } from '../../identity/public/project-ownership.registry';
import { GenerationProfile } from '../domain/generation-profile.entity';
import { KnowledgeDocument } from '../domain/knowledge-document.entity';
import { AiChatSession } from '../domain/ai-chat-session.entity';
import { AiChatMessage } from '../domain/ai-chat-message.entity';

@Injectable()
export class IntelligenceProjectOwnershipAdapter implements OnModuleInit {
  constructor(private readonly dataSource: DataSource, private readonly registry: ProjectOwnershipRegistry) {}

  onModuleInit(): void {
    for (const kind of ['GenerationProfile', 'KnowledgeDocument', 'AiChatSession', 'AiChatMessage'] as const) {
      this.registry.register(kind, (reference) => this.resolve(reference));
    }
  }

  private async resolve(reference: ProjectResourceReference): Promise<number | null> {
    const id = reference.id;
    switch (reference.kind) {
      case 'GenerationProfile': {
        const row = await this.dataSource.getRepository(GenerationProfile).findOne({ where: { id }, select: ['projectId'] });
        return row?.projectId ?? null;
      }
      case 'KnowledgeDocument': {
        const row = await this.dataSource.getRepository(KnowledgeDocument).findOne({ where: { id }, select: ['projectId'] });
        return row?.projectId ?? null;
      }
      case 'AiChatSession': {
        const row = await this.dataSource.getRepository(AiChatSession).findOne({ where: { id }, select: ['projectId'] });
        return row?.projectId ?? null;
      }
      case 'AiChatMessage': {
        const row = await this.dataSource.getRepository(AiChatMessage).findOne({ where: { id }, relations: ['session'] });
        return row?.session?.projectId ?? null;
      }
      default: return null;
    }
  }
}
