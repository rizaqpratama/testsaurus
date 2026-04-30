import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI } from '@google/genai';
import { wrapGemini } from 'langsmith/wrappers/gemini';
import { Parser, AstBuilder, GherkinClassicTokenMatcher } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
import { z } from 'zod';

const ProposedTestCaseSchema = z.array(
  z.object({
    title: z.string().min(1),
    content: z.string().min(1),
    priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  }),
);
import { EmbeddingService } from '../embedding/embedding.service';
import { JiraService } from '../jira/jira.service';
import { GenerationProfilesService } from '../generation-profiles/generation-profiles.service';
import { ProductKnowledgeService } from '../product-knowledge/product-knowledge.service';
import { TestCasesService } from '../test-cases/test-cases.service';
import { FoldersService } from '../folders/folders.service';

export interface ProposedTestCase {
  title: string;
  content: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  similarExisting: { id: number; refId: string; title: string; similarity: number }[];
}

@Injectable()
export class AiGenerationService {
  private readonly logger = new Logger(AiGenerationService.name);
  private readonly genAI: ReturnType<typeof wrapGemini> | null;
  private readonly MODEL = 'gemini-3-flash-preview';

  constructor(
    config: ConfigService,
    private readonly embeddingService: EmbeddingService,
    private readonly jiraService: JiraService,
    private readonly profilesService: GenerationProfilesService,
    private readonly knowledgeService: ProductKnowledgeService,
    private readonly testCasesService: TestCasesService,
    private readonly foldersService: FoldersService,
  ) {
    const apiKey = config.get<string>('GOOGLE_API_KEY');
    this.genAI = apiKey ? wrapGemini(new GoogleGenAI({ apiKey })) : null;
  }

  get isEnabled(): boolean {
    return this.genAI !== null;
  }

  async generateFromAC(params: {
    projectId: number;
    acText: string;
    ticketRef?: string;
    profileId?: number;
    folderId?: number;
  }): Promise<{ proposals: ProposedTestCase[]; suggestedBackground: string | null }> {
    if (!this.isEnabled) {
      throw new ServiceUnavailableException('AI generation not available — GOOGLE_API_KEY not set');
    }

    const { projectId, acText, profileId, folderId } = params;

    // 1. Fetch generation profile content if selected
    let profileContent: string | undefined;
    if (profileId) {
      try {
        const profile = await this.profilesService.findOne(profileId);
        profileContent = profile.content;
      } catch {
        // profile not found — proceed without it
      }
    }

    // 2. Fetch folder background (shared Given steps) if folder specified
    let folderBackground: string | undefined;
    if (folderId) {
      try {
        const folder = await this.foldersService.findOne(folderId);
        if (folder.background?.trim()) folderBackground = folder.background.trim();
      } catch {
        // folder not found — proceed without background
      }
    }

    // 3. Fetch similar existing TCs for context
    let existingContext = '';
    if (this.embeddingService.isEnabled) {
      const similar = await this.embeddingService.searchByText(projectId, acText, 5);
      if (similar.length > 0) {
        existingContext = similar
          .map((tc) => `Title: ${tc.title}\n---`)
          .join('\n');
      }
    }

    // 4. Retrieve relevant product knowledge chunks (RAG)
    let knowledgeContext: string | undefined;
    try {
      const chunks = await this.knowledgeService.searchChunks(projectId, acText, 3);
      if (chunks.length > 0) {
        knowledgeContext = chunks.map((c) => c.content).join('\n\n---\n\n');
      }
    } catch {
      // knowledge retrieval is best-effort
    }

    // 5. Build prompt
    const prompt = this.buildPrompt(acText, existingContext, profileContent, knowledgeContext, folderBackground);

    // 6. Call Gemini Flash
    let rawJson: string;
    try {
      const result = await this.genAI!.models.generateContent({ model: this.MODEL, contents: prompt });
      rawJson = result.text ?? '';
    } catch (err: any) {
      this.logger.error(`Gemini generation error: ${err.message}`);
      throw new ServiceUnavailableException(`AI generation failed: ${err.message}`);
    }

    // 7. Parse JSON from response
    const rawProposed = this.parseProposed(rawJson);
    if (!rawProposed.length) return { proposals: [], suggestedBackground: null };

    // 7. Extract background from first TC that has one, then strip from all content
    let suggestedBackground: string | null = null;
    const cleaned = rawProposed.map((tc) => {
      const bg = this.extractBackground(tc.content);
      if (bg && !suggestedBackground) suggestedBackground = bg;
      return { ...tc, content: this.stripGherkinHeaders(tc.content) };
    });

    // 8. Validate Gherkin syntax; attempt Gemini fix for malformed proposals
    const validated: typeof cleaned = [];
    for (const tc of cleaned) {
      if (this.validateProposalGherkin(tc.content)) {
        validated.push(tc);
        continue;
      }
      this.logger.warn(`Invalid Gherkin for proposal "${tc.title}" — attempting fix`);
      const fixed = await this.fixGherkinProposal(tc.title, tc.content);
      if (fixed) {
        validated.push({ ...tc, content: fixed });
      } else {
        this.logger.warn(`Could not fix Gherkin for proposal "${tc.title}" — skipping`);
      }
    }

    // 9. Attach similarity warnings per proposed TC
    const proposals: ProposedTestCase[] = [];
    for (const tc of validated) {
      let similarExisting: ProposedTestCase['similarExisting'] = [];
      if (this.embeddingService.isEnabled) {
        const hits = await this.embeddingService.searchByText(
          projectId,
          `${tc.title}\n\n${tc.content}`,
          3,
        );
        similarExisting = hits
          .filter((h) => h.similarity > 0.75)
          .map((h) => ({ id: h.id, refId: h.refId, title: h.title, similarity: h.similarity }));
      }
      proposals.push({ ...tc, similarExisting });
    }

    return { proposals, suggestedBackground };
  }

