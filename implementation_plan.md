# Implementation Plan

RequestFeedback = true

## Issue Summary
`POST /api/v1/projects/:projectId/cucumber-import` fails with `PayloadTooLargeError: request entity too large` before controller execution. The current Nest bootstrap in `backend/src/main.ts` uses the default Express JSON body parser limit, while the cucumber import endpoint accepts a full `scenarios` array from the frontend.

## Likely Root Cause
The request body for large imports exceeds the default JSON parser size limit, so Express rejects the request before Nest validation and controller logic run.

## Proposed Changes
1. Configure the backend JSON and URL-encoded body parser limits explicitly in `backend/src/main.ts`.
2. Set the limit high enough for bulk cucumber scenario imports while keeping the change scoped to parser configuration rather than altering endpoint payload contracts.
3. If the repo already has backend e2e coverage around bootstrap or import flows, add or adjust focused coverage; otherwise validate with a targeted manual request or existing tests.

## Files To Modify
- `backend/src/main.ts`
- `task.md` (progress tracking after approval)
- Optional test file if an appropriate focused backend test exists

## Validation Plan
- Run targeted backend tests if a relevant focused test exists.
- If no focused automated coverage exists, verify by sending a large cucumber import payload that previously failed and confirm the request reaches the controller/service layer.

## Trade-offs
- Raising the global parser limit is the smallest fix, but it applies to all JSON endpoints rather than only cucumber import.
- A route-specific parser would be tighter, but adds more complexity to Nest bootstrap and routing setup for a temporary migration feature.

## Open Questions
- Choose the exact parser limit size based on typical cucumber import payloads observed in this environment.
