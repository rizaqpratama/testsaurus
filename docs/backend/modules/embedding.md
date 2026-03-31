# Embedding Module

**Path**: `backend/src/embedding/`  
**Services**: `EmbeddingService`, `SemanticSearchService`  
**Files**: `gherkin-parser.ts`, `mmr.ts`

---

## Overview

The Embedding module provides semantic search capabilities for test cases using:
- **Google Gemini** `gemini-embedding-001` model (768-dimensional vectors)
- **pgvector** PostgreSQL extension for approximate nearest-neighbor search
- **Hybrid scoring**: vector similarity + BM25 full-text + tag Jaccard
- **MMR reranking**: Maximal Marginal Relevance for result diversity

All features are **gated** on `GOOGLE_API_KEY` being set. When missing, all methods return empty arrays silently.

---

## Database Setup (EmbeddingService.onModuleInit)

On startup, `EmbeddingService` runs raw SQL to ensure:

```sql
-- pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Embeddings table with HNSW index
CREATE TABLE IF NOT EXISTS test_case_embeddings (
  test_case_id INTEGER PRIMARY KEY REFERENCES test_cases(id) ON DELETE CASCADE,
  embedding    vector(768) NOT NULL,
  embedded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tce_embedding
  ON test_case_embeddings USING hnsw (embedding vector_cosine_ops);

-- Hybrid search columns on test_cases
ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS search_vector TSVECTOR;
ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS fingerprint TEXT;
ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS action_hashes TEXT[] DEFAULT '{}';
CREATE INDEX IF NOT EXISTS idx_test_cases_search_vector ON test_cases USING gin(search_vector);
CREATE INDEX IF NOT EXISTS idx_test_cases_fingerprint   ON test_cases (fingerprint);
```

---

## EmbeddingService

### `scheduleEmbed(testCaseId): void`

Fire-and-forget — called after TC create/update when content changes. Clears the `similar:{id}` cache then calls `embedOne()` asynchronously.

### `embedOne(testCaseId): void`

Main embedding pipeline:

1. Load TC + tags + metadata in a single SQL query.
2. **Parse** Gherkin via `parseGherkin(content)` → extract scenario title, Given/When/Then/And steps.
3. **Build weighted embed text** via `buildEmbedText(parsed, tags, metadata)` — emphasizes When/Then steps.
4. Call Gemini `gemini-embedding-001` with `taskType: RETRIEVAL_DOCUMENT` → get 768-dim vector.
5. **Upsert** into `test_case_embeddings`.
6. Generate **fingerprint** from normalized When+Then steps (SHA-256, for exact duplicate detection).
7. Generate **action_hashes** — per-step hashes for Jaccard similarity.
8. Update `search_vector` with weighted tsvector:
   - Weight A: title
   - Weight B: When + Then steps
   - Weight C: Given steps
   - Weight D: tag names

### `reembedProject(projectId): { total, succeeded, failed }`

Batch re-embeds all test cases in a project. Rate-limited: pauses 60 seconds every 50 embeddings to avoid Gemini API quota exhaustion (SuperAdmin only).

### `searchByText(projectId, queryText, limit): SimilarTestCase[]`

Pure vector similarity search — embeds the query text with `RETRIEVAL_QUERY` task type, then runs a cosine-distance ORDER BY query:
```sql
ORDER BY tce.embedding <=> $1::vector LIMIT $2
```
Used internally by AI generation for context retrieval.

---

## SemanticSearchService

### `search(options): SearchResult[]`

**Hybrid semantic search** used for user-facing "similar TCs" and semantic query endpoints.

**Scoring formula**:
```
hybrid_score = vector_score × 0.60
             + bm25_score   × 0.25
             + tag_score    × 0.15
```

- `vector_score`: `1 - cosine_distance` from pgvector
- `bm25_score`: `ts_rank(search_vector, plainto_tsquery(query))`
- `tag_score`: Jaccard similarity of the query's tags vs. the TC's tags

Top 20 candidates are fetched, then **MMR reranking** (`maximalMarginalRelevance`) selects `topK` documents that maximize coverage and minimize redundancy.

### `findSimilar(testCaseId, projectId, limit): SearchResult[]`

Finds test cases similar to an existing TC:

1. Loads the source TC's embedding, content, and tags.
2. Runs the same hybrid query (excluding the source TC itself).
3. Reranks using **Jaccard blending**:
   ```
   displayedSimilarity = vectorScore × 0.5 + stepJaccard × 0.5
   ```
   where `stepJaccard` is the bag-of-words Jaccard similarity of action hashes.
4. This penalizes semantically close but structurally different scenarios.

### `checkDuplicate(fingerprint, projectId, excludeId?): [{id, refId, title}]`

Checks if a fingerprint (exact normalized When+Then hash) already exists in the project. Called after each TC creation for a log warning.

---

## gherkin-parser.ts

Utility functions for parsing and analyzing Gherkin content:

| Function | Purpose |
|---|---|
| `parseGherkin(content)` | Extract `scenario`, `givenSteps`, `whenSteps`, `thenSteps` from Gherkin text |
| `buildEmbedText(parsed, tags, metadata)` | Build weighted embed text (When/Then steps weighted 3×) |
| `generateFingerprint(whenSteps, thenSteps)` | SHA-256 hash for duplicate detection |
| `buildActionHashes(whenSteps, thenSteps)` | Per-step hashes for Jaccard similarity |
| `buildSearchVectorParts(parsed, tags)` | Returns `{ titleA, whenB, thenB, givenC, tagsD }` for tsvector |
| `bagJaccardSimilarity(hashesA, hashesB)` | Bag-of-words Jaccard: `|A∩B| / |A∪B|` |

---

## mmr.ts — Maximal Marginal Relevance

Implements MMR to diversify search results:

```
selected[i] = argmax [ λ × relevance(doc) - (1-λ) × max_similarity(doc, selected) ]
```

- `λ = 0.5` (default): balanced between relevance and diversity
- Uses cosine similarity between embedding vectors to measure inter-result similarity
- Picks `topK` results greedily from the candidate set

This prevents showing 5 near-identical test cases when a query matches a cluster.
