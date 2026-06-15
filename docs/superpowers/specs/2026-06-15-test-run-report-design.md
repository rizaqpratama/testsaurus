# Test Run Report Design

Date: 2026-06-15
Status: Draft for review

## Summary

Generate a read-only report automatically whenever a test run reaches `completed`.

Each test run owns one canonical report. If the run is reopened and later completed again, the same report is regenerated and overwritten rather than versioned.

The report supports both:

- internal authenticated access for project members
- optional public sharing through a revocable link

The report is optimized for reading and sharing, not editing. It uses a hybrid layout: summary first, then grouped hierarchical results with collapsible detail. Authenticated users can export the report as a single HTML file.

## Goals

- Automatically generate a report when a test run is completed.
- Preserve the report as a read-only publication of the run at the time it was last completed.
- Support both internal and public sharing modes for the same report.
- Allow public sharing to be revoked immediately.
- Include report artifacts and attachments in the public share experience.
- Provide an authenticated single-file HTML export.
- Reuse existing test run snapshot data so the report remains stable even if underlying test cases change later.

## Non-Goals

- No direct editing of a report.
- No separate version history for reports in this first design.
- No public HTML export download.
- No requirement to inline very large binary artifacts into the standalone HTML export.
- No change to the existing execution flow route as the primary editing surface.

## User Decisions Captured

- Report generation: automatic on completion.
- Visibility modes: support both internal and public access.
- Public-link lifecycle: explicit enable, copy, and revoke actions.
- Post-completion edits: allowed by reopening the run, with the same report overwritten on the next completion.
- Public attachments: included in the public share flow.
- Report reading shape: hybrid summary plus grouped hierarchy.
- HTML export: authenticated users only.

## Recommended Approach

Create a persistent report model tied one-to-one to a test run and serve it through dedicated report routes.

Reasons:

- It gives the product a stable report identity instead of treating report behavior as a display mode of the live test run page.
- It cleanly supports both authenticated and public access over the same underlying report.
- It makes revocation explicit and enforceable.
- It allows HTML export to be generated from a normalized report payload rather than from live UI state.
- It fits the existing test run snapshot model in `backend/src/test-runs/`.

## User Experience

### Run Completion Behavior

When a run transitions to `completed`, Testsaurus automatically generates or refreshes its report.

- users do not need to click a separate `Generate report` action
- the run remains the editable source of truth
- the report remains read-only

If the run is later reopened and completed again, the report refreshes in place.

### Internal Report Route

Add a dedicated internal route:

- `/projects/[projectId]/reports/[reportId]`

This page is the primary report-reading surface for signed-in users.

### Public Report Route

Add a public route:

- `/reports/public/[shareToken]`

This route does not require login. It renders the same report content in a reduced, read-only layout.

### Report Index

Use the existing reports area as the index:

- `/projects/[projectId]/reports`

This page lists generated reports and exposes share-management actions.

Each row should show at least:

- report title
- source test run
- generated time
- overall outcome
- public-link state

### Report Layout

The default report shape is hybrid:

1. summary header first
2. grouped hierarchical results second
3. collapsible sections for readability

The summary header should include:

- run name
- final outcome
- total cases
- passed, failed, skipped, not executed counts
- pass rate
- started and finished times
- duration when available

Grouped detail should follow the folder and test-case hierarchy already familiar from the test run experience, but rendered in a read-only form optimized for scanning.

### Share Management

Authenticated users should have access to:

- `Enable public link`
- `Copy public link`
- `Revoke public link`

Revocation must immediately invalidate:

- the public report page
- any public artifact URLs derived from the report share token

Re-enabling public access should mint a new token instead of reusing the old one.

### HTML Export

Authenticated users can export the report as a standalone HTML file from the internal report page.

The public report page does not expose export.

## Backend Design

### Core Model

Add a persistent report entity keyed to one test run.

Fields:

- `id`
- `projectId`
- `testRunId`
- `title`
- `status`
- `generatedAt`
- `lastCompletedAt`
- `publicShareEnabled`
- `publicShareTokenHash`
- `publicShareEnabledAt`
- `publicShareRevokedAt`
- `exportedHtmlStorageKey`
- `payload`

`payload` should store a normalized read model for fast rendering rather than reconstructing the full view from many live joins on every request.

### Source Data

Build the report from the run as completed, using existing snapshot-based fields where possible:

- run metadata
- item execution statuses
- step statuses
- notes
- artifacts
- `snapshotTitle`
- `snapshotSteps`
- `snapshotStepsList`
- `snapshotTags`
- `snapshotFolderId`

This keeps the report faithful to the run even if the underlying test case title, folder, or content later changes.

### Generation Trigger

Trigger generation when a run status update transitions into `completed`.

Expected behavior:

1. detect the transition to `completed`
2. load the fully populated run and item data
3. compute summary metrics
4. create or update the canonical report row
5. optionally refresh cached export output

If the run is reopened and later completed again, generation should upsert the same report rather than creating a new one.

