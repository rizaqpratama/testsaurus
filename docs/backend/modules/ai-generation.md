# AI Generation Module

**Path**: `backend/src/ai-generation/`  
**Controller**: `AiGenerationController`  
**Service**: `AiGenerationService`  
**Current model**: `gemini-3-flash-preview`

## Overview

The AI generation module creates proposed Gherkin test cases from:

- raw acceptance criteria text
- Jira ticket content

It is enabled only when `GOOGLE_API_KEY` is configured.

## Endpoints

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/jira/tickets/:ticketId` | `READ_TEST_CASES` | fetch Jira ticket metadata |
| `POST` | `/workflows/run` | `WRITE_TEST_CASES` | canonical workflow runtime execution (page/chat adapters) |
| `POST` | `/workflows/run/stream` | `WRITE_TEST_CASES` | optional SSE workflow execution |

## Migration Note (May 24, 2026)

Legacy page-generation routes were removed:

- `POST /projects/:projectId/ai/generate`
- `POST /projects/:projectId/ai/generate-from-jira`

Use unified workflow runtime instead:

- `workflowType: test_case_generation`, `entrypoint: page:ai_generate`
- `workflowType: jira_generation`, `entrypoint: page:jira_generation`

## Current Generation Flow

1. optionally load generation profile content
2. retrieve similar existing test cases through embeddings
3. retrieve relevant product knowledge chunks
4. build the Gemini prompt
5. call `gemini-3-flash-preview`
6. parse proposed JSON output
7. attach `similarExisting` matches to each proposal
