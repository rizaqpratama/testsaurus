import {
  Injectable,
  Logger,
  OnModuleInit,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { PromptVersion } from './prompt-version.entity';
import { PromptBlock } from './prompt-block.entity';
import { BASE_SKILL, PROMPT_SKILLS, PROMPT_VERSION } from '../ai-chat/prompt-skills';
import { UpdatePromptBlockDto } from './dto/update-prompt-block.dto';
import { WorkflowDefinitionEntity } from '../workflows/entities/workflow-definition.entity';
import { WorkflowNodePromptBindingEntity } from '../workflows/entities/workflow-node-prompt-binding.entity';

const CACHE_TTL_MS = 60_000;

const BLOCK_ORDER: string[] = ['base', 'core', 'generation', 'pageGuidance', 'knowledge', 'deletion', 'editing'];

@Injectable()
export class PromptTemplatesService implements OnModuleInit {
  private readonly logger = new Logger(PromptTemplatesService.name);

  private cache: { blocks: Record<string, string>; expiresAt: number } | null = null;

  constructor(
    @InjectRepository(PromptVersion)
    private readonly versionRepo: Repository<PromptVersion>,
    @InjectRepository(PromptBlock)
    private readonly blockRepo: Repository<PromptBlock>,
    @InjectRepository(WorkflowDefinitionEntity)
    private readonly workflowDefinitionRepo: Repository<WorkflowDefinitionEntity>,
    @InjectRepository(WorkflowNodePromptBindingEntity)
    private readonly bindingRepo: Repository<WorkflowNodePromptBindingEntity>,
    private readonly dataSource: DataSource,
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

  async listVersions(): Promise<(PromptVersion & { blockCount: number })[]> {
    const versions = await this.versionRepo.find({ relations: ['blocks'], order: { createdAt: 'DESC' } });
    return versions.map((v) => ({ ...v, blockCount: v.blocks?.length ?? 0 }));
  }

  async findOne(id: number): Promise<PromptVersion> {
    const version = await this.versionRepo.findOne({ where: { id }, relations: ['blocks'] });
    if (!version) throw new NotFoundException(`Prompt version ${id} not found`);
    version.blocks.sort((a, b) => a.position - b.position);
    return version;
  }

  async cloneVersion(sourceId: number, label: string): Promise<PromptVersion> {
    const source = await this.findOne(sourceId);

    const cloned = this.versionRepo.create({ label, isActive: false });
    const saved = await this.versionRepo.save(cloned);

    const blocks = source.blocks.map((b) =>
      this.blockRepo.create({ versionId: saved.id, key: b.key, content: b.content, position: b.position }),
    );
    await this.blockRepo.save(blocks);

    return this.findOne(saved.id);
  }

  async activateVersion(id: number): Promise<PromptVersion> {
    const target = await this.findOne(id);

    await this.dataSource.transaction(async (em) => {
      await em.createQueryBuilder().update(PromptVersion).set({ isActive: false }).execute();
      await em.update(PromptVersion, { id }, { isActive: true });
    });

    this.invalidateCache();
    target.isActive = true;
    return target;
  }

  async updateBlock(versionId: number, blockId: number, dto: UpdatePromptBlockDto): Promise<PromptBlock> {
    const block = await this.blockRepo.findOne({ where: { id: blockId, versionId } });
    if (!block) throw new NotFoundException(`Block ${blockId} not found in version ${versionId}`);

    block.content = dto.content;
    const saved = await this.blockRepo.save(block);

    const version = await this.versionRepo.findOne({ where: { id: versionId } });
    if (version?.isActive) this.invalidateCache();

    return saved;
  }

  async deleteVersion(id: number): Promise<void> {
    const version = await this.findOne(id);
    if (version.isActive) throw new BadRequestException('Cannot delete the active prompt version');
    await this.versionRepo.remove(version);
  }

  async findWhereUsed(promptTemplateKey: string): Promise<Array<{ workflowType: string; nodeKey: string; promptTemplateKey: string }>> {
    const bindings = await this.bindingRepo.find({ where: { promptTemplateKey } });
    if (!bindings.length) return [];
    const definitions = await this.workflowDefinitionRepo.find();
    const byId = new Map(definitions.map((d) => [d.id, d.workflowType]));
    return bindings
      .map((b) => {
        const workflowType = byId.get(b.workflowDefinitionId);
        if (!workflowType) return null;
        return {
          workflowType,
          nodeKey: b.nodeKey,
          promptTemplateKey: b.promptTemplateKey,
        };
      })
      .filter((v): v is { workflowType: string; nodeKey: string; promptTemplateKey: string } => !!v);
  }
}
