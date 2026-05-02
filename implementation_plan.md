# Implementation Plan

RequestFeedback = true

## Goal
Allow MCP server authentication via Testsaurus API key (`x-api-key`) instead of requiring Auth0 JWT bearer token.

## Root Cause
- MCP server currently hardcodes `Authorization: Bearer <BACKEND_TOKEN>` and fails when only API key is provided.
- Backend already supports API key auth in `ApiKeyGuard` (header `x-api-key`), so client-side auth header selection is the missing piece.

## Proposed Fix
1. Update MCP entrypoint env handling:
   - accept `BACKEND_API_KEY` (preferred) and `BACKEND_TOKEN` (fallback for compatibility)
   - fail startup if neither is provided
2. Update MCP backend client auth header behavior:
   - if API key provided: send `x-api-key: <key>`
   - else: send `Authorization: Bearer <token>`
3. Update MCP server instructions/error text to mention API key support.
4. Keep MCP tool behavior unchanged.

## Files To Change
- `mcp-server/src/index.ts`
- `mcp-server/src/client.ts`

## Verification
1. `npm.cmd run build --workspace=@testsaurus/mcp-server`
2. Start MCP server with `BACKEND_API_KEY` only and confirm startup succeeds.
3. Execute one MCP read tool call to confirm authenticated backend access.
