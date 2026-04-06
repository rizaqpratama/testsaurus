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
| `POST` | `/projects/:projectId/ai/generate` | `WRITE_TEST_CASES` | generate from acceptance criteria |
| `POST` | `/projects/:projectId/ai/generate-from-jira` | `WRITE_TEST_CASES` | generate from Jira ticket |

## Current Generation Flow

1. optionally load generation profile content
2. retrieve similar existing test cases through embeddings
3. retrieve relevant product knowledge chunks
4. build the Gemini prompt
5. call `gemini-3-flash-preview`
6. parse proposed JSON output
7. attach `similarExisting` matches to each proposal
