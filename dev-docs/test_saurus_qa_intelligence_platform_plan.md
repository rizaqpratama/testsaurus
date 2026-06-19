---
title: Testsaurus — QA Intelligence Platform Plan
status: Consolidated Architecture & Implementation Plan
version: 1.0
last_updated: 2026-05-02
tags:
  - testsaurus
  - qa-intelligence
  - agentic-ai
  - qa-compiler
  - github-integration
  - test-run
  - langgraph
---

# Testsaurus — QA Intelligence Platform Plan

**Status:** Consolidated Architecture & Implementation Plan  
**Version:** 1.0  
**Last Updated:** May 2026  
**Scope:** Testsaurus current state, agentic AI roadmap, GitHub/TestRun execution architecture, and QA Compiler architecture

---

## 1. Executive Summary

Testsaurus is evolving from an in-house Test Case Management platform into a **QA Intelligence Platform**.

The goal is not merely to generate test cases with AI. The goal is to own the full QA lifecycle:

```text
Requirements → Test Design → Human Review → Automation Compilation → Execution → Result Feedback → Coverage Improvement
```

Most AI QA tools optimize for speed. Testsaurus optimizes for **trust, traceability, and accountability**.

The core product principle is:

> **AI accelerates. Humans are accountable.**

This means every AI-generated or AI-suggested action must be explainable, reviewable, auditable, and reversible where appropriate. The AI may propose, classify, draft, compile, or recommend. A human retains final authority for changes that affect test coverage, execution scope, automation logic, selector registry, or production accountability.

---

## 2. Product Positioning

Testsaurus should not be positioned as a generic AI test generator.

A sharper positioning is:

> **Testsaurus is the accountability layer for AI-assisted QA.**

Or, in broader product terms:

> **Testsaurus is a QA Intelligence Platform that connects requirements, test knowledge, automation, execution history, and human accountability.**

This gives Testsaurus a stronger enterprise narrative than “AI generates tests.” Many tools can generate tests. Fewer tools can explain:

- Why a test exists
- Which Jira ticket or Confluence spec it maps to
- Whether the test was updated after product drift
- Who approved AI-generated changes
- Which tests were selected for a sprint regression run and why
- Whether escaped bugs came from AI misses, human rejection, drift ignored, or coverage gaps

That traceability is the moat.

---

## 3. Current State Summary

The current Testsaurus codebase already has a strong foundation.

### 3.1 Monorepo Structure

Testsaurus is organized as a workspace-based monorepo:

```text
testsaurus/
  backend/
  frontend/
  shared/
  docs-site/
  mcp-server/
```

The current stack includes:

- **Frontend:** Next.js, React, Tailwind, shadcn-style UI
- **Backend:** NestJS, TypeORM, PostgreSQL
- **AI:** Gemini, LangChain, LangGraph
- **Search:** pgvector, hybrid vector/BM25/tag search, MMR reranking
- **Knowledge:** Product Knowledge module, Generation Profiles
- **Execution:** Existing manual Test Run support
- **Assistant:** AI chat with tool calling and LangGraph checkpointing
- **MCP:** Separate MCP server workspace already exists

### 3.2 Existing AI Generation Flow

The current Jira/AC-to-Test-Case generation flow already uses a LangGraph-style pipeline:

```text
fetch_context
→ generate
→ validate_and_repair
→ check_similarity
```

Existing strengths:

- Jira ticket fetch exists
- AC/manual paste generation exists
- Generation Profiles exist
- Product Knowledge retrieval exists
- Gherkin validation exists
- LLM repair for invalid Gherkin exists
- Similarity warning exists
- Proposal review UI exists
- User can edit proposals before creation

Current limitations:

- Context injection is quantity-based, not quality-gated
- Similar test cases are included only as titles, not full source-grounded references
- Proposal payload only contains title/content/priority
- No proposal reasoning, confidence, AC line reference, or source attribution
- Review UI exists, but proposal lifecycle is not persisted
- “Create” immediately creates TestCases; there is no true proposed/approved/rejected workflow
- AI-generated outputs are not yet linked to a durable decision audit trail

### 3.3 Existing Chat Agent Flow

The current AI chat already supports tool calling through LangGraph.

Existing tools include:

- Search test cases
- Find related test cases
- Fetch test case
- Reformat Gherkin
- Prepare test case update
- Search product knowledge
- Check coverage
- Suggest test run scenarios
- List/create/delete folders
- Fetch Jira ticket
- Generate/refine test case proposals
- Delete test case

