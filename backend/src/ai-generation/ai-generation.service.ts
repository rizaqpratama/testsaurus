import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { EmbeddingService, SimilarTestCase } from '../embedding/embedding.service';
import { JiraService } from '../jira/jira.service';
import { GenerationProfilesService } from '../generation-profiles/generation-profiles.service';
import { ProductKnowledgeService } from '../product-knowledge/product-knowledge.service';

export interface ProposedTestCase {
  title: string;
  content: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  similarExisting: { id: number; refId: string; title: string; similarity: number }[];
}

@Injectable()
export class AiGenerationService {
  private readonly logger = new Logger(AiGenerationService.name);
  private readonly genAI: GoogleGenerativeAI | null;
  private readonly MODEL = 'gemini-3-flash-preview';

  constructor(
    private readonly config: ConfigService,
    private readonly embeddingService: EmbeddingService,
    private readonly jiraService: JiraService,
    private readonly profilesService: GenerationProfilesService,
    private readonly knowledgeService: ProductKnowledgeService,
  ) {
    const apiKey = config.get<string>('GOOGLE_API_KEY');
    this.genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;
  }

  get isEnabled(): boolean {
    return this.genAI !== null;
  }

  async generateFromAC(params: {
    projectId: number;
    acText: string;
    ticketRef?: string;
    profileId?: number;
  }): Promise<ProposedTestCase[]> {
    if (!this.isEnabled) {
      throw new ServiceUnavailableException('AI generation not available — GOOGLE_API_KEY not set');
    }

    const { projectId, acText, profileId } = params;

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

    // 2. Fetch similar existing TCs for context
    let existingContext = '';
    if (this.embeddingService.isEnabled) {
      const similar = await this.embeddingService.searchByText(projectId, acText, 5);
      if (similar.length > 0) {
        existingContext = similar
          .map((tc) => `Title: ${tc.title}\n---`)
          .join('\n');
      }
    }

    // 3. Retrieve relevant product knowledge chunks (RAG)
    let knowledgeContext: string | undefined;
    try {
      const chunks = await this.knowledgeService.searchChunks(projectId, acText, 3);
      if (chunks.length > 0) {
        knowledgeContext = chunks.map((c) => c.content).join('\n\n---\n\n');
      }
    } catch {
      // knowledge retrieval is best-effort
    }

    // 4. Build prompt
    const prompt = this.buildPrompt(acText, existingContext, profileContent, knowledgeContext);

    // 5. Call Gemini Flash 2.5
    let rawJson: string;
    try {
      const model = this.genAI!.getGenerativeModel({ model: this.MODEL });
      const result = await model.generateContent(prompt);
      rawJson = result.response.text();
    } catch (err: any) {
      this.logger.error(`Gemini generation error: ${err.message}`);
      throw new ServiceUnavailableException(`AI generation failed: ${err.message}`);
    }

    // 6. Parse JSON from response
    const proposed = this.parseProposed(rawJson);
    if (!proposed.length) return [];

    // 7. Attach similarity warnings per proposed TC
    const results: ProposedTestCase[] = [];
    for (const tc of proposed) {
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
      results.push({ ...tc, similarExisting });
    }

    return results;
  }

  async generateFromJira(params: {
    projectId: number;
    ticketId: string;
    profileId?: number;
    jiraCreds?: { token: string; baseUrl: string; userEmail?: string };
  }): Promise<{ ticket: { id: string; summary: string; acceptanceCriteria: string | null; url: string }; proposed: ProposedTestCase[] }> {
    const ticket = await this.jiraService.getTicket(params.ticketId, params.jiraCreds);
    const acText = ticket.acceptanceCriteria || ticket.summary;
    const proposed = await this.generateFromAC({
      projectId: params.projectId,
      acText,
      ticketRef: params.ticketId,
      profileId: params.profileId,
    });
    return { ticket, proposed };
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  private buildPrompt(
    acText: string,
    existingContext: string,
    profileContent?: string,
    knowledgeContext?: string,
  ): string {
    const profileSection = profileContent
      ? `\nProject-specific guidelines (follow these precisely):\n${profileContent}\n`
      : '';

    const knowledgeSection = knowledgeContext
      ? `\nRelevant product knowledge (use this to inform edge cases, domain terminology, and business rules):\n${knowledgeContext}\n`
      : '';

    const existingSection = existingContext
      ? `\nExisting test cases in this project (do NOT duplicate these):\n${existingContext}\n`
      : '';

    return `You are a QA engineer writing Gherkin test cases for a software project.
${profileSection}${knowledgeSection}
Acceptance Criteria:
${acText}
${existingSection}
Generate Gherkin scenarios that fully cover all acceptance criteria above.
Rules:
- Use Feature/Scenario or Scenario Outline/Given/When/Then/And structure
- One scenario per distinct acceptance criterion
- Do not duplicate the existing test cases listed above
- Return ONLY a valid JSON array with no markdown code fences, no explanation:
  [{ "title": string, "content": string, "priority": "low"|"medium"|"high"|"critical" }]`;
  }

  private parseProposed(raw: string): Omit<ProposedTestCase, 'similarExisting'>[] {
    // Strip markdown code fences if model added them
    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();

    try {
      const parsed = JSON.parse(cleaned);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item: any) => item && typeof item.title === 'string' && typeof item.content === 'string')
        .map((item: any) => ({
          title: String(item.title).trim(),
          content: String(item.content).trim(),
          priority: (['low', 'medium', 'high', 'critical'].includes(item.priority)
            ? item.priority
            : 'medium') as ProposedTestCase['priority'],
        }));
    } catch (err: any) {
      this.logger.warn(`Failed to parse Gemini JSON response: ${err.message}\nRaw: ${cleaned.slice(0, 200)}`);
      return [];
    }
  }
}
