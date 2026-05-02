---
phase: 01-foundation-stability
plan: 03
subsystem: shared-package
tags: [packaging, exports, turbo, typescript, shared]
dependency_graph:
  requires: []
  provides: [shared-package-resolution, frontend-type-export-fix]
  affects: [backend-build, frontend-build, turbo-pipeline]
tech_stack:
  added: []
  patterns: [npm-exports-field, files-field-restriction, export-type-star]
key_files:
  created: []
  modified:
    - shared/package.json
    - frontend/src/types/index.ts
decisions:
  - D-09: Add exports field to shared/package.json for explicit ESM/CJS dual resolution
  - D-10: Use export type * in frontend/src/types/index.ts for type-only re-export
  - D-11: Turbo ^build dependsOn already correct — no turbo.json changes needed
metrics:
  duration: ~5m
  completed: 2026-04-10
  tasks_completed: 2
  files_modified: 2
requirements:
  - FOUND-03
---

# Phase 1 Plan 03: Shared Package Packaging Fix Summary

**One-liner:** Added `exports` and `files` fields to `@testsaurus/shared` package.json for correct ESM/CJS resolution, fixed frontend type re-export to `export type *`, and verified full monorepo turbo build succeeds across all four workspaces.

## What Was Done

### Task 1: Add exports and files fields to shared/package.json (commit: 76d8aeb)

Added `exports` and `files` fields to `shared/package.json`:

- `exports["."]` with `import`, `require`, and `types` sub-fields pointing to `./dist/index.js` and `./dist/index.d.ts`
- `files: ["dist"]` to restrict package resolution to compiled output only

This gives Node.js and bundlers (webpack/SWC) an explicit resolution map, preventing fallback to package root scanning and ensuring consumers always resolve from `dist/`.

### Task 2: Build shared package and verify full-stack build (commit: 3705645)

- Updated `frontend/src/types/index.ts` from `export * from '@testsaurus/shared'` to `export type * from '@testsaurus/shared'` (D-10)
- Built shared package: `cd shared && npm run build` produces `dist/index.js` and `dist/index.d.ts`
- Confirmed `turbo.json` already has `"dependsOn": ["^build"]` — no changes needed (D-11)
- Ran `npm run build` from repo root: all 4 workspaces (shared, backend, frontend, docs-site) built successfully in 1m3s

## Deviations from Plan

None — plan executed exactly as written.

Note: `shared/dist/` is listed in `.gitignore` (correct — build artifacts should not be committed). The dist is generated at build time by `npm run build`.

## Verification Results

- `grep '"exports"' shared/package.json` — match found
- `grep '"files"' shared/package.json` — match found
- `ls shared/dist/index.js shared/dist/index.d.ts` — both exist after build
- `grep "export type \*" frontend/src/types/index.ts` — match found
- `npm run build` — exits 0, all 4 workspaces: `Tasks: 4 successful, 4 total`
- No "error TS" or "Type error" in build output

## Known Stubs

None.

## Threat Flags

None — no new network endpoints, auth paths, or schema changes introduced.

## Self-Check: PASSED

- `76d8aeb` — feat(01-03): add exports and files fields to shared/package.json — FOUND
- `3705645` — feat(01-03): build shared package and fix frontend type re-export — FOUND
- `shared/package.json` exports field — present
- `frontend/src/types/index.ts` uses `export type *` — confirmed
