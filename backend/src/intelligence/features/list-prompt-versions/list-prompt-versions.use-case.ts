import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PromptVersion } from '../../domain/prompt-version.entity';

@Injectable()
export class ListPromptVersionsUseCase {
  constructor(
    @InjectRepository(PromptVersion)
    private readonly versionRepo: Repository<PromptVersion>,
  ) {}

  async execute(input: Record<string, never>): Promise<(PromptVersion & { blockCount: number })[]> {
    const versions = await this.versionRepo.find({ relations: ['blocks'], order: { createdAt: 'DESC' } });
    return versions.map((v) => ({ ...v, blockCount: v.blocks?.length ?? 0 }));
  }
}