Existing strengths:

- LangGraph checkpointing exists
- Streaming responses exist
- Tool status messages exist
- Pending proposal payloads exist
- Interrupt/resume pattern exists for generated proposals
- Some actions, such as test case update, are already prepared for review instead of being immediately applied

Current limitations:

- Destructive actions such as delete test case/delete folder should also be approval-gated
- Tool side effects are not unified under one review lifecycle
- Chat clarification context is not yet consistently stored as part of proposal audit

### 3.4 Existing Search and Embedding Foundation

Current embedding/search architecture is already strong:

- Gemini embedding provider
- 768-dimensional embeddings
- pgvector storage
- HNSW vector index
- Gherkin-aware embed text construction
- BM25 search vector
- fingerprint and action hash generation
- hybrid scoring:
  - vector: 60%
  - BM25: 25%
  - tag Jaccard: 15%
- MMR reranking

The important architectural point: an `EmbeddingProvider` abstraction already exists. Therefore, replacing Gemini with EmbeddingGemma should not be treated as a rewrite. It should be implemented as another provider and benchmarked before switching.

---

## 4. Target Architecture: Three Product Layers

Testsaurus should be understood as three connected layers.

```text
┌────────────────────────────────────────────────────────────┐
│ Layer 3 — QA Execution Layer                               │
│ TestSuite · TestRun · Snapshot · GitHub Actions · Ingest    │
└────────────────────────────────────────────────────────────┘
                            ▲
                            │
┌────────────────────────────────────────────────────────────┐
│ Layer 2 — QA Intelligence Layer                            │
│ AI Generation · Chat Agent · Sprint Prep · Drift · Coverage │
└────────────────────────────────────────────────────────────┘
                            ▲
                            │
┌────────────────────────────────────────────────────────────┐
│ Layer 1 — QA Knowledge Layer                               │
│ Test Cases · Folders · Tags · Metadata · RAG · Profiles     │
└────────────────────────────────────────────────────────────┘
```

### 4.1 QA Knowledge Layer

This layer stores and organizes QA knowledge.

Core objects:

- Project
- Folder
- Test Case
- Tags
- Metadata
- Product Knowledge documents/chunks
- Generation Profiles
- Embeddings
- Search vectors

This is the foundation for all AI capabilities. If this layer is weak, the agentic layer will produce weak recommendations.

### 4.2 QA Intelligence Layer

This layer interprets requirements, test history, and product knowledge.

Core capabilities:

- Jira → Test Case generation
- AI chat assistant
- Coverage check
- Similarity detection
- Test drift detection
- Sprint Prep Agent
- Regression recommendation
- Proposal review workflow
- Feedback flywheel

This layer should remain advisory by default.

### 4.3 QA Execution Layer

This layer connects test knowledge to actual execution.

Core capabilities:

- TestSuite
- TestRun
- TestRunSnapshot
- TestRunItem
- Manual test execution
- GitHub Actions workflow dispatch
- Result ingest endpoint
- Timeout detection
- Execution dashboard

This layer gives Testsaurus a feedback loop from test design to real execution outcome.

---

## 5. Core Architectural Primitive: Reviewable Proposal

The most important missing primitive is a unified **Reviewable Proposal** lifecycle.

Many future features need the same approval model:

- AI-generated test case creation
- AI-proposed test case update
- AI-proposed regression TestRun
- AI-proposed selector registry entry
- AI-proposed business macro
- AI-proposed test suite scope
- AI-proposed drift fix

Without a shared proposal model, each module will create its own approval logic. That will become inconsistent and hard to audit.

### 5.1 Reviewable Proposal Model

```typescript
interface ReviewableProposal<TPayload = unknown> {
  id: string;
  projectId: number;

  type:
    | 'test_case_create'
    | 'test_case_update'
    | 'test_run_create'
    | 'selector_create'
    | 'business_macro_create'
    | 'suite_scope_change'
    | 'drift_fix';

  source:
    | 'jira_generation'
    | 'chat'
    | 'sprint_prep_agent'
    | 'qa_compiler'
    | 'drift_monitor';

  payload: TPayload;

  reasoning?: string;
  confidence?: 'low' | 'medium' | 'high';

  sourcesReferenced?: Array<{
    type:
      | 'jira'
      | 'test_case'
      | 'knowledge'
      | 'github'
      | 'selector_registry'
      | 'folder_background'
      | 'generation_profile';
    id?: string | number;
    label: string;
    excerpt?: string;
  }>;

  status: 'proposed' | 'approved' | 'rejected' | 'applied' | 'expired';

  createdByAgentRunId?: string;
  createdByUserId?: number;
  reviewedBy?: number;
  reviewedAt?: string;
  appliedAt?: string;

  humanNote?: string;
  rejectionReason?: string;

  createdAt: string;
  updatedAt: string;
}
```