  async generateFromJira(params: {
    projectId: number;
    ticketId: string;
    profileId?: number;
    jiraCreds?: { token: string; baseUrl: string; userEmail?: string };
  }): Promise<{ ticket: { id: string; summary: string; acceptanceCriteria: string | null; url: string }; proposals: ProposedTestCase[]; suggestedBackground: string | null }> {
    const ticket = await this.jiraService.getTicket(params.ticketId, params.jiraCreds);
    const acText = ticket.acceptanceCriteria || ticket.summary;
    const { proposals, suggestedBackground } = await this.generateFromAC({
      projectId: params.projectId,
      acText,
      ticketRef: params.ticketId,
      profileId: params.profileId,
    });
    return { ticket, proposals, suggestedBackground };
  }

  async generateProfileSuggestion(params: {
    projectId: number;
    prompt: string;
    folderId?: number;
  }): Promise<string> {
    if (!this.isEnabled) {
      throw new ServiceUnavailableException('AI services not available — GOOGLE_API_KEY not set');
    }

    const { projectId, prompt, folderId } = params;
    let patternContext = '';

    if (folderId) {
      const result = await this.testCasesService.findByFolder(folderId, { projectId, limit: 10 }) as any;
      const tcs = result.data;
      if (tcs && tcs.length > 0) {
        patternContext = tcs
          .map((tc: any) => `Title: ${tc.title}\nContent:\n${tc.content.slice(0, 300)}...`)
          .join('\n\n---\n\n');
      }
    }

    const systemPrompt = `You are a QA Architect. Your task is to generate a set of "Generation Profile Guidelines".
These guidelines will be used by an AI to generate Gherkin test cases.
Guidelines should be concise, actionable, and formatted as a list or a set of rules.

Focus on:
- Terminology and naming conventions.
- Tone and style (how detailed the steps should be).
- Specific coverage requirements (e.g., negative scenarios, security, edge cases).
- Gherkin best practices.

${patternContext ? `\nExisting test patterns found in this module:\n${patternContext}\n` : ''}

Generate guidelines based on the following user intent:
"${prompt}"

Return ONLY the plain-text guidelines with no markdown fences, no introduction, and no explanation.`;

    try {
      const result = await this.genAI!.models.generateContent({
        model: this.MODEL,
        contents: systemPrompt,
      });
      return result.text ?? '';
    } catch (err: any) {
      this.logger.error(`Gemini profile suggestion error: ${err.message}`);
      throw new ServiceUnavailableException(`AI suggestion failed: ${err.message}`);
    }
  }

