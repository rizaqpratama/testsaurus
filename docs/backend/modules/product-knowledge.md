# Product Knowledge Module

**Path**: `backend/src/product-knowledge/`  
**Controller**: `ProductKnowledgeController`  
**Service**: `ProductKnowledgeService`  
**Entity**: `KnowledgeDocument`

---

## Overview

The Product Knowledge module implements a **RAG (Retrieval-Augmented Generation)** knowledge base. Documents are ingested from multiple sources, chunked, and embedded as pgvector vectors. The AI Generation module queries this knowledge base at generation time to enrich prompts with relevant domain context.

---

## Entity Schema

```ts
@Entity('knowledge_documents')
class KnowledgeDocument {
  id: number
  name: string
  description: string | null
  sourceType: 'manual' | 'file' | 'confluence'
  sourceUrl: string | null       // Confluence page URL
  storedFileKey: string | null   // S3 key for uploaded files
  contentLength: number          // character count of indexed content
  chunkCount: number             // number of vector chunks created
  indexedAt: Date | null         // timestamp of last successful indexing
  projectId: number
  createdAt: Date
  updatedAt: Date
}
```

### pgvector Table: `knowledge_chunks`

Raw SQL table (not a TypeORM entity), created by Flyway (`backend/resources/sql/V1__baseline.sql`). `ProductKnowledgeService.onModuleInit` probes the table and does not create it.

```sql
CREATE TABLE knowledge_chunks (
  id          SERIAL PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content     TEXT NOT NULL,
  embedding   vector(768)
);
CREATE INDEX ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);
```

---

## API Endpoints

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/knowledge` | `READ_TEST_CASES` | List all documents |
| `GET` | `/knowledge/:id` | `READ_TEST_CASES` | Get one document |
| `POST` | `/projects/:projectId/knowledge` | `WRITE_TEST_CASES` | Create manual text document |
| `POST` | `/projects/:projectId/knowledge/upload` | `WRITE_TEST_CASES` | Upload a PDF or text file |
| `POST` | `/projects/:projectId/knowledge/confluence` | `WRITE_TEST_CASES` | Import from Confluence page URL |
| `PATCH` | `/knowledge/:id` | `WRITE_TEST_CASES` | Update document name/description |
| `DELETE` | `/knowledge/:id` | `DELETE_TEST_CASES` | Delete document + chunks + S3 file |
| `POST` | `/knowledge/:id/reindex` | `WRITE_TEST_CASES` | Re-chunk and re-embed an existing document |

---

## Ingestion Pipeline

All source types share the same indexing pipeline after text extraction:

```
Text content
    │
    ▼
  chunk()  — split into ~500 char chunks with 100 char overlap
    │           (splits on sentence boundaries where possible)
    │
    ▼
  For each chunk:
  generateEmbedding(text, 'RETRIEVAL_DOCUMENT') → 768-dim vector
    │
    ▼
  INSERT INTO knowledge_chunks (document_id, chunk_index, content, embedding)
    │
    ▼
  UPDATE knowledge_documents SET chunkCount, contentLength, indexedAt
```

### Source Type: `manual`
Direct text input. Content is chunked and embedded immediately.

### Source Type: `file`

1. Upload file to S3 (`StorageService.upload`).
2. Extract text:
   - **PDF**: `pdf-parse` library extracts plain text from the PDF.
   - **Text files** (`.txt`, `.md`, `.feature`, etc.): read buffer as UTF-8.
3. Chunk and embed.

### Source Type: `confluence`

1. Fetch the Confluence page via REST API (`confluence.atlassian.net/wiki/rest/api/content/{pageId}?expand=body.storage`).
2. Parse the Confluence XHTML storage format using `confluence-html-parser.ts`.
3. Extract clean plain text (strips HTML tags, converts tables/lists to readable text).
4. Chunk and embed.

**Confluence credentials** are loaded from the requesting user's personal settings (`confluenceToken`, `confluenceBaseUrl`, `confluenceEmail`).

---

## `searchChunks(projectId, query, limit): Chunk[]`

Pure vector similarity search over `knowledge_chunks`. Embeds the query and returns the top `limit` chunks by cosine distance:

```sql
SELECT content
FROM knowledge_chunks kc
JOIN knowledge_documents kd ON kd.id = kc.document_id
WHERE kd."projectId" = $2
ORDER BY kc.embedding <=> $1::vector
LIMIT $3
```

Called during AI generation to inject relevant product knowledge into the Gemini prompt.

---

## Chunking Strategy

- Target chunk size: ~500 characters
- Overlap: ~100 characters (sliding window)
- Split priority: sentence boundaries (`.\n`, `. `, `\n\n`) before hard character count splits
- Minimum chunk size: 50 characters (smaller chunks are merged with the next one)