### 5.2 Why This Matters

This model gives Testsaurus a consistent accountability layer.

Instead of each feature directly mutating core entities, AI-assisted actions become:

```text
AI proposes → Human reviews → Human approves/rejects → System applies → Audit log records outcome
```

This applies across test case generation, chat actions, sprint planning, QA Compiler selector approval, and future drift detection.

### 5.3 Proposal Lifecycle

```text
proposed
  ├── rejected
  └── approved
        └── applied
```

Rules:

- `proposed`: AI or system has created a proposal, but no core entity has changed yet
- `approved`: human accepted the proposal
- `applied`: system has successfully created/updated the target entity
- `rejected`: human rejected the proposal and optionally provided a reason
- `expired`: proposal is stale because source data changed before review

### 5.4 Audit Requirements

Every proposal decision should capture:

- What was proposed
- Why it was proposed
- Which sources were referenced
- Which model/tool/agent generated it
- Who approved/rejected it
- What changed when it was applied
- Human edits before approval
- Rejection reason, if any

---

## 6. Jira → Test Case Generation: Target Flow

The current Jira/AC generation flow is a good foundation. The target state should improve transparency and upstream quality.

### 6.1 Current Simplified Flow

```text
Jira ticket or pasted AC
→ select folder/profile
→ generate proposals
→ review/edit
→ create test cases
```

### 6.2 Target Flow

```text
Jira ticket or pasted AC
→ AC quality check
→ context enrichment
→ AI understanding confirmation
→ generation
→ enriched proposal review
→ proposal decision
→ approved proposal creates TestCase
→ audit + feedback capture
```

### 6.3 AC Quality Check

Before generation, Testsaurus should assess the quality of the input.

```typescript
interface ACQualityResult {
  score: 'sufficient' | 'thin' | 'missing';
  issues: string[];
  extractedIntent?: string;
  enrichmentSource?: string;
}
```

Example heuristics:

- `missing`: no AC field found
- `thin`: AC is too short, vague, or only one acceptance criterion
- `sufficient`: multiple measurable criteria, clear expected outcomes, edge cases or negative states present

Initial implementation should avoid overengineering. If Confluence integration is not ready, use warnings and optional user notes first.

### 6.4 AI Understanding Confirmation

Before generating test cases, the AI should show what it understands.

The UI flow becomes:

```text
source → understanding → review → done
```

Understanding step should show:

- Plain-language summary of the ticket
- Planned scenarios to generate
- Known context sources
- Uncertainties or missing information
- Optional QA notes

Example:

```text
I understand this ticket is about adding 3DS authentication to card payment.

Planned coverage:
- Successful payment with 3DS challenge
- Failed 3DS authentication
- 3DS timeout
- Existing non-3DS happy path remains unaffected

Uncertainty:
- No AC mentions retry behavior after failed 3DS.

QA notes:
[free text]

[Looks right → Generate] [Clarify]
```

This catches misunderstanding before spending generation cost.

### 6.5 Enriched Proposal Schema

The proposal output should evolve from:

```typescript
{
  title: string;
  content: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
}
```

to:

```typescript
interface TestCaseProposalPayload {
  title: string;
  content: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  reasoning: string;
  confidence: 'low' | 'medium' | 'high';
  acLineRef?: string;
  referencedSources?: Array<{
    type: 'jira' | 'knowledge' | 'test_case' | 'folder_background' | 'generation_profile';
    id?: string | number;
    label: string;
    excerpt?: string;
  }>;
  similarExisting: Array<{
    id: number;
    refId: string;
    title: string;
    similarity: number;
  }>;
}
```

### 6.6 Enriched Proposal Review UI

Proposal cards should show:

- Title
- Gherkin content
- Priority
- Confidence
- Reasoning
- Based on AC line
- Referenced source
- Similarity warning
- Approve / Edit / Reject
- Reject reason

Example:

