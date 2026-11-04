import { Injectable } from '@nestjs/common';

export type ProjectResourceKind = 'Folder' | 'TestCase' | 'Tag' | 'TestRun' | 'TestRunItem' | 'TestRunArtifact' | 'TestRunArtifactKey' | 'GenerationProfile' | 'KnowledgeDocument' | 'AiChatSession' | 'AiChatMessage';
export interface ProjectResourceReference { kind: ProjectResourceKind; id?: number; key?: string; }
export type ProjectOwnershipResolver = (reference: ProjectResourceReference) => Promise<number | null>;

/** Owners register lookups during module initialization; Identity owns no foreign persistence. */
@Injectable()
export class ProjectOwnershipRegistry {
  private readonly resolvers = new Map<ProjectResourceKind, ProjectOwnershipResolver>();

  register(kind: ProjectResourceKind, resolver: ProjectOwnershipResolver): void {
    if (this.resolvers.has(kind)) throw new Error(`Project ownership resolver already registered for ${kind}`);
    this.resolvers.set(kind, resolver);
  }

  async resolve(reference: ProjectResourceReference): Promise<number | null> {
    const resolver = this.resolvers.get(reference.kind);
    return resolver ? resolver(reference) : null;
  }
}
