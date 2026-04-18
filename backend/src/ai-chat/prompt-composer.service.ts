import { Injectable, Logger } from '@nestjs/common';
import { BASE_SKILL, PROMPT_SKILLS, PROMPT_VERSION } from './prompt-skills';

interface ComposeInput {
  userMessage: string;
  pathname?: string;
}

@Injectable()
export class PromptComposerService {
  private readonly logger = new Logger(PromptComposerService.name);

  compose(input: ComposeInput): string {
    const msg = (input.userMessage || '').toLowerCase();
    const p = (input.pathname || '').toLowerCase();

    const selected = new Set<string>(['core', 'knowledge']);

    if (this.isGenerationIntent(msg) || this.isRefinementIntent(msg)) selected.add('generation');
    if (this.isPageGuidanceIntent(msg, p)) selected.add('pageGuidance');
    if (this.isDeletionIntent(msg)) selected.add('deletion');

    const skillKeys = [...selected];
    this.logger.debug(`Prompt v${PROMPT_VERSION} — skills: ${skillKeys.join(', ')}`);

    const sections = [BASE_SKILL];
    for (const key of skillKeys) {
      sections.push(PROMPT_SKILLS[key]);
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
}