```text
Proposal 1 of 3 · High confidence

Title: Verify 3DS challenge succeeds for valid card payment

Based on:
AC-2: Customer must complete 3DS authentication before payment succeeds

Referenced:
Product Knowledge → Payment Spec → 3DS Flow

Reasoning:
This validates the newly introduced authentication step before payment confirmation.

Similar existing:
PAY-104: Card payment happy path — 72% match

[Approve] [Edit] [Reject]
```

---

## 7. Sprint Prep Agent

The Sprint Prep Agent should not be built as a generic agent first. It should be built as a workflow over existing services and the new Reviewable Proposal lifecycle.

### 7.1 Problem

Before every sprint, QA engineers manually:

- Review Jira tickets
- Check existing test coverage
- Identify tests to run
- Identify tests to update
- Create missing test cases
- Prepare regression scope

This is repetitive, time-consuming, and inconsistent.

### 7.2 Target Flow

```text
Trigger: Sprint selected manually or via Jira webhook

Sprint Prep Workflow
  → fetch sprint tickets
  → retrieve related test cases
  → classify each ticket as RUN / UPDATE / CREATE
  → generate reasoning and confidence
  → propose missing or updated test cases
  → propose regression TestRun scope
  → QA Lead reviews proposals
  → approved proposals are applied
```

### 7.3 Classification Types

```text
RUN
Existing test cases are still valid and should be included in regression.

UPDATE
Existing test cases exist, but ticket/spec indicates drift.

CREATE
No meaningful coverage exists; new test cases should be proposed.
```

### 7.4 Sprint Prep Output

The agent should produce two kinds of proposals:

1. Test case proposals
2. Test run proposal

```typescript
interface SprintPrepReport {
  sprintId: string;
  projectId: number;
  ticketResults: Array<{
    ticketId: string;
    summary: string;
    classification: 'RUN' | 'UPDATE' | 'CREATE';
    confidence: 'low' | 'medium' | 'high';
    reasoning: string;
    relatedTestCases: Array<{
      id: number;
      refId: string;
      title: string;
      similarity: number;
      recommendation: 'include' | 'update' | 'ignore';
    }>;
    proposalIds: string[];
  }>;
  proposedTestRunId?: string;
}
```

### 7.5 TestRun Proposal Payload

```typescript
interface ProposedSprintRunPayload {
  testSuiteId: string;
  scope: 'full' | 'subset';
  scopeFilter:
    | { type: 'tag'; values: string[] }
    | { type: 'folder'; ids: string[] }
    | { type: 'explicit'; testCaseIds: string[] }
    | { type: 'full' };
  reasoning: Array<{
    testCaseId: string;
    action: 'include' | 'exclude';
    reason: string;
    source: 'jira' | 'coverage' | 'risk' | 'history';
  }>;
}
```

### 7.6 Build Strategy

Start simple:

```text
Phase 1:
Deterministic orchestrator + LLM calls per ticket

Phase 2:
Add durable AgentRun tracking

Phase 3:
Add subagents only when complexity justifies it
```

Avoid starting with heavy multi-agent orchestration. The product value comes from accurate classification, clear reasoning, and reviewable proposals — not from how many agents are inside the box.

---

## 8. GitHub Integration and TestRun Architecture

The GitHub/TestRun architecture turns Testsaurus into an execution orchestrator.

### 8.1 Core Flow

```text
Testsaurus
  → builds scopeFilter
  → creates TestRun record
  → snapshots in-scope TestCases
  → dispatches GitHub Actions workflow

GitHub Actions
  → runs matching automated tests
  → posts results back to Testsaurus

Testsaurus
  → ingests results
  → merges results into snapshot rows
  → creates TestRunItems
  → updates summary and dashboard
```

### 8.2 TestSuite

A TestSuite is the unit of GitHub connection.

```text
One TestSuite = One Repo = One Workflow file
```

Recommended schema:

```sql
CREATE TABLE test_suite (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id             UUID NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  name                   VARCHAR NOT NULL,
  is_default             BOOLEAN NOT NULL DEFAULT false,
  github_installation_id VARCHAR,
  github_repo_url        VARCHAR,
  github_repo_owner      VARCHAR,
  github_repo_name       VARCHAR,
  default_branch         VARCHAR DEFAULT 'main',
  workflow_file          VARCHAR,
  created_at             TIMESTAMPTZ DEFAULT NOW(),
  updated_at             TIMESTAMPTZ DEFAULT NOW()
);
```