### Generation Status

Track report generation state independently from the test run state.

Report-generation statuses:

- `pending`
- `ready`
- `failed`

This allows a run to be completed even if report generation fails.

### Public Access Model

Public access should be token-based and revocable.

Implementation principles:

- store only a token hash, not the raw token
- validate token on every public report request
- validate token again on every public artifact request
- disable access immediately on revoke

Public artifact access should not rely on permanent raw storage URLs. It should flow through backend endpoints that validate the report share token and then stream the file.

### Artifact Delivery

Internal users can continue to access artifacts through authenticated endpoints.

Public users should access report artifacts through report-scoped public endpoints such as:

- report page loads by public share token
- artifact URLs derive from that same public share authorization context

This is important so revoking the share link also revokes artifact access.

### Export Generation

The HTML export should be generated from the persisted report payload, not from frontend DOM capture.

The output should be one self-contained HTML file with:

- inline CSS
- minimal inline JS only when needed for simple expand/collapse behavior
- embedded report data
- inline previewable artifacts when practical

Large non-preview binary artifacts should not be forced into the HTML file. Instead:

- include previewable assets where feasible
- exclude oversized or unsuitable binaries
- mark those binaries as available only in the authenticated app

This preserves the single-file export goal without creating unusably large HTML files.

## Frontend Design

### Internal Report Page

Primary responsibilities:

- render report summary
- render grouped hierarchical result sections
- expose authenticated actions

Expected actions:

- `Export HTML`
- `Enable public link`
- `Copy public link`
- `Revoke public link`

This page should omit all run-editing controls. It is not the execution interface.

### Public Report Page

The public page should reuse the same report content shape but with a reduced shell:

- no project-management navigation
- no edit or execution actions
- no export action
- artifact access resolved through public token authorization

### Report Index Page

The reports index at `/projects/[projectId]/reports` should become the main management view for generated reports.

Interactions:

- open report
- see last generation state
- see public-link enabled or disabled state
- copy link
- revoke link

If report generation can fail, the index should also surface the failure state clearly.

## Data Shape

The stored report payload should be a dedicated read model, not a thin pointer to the live run tables.

Payload sections:

- report metadata
- summary metrics
- hierarchy tree or grouped sections
- item-level result records
- step-level result records
- notes
- artifact metadata

This keeps report rendering fast and predictable and reduces coupling between the report UI and the mutable execution view.

## Error Handling

### Generation Failure

If report generation fails:

- the run still remains completed
- the report record reflects `failed`
- internal users see a clear generation failure state
- authenticated users should be able to retry generation

### Revoked or Invalid Public Access

If a public token is invalid or revoked:

- return a clean not-found or access-revoked page
- do not leak internal error detail

### Missing Artifacts

If a report references artifacts that no longer exist in storage:

- keep the report readable
- mark those artifacts as unavailable
- avoid failing the entire report page

## Security Model

- Internal report access uses the normal authenticated permission model.
- Public access is opt-in per report.
- Public access is mediated through revocable tokens.
- Artifact access inherits the same internal or public authorization model as the report view.
- Revocation invalidates the current token and all URLs derived from it.
- Re-enable issues a new token.

## Testing Strategy

### Backend

Add tests for:

- automatic generation on transition to `completed`
- overwrite of the same report on re-completion
- summary metric calculation
- public token creation
- public token revocation
- token rotation when public sharing is re-enabled
- public report access with valid token
- public artifact access with valid token
- denied access after revoke
- export generation using stored payload
- large-binary exclusion behavior for export

### Frontend

Add tests for:

- internal report rendering
- public report rendering without edit controls
- report index listing and share-state display
- enable, copy, and revoke link actions
- export action visibility only on authenticated internal report pages
- failure-state rendering when generation status is `failed`

### Integration

Add end-to-end or integration coverage for:

- complete a run and verify report creation
- reopen a run, complete again, and verify the same report is updated
- enable public sharing and verify anonymous access
- revoke public sharing and verify public access is blocked
- export HTML and verify standalone output structure

## Risks and Constraints

- The current test run update path must reliably distinguish a transition into `completed` from non-terminal updates.
- Public artifact delivery must avoid exposing permanent raw storage URLs.
- Export size can grow quickly if too many previewable assets are inlined.
- The reports index route exists in navigation already, so implementation should converge on that route instead of introducing a parallel report area.

## Implementation Boundaries

This design covers:

- automatic report generation
- internal and public access
- share revocation
- authenticated HTML export
- report index and report detail experiences

This design does not include:

- report version history
- diff between report generations
- public export downloads
- analytics dashboards beyond the report summary itself

## Recommendation

Implement reports as a persistent, read-only publication model layered on top of completed test runs.

The core behavior is:

- complete a run
- auto-generate or refresh its canonical report
- allow internal reading by project members
- optionally enable a revocable public link
- allow authenticated standalone HTML export

This satisfies the requested workflow while keeping report identity, sharing, revocation, and export behavior explicit in the product model.
