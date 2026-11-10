import { Logger } from '@nestjs/common';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { Parser, AstBuilder, GherkinClassicTokenMatcher } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
import { z } from 'zod';

export interface RawProposal {
  title: string;
  content: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
}

const ProposedTestCaseSchema = z.array(
  z.object({
    title: z.string().min(1),
    content: z.string().min(1),
    priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  }),
);

const logger = new Logger('GherkinUtils');

export function validateGherkin(content: string): boolean {
  try {
    const parser = new Parser(new AstBuilder(IdGenerator.uuid()), new GherkinClassicTokenMatcher());
    parser.parse(`Feature: Validation\n${content}`);
    return true;
  } catch {
    return false;
  }
}

export async function fixGherkin(
  llm: BaseChatModel,
  title: string,
  content: string,
): Promise<string | null> {
  try {
    // Prevent nested fixer model output from leaking into outer chat stream callbacks.
    const response = await llm.invoke(
      `The following Gherkin scenario has a syntax error. Fix it so it is valid Gherkin.
Rules:
- Keep the original intent and steps intact.
- Do NOT add a Feature: or Background: line.
- Start directly with Scenario: or Scenario Outline:
- Use proper 2-space indentation.
- Return ONLY the corrected Gherkin, no explanation or markdown fences.

Title: ${title}
Content:
${content}`,
      { callbacks: [] },
    );
    const fixed = (typeof response.content === 'string' ? response.content : '').trim();
    if (!fixed || !validateGherkin(fixed)) return null;
    return fixed;
  } catch (err: any) {
    logger.warn(`fixGherkin failed: ${err.message}`);
    return null;
  }
}

export function extractBackground(content: string): string | null {
  const lines = content.split('\n');
  let inBackground = false;
  const steps: string[] = [];
  for (const line of lines) {
    if (/^\s*Background\s*:/i.test(line)) { inBackground = true; continue; }
    if (inBackground) {
      if (/^\s*Scenario(?:\s+Outline)?\s*:/i.test(line)) break;
      if (line.trim()) steps.push(line);
    }
  }
  return steps.length > 0 ? steps.join('\n').trim() : null;
}

export function stripGherkinHeaders(content: string): string {
  const lines = content.split('\n');
  const result: string[] = [];
  let skipBackground = false;
  for (const line of lines) {
    if (/^\s*Feature\s*:/i.test(line)) continue;
    if (/^\s*Background\s*:/i.test(line)) { skipBackground = true; continue; }
    if (skipBackground) {
      if (/^\s*Scenario(?:\s+Outline)?\s*:/i.test(line)) { skipBackground = false; result.push(line); }
      continue;
    }
    result.push(line);
  }
  return result.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function parseProposed(raw: string): RawProposal[] {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err: any) {
    logger.warn(`Failed to parse LLM JSON response: ${err.message}\nRaw: ${cleaned.slice(0, 200)}`);
    return [];
  }

  const result = ProposedTestCaseSchema.safeParse(parsed);
  if (!result.success) {
    logger.warn(`LLM response failed schema validation: ${result.error.message}`);
    return [];
  }

  return result.data.map((item) => ({
    title: item.title.trim(),
    content: item.content.trim(),
    priority: item.priority,
  }));
}

export function buildPrompt(
  acText: string,
  existingContext: string,
  profileContent?: string,
  knowledgeContext?: string,
  folderBackground?: string,
): string {
  const profileSection = profileContent
    ? `\nProject-specific guidelines (follow these precisely):\n${profileContent}\n`
    : '';
  const knowledgeSection = knowledgeContext
    ? `\nRelevant product knowledge (use this to inform edge cases, domain terminology, and business rules):\n${knowledgeContext}\n`
    : '';
  const backgroundSection = folderBackground
    ? `\nShared folder background (these Given steps are already applied to every scenario in this folder — do NOT repeat them in individual scenarios):\n${folderBackground}\n`
    : '';
  const existingSection = existingContext
    ? `\nExisting test cases in this project (do NOT duplicate these):\n${existingContext}\n`
    : '';

  return `You are a QA engineer writing Gherkin test cases for a software project.
${profileSection}${knowledgeSection}${backgroundSection}
Acceptance Criteria:
${acText}
${existingSection}
Generate Gherkin scenarios that fully cover all acceptance criteria above.
Rules:
- Do NOT include a Feature: line — the project structure provides that context.
- Do NOT include a Background: section — shared preconditions are managed at the folder level separately.
- Start content with Scenario: or Scenario Outline: followed by the steps (Given/When/Then/And/But).
- For data-driven tests, use Scenario Outline: with an Examples: table.
- One scenario per distinct acceptance criterion
- Do not duplicate the existing test cases listed above
- Return ONLY a valid JSON array with no markdown code fences, no explanation:
  [{ "title": string, "content": string, "priority": "low"|"medium"|"high"|"critical" }]`;
}

export function buildRefinementPrompt(
  acText: string,
  feedback: string,
  existingSection: string,
  profileContent?: string,
  knowledgeContext?: string,
  folderBackground?: string,
): string {
  const profileSection = profileContent ? `\nGuidelines:\n${profileContent}\n` : '';
  const knowledgeSection = knowledgeContext ? `\nProduct knowledge:\n${knowledgeContext}\n` : '';
  const backgroundSection = folderBackground
    ? `\nShared folder background (do NOT repeat these steps in individual scenarios):\n${folderBackground}\n`
    : '';

  return `You are a QA engineer refining Gherkin test cases based on user feedback.
${profileSection}${knowledgeSection}${backgroundSection}
Original acceptance criteria:
${acText}

Current proposals:
${existingSection}

User feedback: ${feedback}

Revise the proposals to address the feedback. You may modify, add, or remove scenarios.
Rules:
- Do NOT include Feature: or Background: lines.
- Start each scenario with Scenario: or Scenario Outline:
- For data-driven tests use Scenario Outline: with an Examples: table.
- Return ONLY a valid JSON array with no markdown fences:
  [{ "title": string, "content": string, "priority": "low"|"medium"|"high"|"critical" }]`;
}