### 8.3 TestSuiteFolder

Folders can be linked to suites without polluting the Folder table.

```sql
CREATE TABLE test_suite_folder (
  suite_id  UUID NOT NULL REFERENCES test_suite(id) ON DELETE CASCADE,
  folder_id UUID NOT NULL REFERENCES folder(id) ON DELETE CASCADE,
  PRIMARY KEY (suite_id, folder_id)
);
```

### 8.4 TestRun Additions

TestRun should support manual and automated runs using the same model.

Important fields:

```text
test_suite_id
execution_mode: manual | automated
scope: full | subset
scope_filter: JSONB
status
branch
commit
github_run_id
github_workflow_url
callback_received_at
started_at
finished_at
```

### 8.5 TestRun Status Lifecycle

```text
created
→ pending
→ running
→ ingesting
→ completed
```

Alternative terminal states:

```text
partial
timed_out
failed
```

### 8.6 Scope Filter

```json
{ "type": "tag", "values": ["@smoke", "@critical"] }
```

```json
{ "type": "folder", "ids": ["folder-1", "folder-2"] }
```

```json
{ "type": "explicit", "testCaseIds": ["tc-1", "tc-2"] }
```

```json
{ "type": "full" }
```

### 8.7 TestRunSnapshot

Snapshot must be created at trigger time, not ingest time.

Reason: test cases can be edited while the run is still executing. Without snapshotting, historical run results can become inaccurate.

```sql
CREATE TABLE test_run_snapshot (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_run_id        UUID NOT NULL REFERENCES test_run(id) ON DELETE CASCADE,
  test_case_id       UUID REFERENCES test_case(id),
  snapshot_title     VARCHAR NOT NULL,
  snapshot_steps     JSONB,
  snapshot_tags      JSONB,
  snapshot_folder_id UUID,
  created_at         TIMESTAMPTZ DEFAULT NOW()
);
```

### 8.8 TestRunItem

TestRunItem stores execution results merged with snapshot data.

```sql
CREATE TABLE test_run_item (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_run_id           UUID NOT NULL REFERENCES test_run(id) ON DELETE CASCADE,
  test_run_snapshot_id  UUID REFERENCES test_run_snapshot(id),
  test_case_id          UUID,
  snapshot_title        VARCHAR,
  snapshot_steps        JSONB,
  snapshot_tags         JSONB,
  snapshot_folder_id    UUID,
  status                VARCHAR,
  duration              INTEGER,
  error_log             TEXT,
  error_stack           TEXT,
  retry_count           INTEGER DEFAULT 0,
  attachments           JSONB,
  created_at            TIMESTAMPTZ DEFAULT NOW()
);
```

### 8.9 Recommended Build Order

```text
1. Schema + migration
2. TestSuite CRUD
3. TestRun filter improvements
4. Snapshot service
5. Manual run wiring
6. GitHub App setup
7. Ingest endpoint
8. Workflow dispatch
9. Timeout job
```

Important: implement snapshot/manual run support before GitHub dispatch. If the internal TestRun model is unstable, GitHub integration will amplify the mess.

---

## 9. QA Compiler Architecture

The QA Compiler converts natural language or high-level Gherkin into deterministic automation artifacts.

The key principle:

> **LLM is planner, not runtime.**

The LLM may interpret intent and choose catalog entries. It must not freestyle runtime automation logic.

### 9.1 Compiler Pipeline

```text
Natural Language
→ High-Level Gherkin
→ Test IR YAML
→ Playwright / pytest-bdd
```

### 9.2 Four Layers

```text
L4 — Natural Language
User intent. No selectors. No code.

L3 — High-Level Gherkin
Stakeholder-readable documentation.

L2 — Test IR
Machine-readable, validated, versioned contract.

L1 — Runtime Artifact
Generated Playwright/pytest-bdd code executed in CI.
```

### 9.3 Test IR Example

```yaml
version: 1
scenario: Create delivery order
metadata:
  source: natural_language
  domain: delivery_order
steps:
  - kind: business_step
    ref: biz.login
    args:
      user_type: standard_user

  - kind: action
    action: fill
    target: delivery_order.destination_input
    value: Jakarta

  - kind: assertion
    action: assert_visible
    target: common.success_toast
```

### 9.4 Atom Catalog

Atomic actions are reusable primitives.

Examples:

