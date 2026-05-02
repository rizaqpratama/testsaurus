# Implementation Plan

RequestFeedback = true

## Goal
Add `mcp-server/README.md` with usage and setup instructions for local developers and MCP clients.

## Root Cause
- MCP server package currently has no README, so setup, auth env vars, and available tools are undocumented.

## Proposed Fix
1. Create `mcp-server/README.md` with:
   - package purpose
   - prerequisites
   - install/build/start commands
   - required env vars (`BACKEND_URL`, `BACKEND_API_KEY`, `BACKEND_TOKEN`)
   - auth precedence (API key preferred)
   - list of MCP tools exposed by this server
   - troubleshooting section for common auth/connectivity errors
2. Keep implementation code unchanged.

## Files To Change
- `mcp-server/README.md`

## Verification
1. Validate README commands/paths against current `mcp-server/package.json`.
2. Ensure listed tools match files under `mcp-server/src/tools`.
