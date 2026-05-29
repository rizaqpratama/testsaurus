import { Injectable, Logger } from '@nestjs/common';
import { BASE_SKILL, PROMPT_SKILLS, PROMPT_VERSION } from './prompt-skills';
import { PromptTemplatesService } from '../prompt-templates/prompt-templates.service';

interface ComposeInput {
  userMessage: string;
  pathname?: string;
}

@Injectable()
export class PromptComposerService {
  private readonly logger = new Logger(PromptComposerService.name);

  constructor(private readonly promptTemplates: PromptTemplatesService) {}

  async compose(input: ComposeInput): Promise<string> {
    const msg = (input.userMessage || '').toLowerCase();
    const p = (input.pathname || '').toLowerCase();

    const selected = new Set<string>(['core', 'knowledge']);

    if (this.isGenerationIntent(msg) || this.isRefinementIntent(msg)) selected.add('generation');
    if (this.isEditingIntent(msg)) selected.add('editing');
    if (this.isPageGuidanceIntent(msg, p)) selected.add('pageGuidance');
    if (this.isDeletionIntent(msg)) selected.add('deletion');

    const skillKeys = [...selected];

    const dbBlocks = await this.promptTemplates.getActiveBlocks();
    const source = dbBlocks ? 'db' : 'fallback';
    this.logger.debug(`Prompt v${PROMPT_VERSION} — skills: ${skillKeys.join(', ')} (${source})`);

    const baseSkill = dbBlocks?.['base'] ?? BASE_SKILL;
    const sections = [baseSkill];
    for (const key of skillKeys) {
      const block = dbBlocks?.[key] ?? PROMPT_SKILLS[key];
      if (block) sections.push(block);
    }

    return sections.join('\n\n');
  }

  private isGenerationIntent(message: string): boolean {
    const hints = ['generate', 'generation', 'acceptance criteria', 'ac ', 'jira', 'ticket', 'create test case'];
    return hints.some((h) => message.includes(h));
  }

  private isPageGuidanceIntent(message: string, pathname: string): boolean {
    const hints = ['how to use', 'this page', 'where to click', 'guide me', 'how do i'];
    return hints.some((h) => message.includes(h));
  }

  private isRefinementIntent(message: string): boolean {
    const hints = ['refine', 'revise', 'change the proposal', 'update the proposal', 'modify the scenario',
      'add a negative', 'add negative', 'more detail', 'make it more', 'remove scenario', 'remove the last'];
    return hints.some((h) => message.includes(h));
  }

  private isDeletionIntent(message: string): boolean {
    const hints = ['delete', 'remove folder', 'remove test case', 'hapus'];
    return hints.some((h) => message.includes(h));
  }

  private isEditingIntent(message: string): boolean {
    const hints = ['update test case', 'modify test case', 'edit test case', 'improve this test case', 'change test case'];
    return hints.some((h) => message.includes(h));
  }
}