```text
goto
fill
clear
press
click
select_option
check
uncheck
upload_file
scroll_into_view
wait_for_visible
wait_for_hidden
wait_for_url_contains
wait_for_text
wait_for_network_idle
assert_visible
assert_hidden
assert_text
assert_value
assert_enabled
store_text
repeat_until
api_post
api_get
db_seed
```

### 9.5 Business Step Catalog

Business steps are domain-level macros.

Example:

```yaml
id: biz.login
description: Log in with selected credential set
params:
  - name: user_type
    type: credential_ref
expands_to:
  - action: goto
    url: /login
  - action: wait_for_visible
    target: login.email_input
  - action: fill
    target: login.email_input
    value: ${credentials.${user_type}.email}
  - action: click
    target: login.submit_button
  - action: wait_for_url_contains
    value: /dashboard
```

Business macros should initially be hand-authored for one domain. Later, macro promotion can happen from repeated atomic patterns and require human approval.

### 9.6 Selector Registry

Selectors are living assets, not scattered code.

Resolution priority:

```text
1. app/module scope
2. app/shared scope
3. global design system profile
4. exploration proposal
```

Selector confidence hierarchy:

```text
1. data-testid
2. aria / role
3. design system class
4. BEM block class
5. CSS attribute
6. XPath / positional — never store as approved selector by default
```

Example selector entry:

```yaml
selector_id: login.email_input
scope:
  app: billing
  module: invoice
locators:
  - type: testid
    value: login-email
    confidence: high
  - type: label
    value: Email address
    confidence: high
fingerprint:
  tag: input
  type: email
  form_context: login_form
  nearby_text: Email
metadata:
  discovered_in: TC-001
  last_verified: 2026-04-17
  usage_count: 12
  failure_count: 0
```

### 9.7 Governance

Automatic:

- Compile using known catalog
- Expand known business steps
- Resolve approved selectors
- Execute scenarios
- Generate artifacts

Requires human approval:

- Add new selector alias
- Use CSS/XPath fallback as stored selector
- Add new business step
- Promote repeated pattern to macro
- Change existing approved step behavior
- Create new low-level atomic pattern

This prevents the system from becoming self-modifying automation soup.

### 9.8 QA Compiler MVP

Target vertical slice:

```text
"Login as standard user, create delivery order to Jakarta, verify success message"
```

Done means:

- No handwritten pytest code for the scenario
- Generated artifacts are readable and auditable
- Selectors live in registry
- Business logic is reusable
- Execution result can be ingested into TestRun
- Failure can be traced from user intent to DOM evidence

### 9.9 QA Compiler Build Order

```text
1. Define Test IR schema
2. Implement 15–20 atomic actions
3. Build selector registry and resolver
4. Hand-author 5–10 business macros for one domain
5. Compile hand-authored IR scenarios
6. Render Gherkin and pytest-bdd artifacts
7. Add NL → business step mapping with LLM
8. Add design-system detection pre-pass
9. Add guided exploration for missing selectors
10. Add macro promotion workflow
```

Do not start with the LLM. The catalog and registry are the product. The LLM is a lookup and planning accelerator.

---

## 10. AI Model and Embedding Strategy

### 10.1 Current State

Current model usage:

- Chat and generation use Gemini Flash through LangChain
- Embeddings use Gemini embedding at 768 dimensions
- Embedding provider abstraction already exists

### 10.2 Target Model Strategy

Do not immediately replace the current Gemini embedding flow.

Recommended staged approach:

```text
Phase 1:
Keep current Gemini embedding provider.

Phase 2:
Add OllamaEmbeddingProvider for EmbeddingGemma.

Phase 3:
Benchmark Gemini vs EmbeddingGemma on real Testsaurus retrieval data.

Phase 4:
Switch provider only if quality, latency, and cost trade-off is proven.
```

### 10.3 Model Cards / BYOK

BYOK is useful but should not be early MVP.

Target later:

```typescript
interface ModelCard {
  id: string;
  nickname: string;
  provider: 'google' | 'anthropic' | 'openai' | 'groq' | 'ollama' | string;
  modelId: string;
  encryptedApiKey: string;
  scope: 'user' | 'team' | 'company';
  teamId?: string;
  isDefault?: boolean;
}
```

Resolution order:

```text
User card → Team card → Company default
```

Do not silently fallback if BYOK fails. Always notify and ask user whether to continue with company default.

---

## 11. Feedback Flywheel