  async refineProposals(params: {
    projectId: number;
    acText: string;
    feedback: string;
    existingProposals: ProposedTestCase[];
    folderId?: number;
    profileId?: number;
  }): Promise<{ proposals: ProposedTestCase[]; suggestedBackground: string | null }> {
    if (!this.isEnabled) {
      throw new ServiceUnavailableException('AI generation not available — GOOGLE_API_KEY not set');
    }

    const { projectId, acText, feedback, existingProposals, folderId, profileId } = params;

    let profileContent: string | undefined;
    if (profileId) {
      try {
        const profile = await this.profilesService.findOne(profileId);
        profileContent = profile.content;
      } catch { /* proceed without profile */ }
    }

    let folderBackground: string | undefined;
    if (folderId) {
      try {
        const folder = await this.foldersService.findOne(folderId);
        if (folder.background?.trim()) folderBackground = folder.background.trim();
      } catch { /* proceed without background */ }
    }

    let knowledgeContext: string | undefined;
    try {
      const chunks = await this.knowledgeService.searchChunks(projectId, acText, 3);
      if (chunks.length > 0) knowledgeContext = chunks.map((c) => c.content).join('\n\n---\n\n');
    } catch { /* best-effort */ }

    const existingSection = existingProposals
      .map((p, i) => `Proposal ${i + 1} — ${p.title}\n${p.content}`)
      .join('\n\n---\n\n');

    const prompt = this.buildRefinementPrompt(acText, feedback, existingSection, profileContent, knowledgeContext, folderBackground);

    let rawJson: string;
    try {
      const result = await this.genAI!.models.generateContent({ model: this.MODEL, contents: prompt });
      rawJson = result.text ?? '';
    } catch (err: any) {
      this.logger.error(`Gemini refinement error: ${err.message}`);
      throw new ServiceUnavailableException(`AI refinement failed: ${err.message}`);
    }

    const rawProposed = this.parseProposed(rawJson);
    if (!rawProposed.length) return { proposals: [], suggestedBackground: null };

    let suggestedBackground: string | null = null;
    const cleaned = rawProposed.map((tc) => {
      const bg = this.extractBackground(tc.content);
      if (bg && !suggestedBackground) suggestedBackground = bg;
      return { ...tc, content: this.stripGherkinHeaders(tc.content) };
    });

    const validated: typeof cleaned = [];
    for (const tc of cleaned) {
      if (this.validateProposalGherkin(tc.content)) {
        validated.push(tc);
        continue;
      }
      const fixed = await this.fixGherkinProposal(tc.title, tc.content);
      if (fixed) validated.push({ ...tc, content: fixed });
    }

    const proposals: ProposedTestCase[] = [];
    for (const tc of validated) {
      let similarExisting: ProposedTestCase['similarExisting'] = [];
      if (this.embeddingService.isEnabled) {
        const hits = await this.embeddingService.searchByText(projectId, `${tc.title}\n\n${tc.content}`, 3);
        similarExisting = hits
          .filter((h) => h.similarity > 0.75)
          .map((h) => ({ id: h.id, refId: h.refId, title: h.title, similarity: h.similarity }));
      }
      proposals.push({ ...tc, similarExisting });
    }

    return { proposals, suggestedBackground };
  }

  private buildRefinementPrompt(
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

  // ── Private helpers ─────────────────────────────────────────────────────────

  private validateProposalGherkin(content: string): boolean {
    try {
      const parser = new Parser(new AstBuilder(IdGenerator.uuid()), new GherkinClassicTokenMatcher());
      parser.parse(`Feature: Validation\n${content}`);
      return true;
    } catch {
      return false;
    }
  }

  private async fixGherkinProposal(title: string, content: string): Promise<string | null> {
    if (!this.genAI) return null;
    try {
      const result = await this.genAI.models.generateContent({
        model: this.MODEL,
        contents: `The following Gherkin scenario has a syntax error. Fix it so it is valid Gherkin.
Rules:
- Keep the original intent and steps intact.
- Do NOT add a Feature: or Background: line.
- Start directly with Scenario: or Scenario Outline:
- Use proper 2-space indentation.
- Return ONLY the corrected Gherkin, no explanation or markdown fences.

Title: ${title}
Content:
${content}`,
      });
      const fixed = (result.text ?? '').trim();
      if (!fixed || !this.validateProposalGherkin(fixed)) return null;
      return fixed;
    } catch (err: any) {
      this.logger.warn(`fixGherkinProposal failed: ${err.message}`);
      return null;
    }
  }

  private buildPrompt(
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

  private extractBackground(content: string): string | null {
    const lines = content.split('\n');
    let inBackground = false;
    const steps: string[] = [];
    for (const line of lines) {
      if (/^\s*Background\s*:/i.test(line)) {
        inBackground = true;
        continue;
      }
      if (inBackground) {
        if (/^\s*Scenario(?:\s+Outline)?\s*:/i.test(line)) break;
        if (line.trim()) steps.push(line);
      }
    }
    return steps.length > 0 ? steps.join('\n').trim() : null;
  }

  private stripGherkinHeaders(content: string): string {
    const lines = content.split('\n');
    const result: string[] = [];
    let skipBackground = false;
    for (const line of lines) {
      if (/^\s*Feature\s*:/i.test(line)) continue;
      if (/^\s*Background\s*:/i.test(line)) { skipBackground = true; continue; }
      if (skipBackground) {
        if (/^\s*Scenario(?:\s+Outline)?\s*:/i.test(line)) {
          skipBackground = false;
          result.push(line);
        }
        continue;
      }
      result.push(line);
    }
    return result.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  private parseProposed(raw: string): Omit<ProposedTestCase, 'similarExisting'>[] {
    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch (err: any) {
      this.logger.warn(`Failed to parse Gemini JSON response: ${err.message}\nRaw: ${cleaned.slice(0, 200)}`);
      return [];
    }

    const result = ProposedTestCaseSchema.safeParse(parsed);
    if (!result.success) {
      this.logger.warn(`Gemini response failed schema validation: ${result.error.message}\nRaw: ${cleaned.slice(0, 200)}`);
      return [];
    }

    return result.data.map((item) => ({
      title: item.title.trim(),
      content: item.content.trim(),
      priority: item.priority,
    }));
  }
}
