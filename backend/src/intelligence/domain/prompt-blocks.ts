import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PromptVersion } from './prompt-version.entity';
import { PromptBlock } from './prompt-block.entity';
import { BASE_SKILL, PROMPT_SKILLS, PROMPT_VERSION } from '../../ai-chat/prompt-skills';

const CACHE_TTL_MS = 60_000;

const BLOCK_ORDER: string[] = ['base', 'core', 'generation', 'pageGuidance', 'knowledge', 'deletion', 'editing'];

@Injectable()
export class PromptBlocks {
  private readonly logger = new Logger(PromptBlocks.name);

  private cache: { blocks: Record<string, string>; expiresAt: number } | null = null;

  constructor(
    @InjectRepository(PromptVersion)
    private readonly versionRepo: Repository<PromptVersion>,
    @InjectRepository(PromptBlock)
    private readonly blockRepo: Repository<PromptBlock>,
  ) {}

  async onModuleInit() {
    await this.seedFromDefaults();
  }

  async seedFromDefaults(): Promise<void> {
    const count = await this.versionRepo.count();
    if (count > 0) return;

    this.logger.log(`Seeding prompt version ${PROMPT_VERSION} from defaults`);

    const version = this.versionRepo.create({ label: PROMPT_VERSION, isActive: true });
    const saved = await this.versionRepo.save(version);

    const blockDefs: { key: string; content: string }[] = [
      { key: 'base', content: BASE_SKILL },
      ...Object.entries(PROMPT_SKILLS).map(([key, content]) => ({ key, content })),
    ];

    const blocks = blockDefs.map(({ key, content }, idx) =>
      this.blockRepo.create({
        versionId: saved.id,
        key,
        content,
        position: BLOCK_ORDER.indexOf(key) >= 0 ? BLOCK_ORDER.indexOf(key) : idx + 10,
      }),
    );

    await this.blockRepo.save(blocks);
  }

  async getActiveBlocks(): Promise<Record<string, string> | null> {
    const now = Date.now();
    if (this.cache && this.cache.expiresAt > now) {
      return this.cache.blocks;
    }

    try {
      const version = await this.versionRepo.findOne({
        where: { isActive: true },
        relations: ['blocks'],
      });

      if (!version) return null;

      const blocks: Record<string, string> = {};
      for (const block of version.blocks) {
        blocks[block.key] = block.content;
      }

      this.cache = { blocks, expiresAt: now + CACHE_TTL_MS };
      return blocks;
    } catch (err) {
      this.logger.error('Failed to load active prompt blocks from DB', err);
      return null;
    }
  }

  invalidateCache(): void {
    this.cache = null;
  }

  async findOne(id: number): Promise<PromptVersion> {
    const version = await this.versionRepo.findOne({ where: { id }, relations: ['blocks'] });
    if (!version) throw new NotFoundException(`Prompt version ${id} not found`);
    version.blocks.sort((a, b) => a.position - b.position);
    return version;
  }
}