The feedback loop is what turns Testsaurus from a generator into an institutional memory system.

### 11.1 Human Feedback Signals

Capture:

- Approved as-is
- Edited then approved
- Rejected with reason
- AI proposal ignored
- AI proposal expired

For edited proposals, capture diff:

```text
AI wrote X
Human changed to Y
```

This becomes team style signal.

### 11.2 Execution Feedback Signals

From TestRun results:

- Test passed
- Test failed and caught a bug
- Test skipped
- Test flaky
- Test excluded from regression
- Bug escaped despite existing coverage
- Bug escaped because no test existed

### 11.3 Escaped Bug Feedback Loop

```text
Production bug reported
→ QA links bug to Testsaurus
→ system checks coverage
→ system checks whether related tests ran
→ root cause categorized
→ coverage map updated
→ future sprint prep adjusted
```

Root cause categories:

```text
COVERAGE_GAP
DRIFT_IGNORED
HUMAN_REJECTED
AI_MISSED
TEST_NOT_RUN
FLAKY_TEST
```

This is one of Testsaurus's strongest long-term differentiators.

---

## 12. Security and Governance

### 12.1 Human Authority Rules

Non-negotiable rules:

```text
No AI-generated test case becomes active without human approval.
No AI-proposed test update is applied without human approval.
No AI-selected regression scope is dispatched without human approval.
No new selector alias is promoted without human approval.
No destructive action should execute from chat without confirmation.
```

### 12.2 Trust Levels

Avoid naming the highest level “Automated” because it weakens the human-accountability positioning.

Recommended names:

```text
Advisory
Drafting
Assisted Execution
Scoped Autonomy
```

Even Scoped Autonomy must operate inside pre-approved policy boundaries.

### 12.3 Destructive Chat Actions

Actions that must be approval-gated:

- Delete test case
- Delete folder
- Deprecate test case
- Move large folder/subtree
- Dispatch automated TestRun
- Apply generated code/selector updates

---

## 13. Implementation Roadmap

### Phase 1 — Review Workflow Foundation

Goal: create the accountability primitive used by all AI-assisted features.

Deliverables:

- `reviewable_proposals` table
- Proposal lifecycle API
- Approve/reject/apply endpoints
- Reusable Review Panel component
- Audit log integration
- Apply first to AI-generated test case creation

Success criteria:

- AI generation no longer directly creates TestCases
- Proposals persist before approval
- Human decision is captured
- Rejection reason can be stored
- Approved proposal creates TestCase

### Phase 2 — Enriched Jira → Test Case Generation

Goal: improve generation quality and explainability.

Deliverables:

- AC quality check
- AI understanding confirmation step
- Proposal schema with reasoning/confidence/source references
- Enriched ProposalReviewCard
- Edit diff capture
- Reject reason capture

Success criteria:

- QA can see why each proposal exists
- QA can see which AC/source each proposal maps to
- Weak AC is flagged before generation
- Human edits become feedback signal

### Phase 3 — TestRun Architecture Foundation

Goal: prepare execution layer before GitHub integration.

Deliverables:

- TestSuite table
- TestSuiteFolder table
- TestRun schema additions
- TestRunSnapshot table
- TestRunItem table
- Migration creating Default Test Suite per project
- Manual run wiring through snapshot model

Success criteria:

- Manual and automated runs share the same TestRun model
- Test cases are snapshotted at run start
- Historical run result remains stable even if live TestCase changes

### Phase 4 — GitHub Integration

Goal: allow Testsaurus to trigger and ingest automated execution.

Deliverables:

- GitHub App registration
- Repo connection UI
- Workflow dispatch service
- `/api/runs/ingest` endpoint
- Idempotent result ingest
- GitHub run correlation
- Timeout job

Success criteria:

- User can trigger a scoped automated run from Testsaurus
- GitHub Actions receives `testsaurus_run_id`
- Results are ingested into TestRunItems
- Dashboard shows completed/partial/failed/timed_out runs

### Phase 5 — Sprint Prep Agent Lite

Goal: generate reviewable sprint QA preparation.

Deliverables:

- Fetch sprint tickets
- Retrieve related test cases
- Classify RUN / UPDATE / CREATE
- Create test case proposals
- Create TestRun proposal with scope filter
- QA Lead review UI

Success criteria:

- Sprint prep report is explainable
- Proposed regression scope can be approved
- Approved scope creates TestRun snapshot

### Phase 6 — QA Compiler MVP

