# AI Generation Module

**Path**: `backend/src/ai-generation/`  
**Controller**: `AiGenerationController`  
**Service**: `AiGenerationService`  
**Model**: `gemini-3-flash-preview` (configurable)

---

## Overview

The AI Generation module uses Google Gemini to automatically generate Gherkin test cases from:
- **Acceptance Criteria text** (raw input)
- **Jira tickets** (fetched via `JiraService`)

Gated on `GOOGLE_API_KEY` being set. Returns `503 Service Unavailable` when disabled.

---

## API Endpoints

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/jira/tickets/:ticketId` | `READ_TEST_CASES` | Fetch a Jira ticket |
| `POST` | `/projects/:projectId/ai/generate` | `WRITE_TEST_CASES` | Generate TCs from AC text |
| `POST` | `/projects/:projectId/ai/generate-from-jira` | `WRITE_TEST_CASES` | Generate TCs from a Jira ticket |

---

## Generation Flow (`generateFromAC`)

```
Input: projectId, acText, ticketRef?, profileId?
                    │
                    ▼
       1. Fetch Generation Profile (optional)
          └── profileContent = profile.content
                    │
                    ▼
       2. Fetch similar existing TCs (EmbeddingService.searchByText, limit=5)
          └── existingContext = TC titles
                    │
                    ▼
       3. Retrieve RAG knowledge chunks (ProductKnowledgeService.searchChunks, limit=3)
          └── knowledgeContext = joined chunk text
                    │
                    ▼
       4. Build Gemini prompt (see Prompt Structure below)
                    │
                    ▼
       5. Call gemini-3-flash-preview → rawJson
                    │
                    ▼
       6. Parse JSON → ProposedTestCase[] (strip markdown fences, validate shape)
                    │
                    ▼
       7. For each proposed TC:
          └── searchByText to find similar existing TCs (limit=3)
          └── Filter hits with similarity > 0.75
          └── Attach as similarExisting[]
                    │
                    ▼
Output: ProposedTestCase[]
```

### ProposedTestCase Shape

```ts
interface ProposedTestCase {
  title: string;
  content: string;               // Gherkin steps only (no Feature/Scenario headers)
  priority: 'low' | 'medium' | 'high' | 'critical';
  similarExisting: {
    id: number;
    refId: string;
    title: string;
    similarity: number;          // cosine similarity score (0–1)
  }[];
}
```

---

## Prompt Structure

```
You are a QA engineer writing Gherkin test cases for a software project.

[Project-specific guidelines — from Generation Profile, if selected]

[Relevant product knowledge — from RAG chunks, if found]

Acceptance Criteria:
{acText}

[Existing test cases in this project — from semantic search, if found]

Generate Gherkin scenarios that fully cover all acceptance criteria above.
Rules:
- Write ONLY the Gherkin steps (Given/When/Then/And/But). Do NOT include Feature: or Scenario: lines.
- For data-driven tests, include an Examples: table but still omit the Scenario Outline: header line.
- One scenario per distinct acceptance criterion
- Do not duplicate the existing test cases listed above
- Return ONLY a valid JSON array with no markdown code fences, no explanation:
  [{ "title": string, "content": string, "priority": "low"|"medium"|"high"|"critical" }]
```

### Post-processing

The `parseProposed()` method:
1. Strips markdown code fences if the model added them (Gemini sometimes wraps JSON in \`\`\`json\`\`\`)
2. Validates the parsed JSON is an array with `title` and `content` strings
3. Calls `stripGherkinHeaders()` to remove any `Feature:`, `Scenario:`, or `Background:` lines the model may have included

---

## Jira Integration

`generateFromJira` fetches the ticket via `JiraService.getTicket()` and uses `ticket.acceptanceCriteria || ticket.summary` as the AC text, then delegates to `generateFromAC`.

---

## Dependencies

| Dependency | Role |
|---|---|
| `EmbeddingService` | Semantic context retrieval for existing TCs |
| `JiraService` | Ticket data fetching |
| `GenerationProfilesService` | Per-project generation guidelines |
| `ProductKnowledgeService` | RAG chunk retrieval for domain knowledge |