Goal: prove one deterministic vertical slice.

Deliverables:

- Test IR schema
- Atomic action catalog
- Selector registry
- Delivery Order business macros
- IR validator
- Gherkin renderer
- pytest-bdd/Playwright renderer
- Basic executor
- Result integration into TestRun

Success criteria:

- One natural-language scenario compiles into executable automation
- No handwritten pytest code for the scenario
- Selectors are stored in registry
- Execution result is traceable back to intent

### Phase 7 — Model Governance and BYOK

Goal: support provider flexibility and cost governance.

Deliverables:

- ModelCard table
- Encrypted key storage
- Model router
- Per-feature model assignment
- Pre-run cost estimate
- Post-run usage display

Success criteria:

- User/team/company model hierarchy works
- Failed BYOK never silently falls back
- Agent runs record model used

### Phase 8 — Advanced Feedback Flywheel

Goal: connect execution outcomes back into planning intelligence.

Deliverables:

- Escaped bug linking
- Coverage gap reporter
- Drift monitor
- Test smell detector
- Selector failure learning
- Macro promotion workflow

Success criteria:

- Escaped bugs update coverage map
- Sprint Prep improves from historical results
- QA Compiler registry matures over time

---

## 14. Recommended Immediate Next Sprint

The next sprint should not start with GitHub App, Deep Agents, BYOK, or EmbeddingGemma.

Recommended sprint goal:

> Build the Reviewable Proposal foundation and apply it to AI-generated test cases.

### Scope

Backend:

```text
- reviewable_proposals entity
- create proposal endpoint
- approve proposal endpoint
- reject proposal endpoint
- apply test_case_create proposal
- audit log integration
```

Frontend:

```text
- update GenerateFromJiraModal to save proposals instead of direct create
- update ProposalReviewCard to approve/reject proposal
- add reject reason dialog
- show proposal status
```

AI Generation:

```text
- keep current generation graph
- wrap generated results into proposals
- do not change model/provider yet
```

Out of scope:

```text
- BYOK
- GitHub App
- Sprint Prep Agent
- QA Compiler
- EmbeddingGemma migration
- Confluence integration
```

### Why This Sprint First

Because it unlocks every other roadmap item.

Once proposals are durable and reviewable, every future AI/agent feature has a safe way to suggest changes without mutating core data immediately.

---

## 15. Key Risks and Mitigations

### Risk 1 — Building Too Many Frontiers at Once

Testsaurus now has several ambitious directions:

- AI generation
- AI chat
- Sprint prep
- GitHub execution
- QA Compiler
- BYOK
- SaaS multitenancy

Mitigation:

Build shared primitives first. Avoid starting multiple feature frontiers before proposal lifecycle and execution snapshot model are stable.

### Risk 2 — Treating Agents as the Product

Agent orchestration is not the moat. Accountability and institutional memory are the moat.

Mitigation:

Prefer deterministic workflows and explicit service boundaries. Add subagents only when complexity requires them.

### Risk 3 — Weak Test Case Quality Weakens Everything

Sprint Prep, semantic search, coverage analysis, and drift detection depend on good existing test cases.

Mitigation:

Improve Jira → Test Case generation before building heavy Sprint Prep automation.

### Risk 4 — QA Compiler Becomes Freeform Codegen

If the LLM writes automation directly, the system becomes unpredictable.

Mitigation:

Build IR, catalog, selector registry, and quality gates first. LLM maps intent to catalog; it does not freestyle runtime logic.

### Risk 5 — GitHub Integration Before TestRun Model Is Stable

If GitHub dispatch/ingest is built before snapshot logic, historical results may become unreliable.

Mitigation:

Build TestRunSnapshot and manual run wiring before GitHub App integration.

---

## 16. Final Product Narrative

Testsaurus should be described as:

> A QA Intelligence Platform that helps teams design, maintain, compile, execute, and improve tests with AI — while preserving human accountability and full traceability.

The platform connects:

```text
Jira requirements
+ Product knowledge
+ Test case library
+ AI proposals
+ Human review
+ Automation compiler
+ GitHub execution
+ Test run results
+ Escaped bug feedback
```

The long-term vision is not “AI writes tests.”

The long-term vision is:

> Testsaurus becomes the institutional QA memory of the engineering organization.

It knows what was tested, why it was tested, who approved it, how it was executed, what failed, what escaped, and what should improve next.

That is the defensible product.
