# Project dashboards — Part 1

Implemented for issue #109 on `issue/109-testsaurus-dashboard`.

## Using the shell

The project overview links to `/projects/[projectId]/dashboard`. The overview remains the project landing page and retains the existing reports. The new shell supports an empty project default, up to 20 named private dashboards per user/project, remembered selection, independent copies, rename through Edit, Save/Cancel, reset, and deletion with default fallback.

The production widget catalog is intentionally empty. Part 2 adds the real Error Rate provider and view renderers. No sample metric values appear in production.

Shared-default editing requires `MANAGE_PROJECT_DASHBOARDS`. A new built-in **Dashboard Admin** role contains only that scope; explicitly assign it alongside the appropriate content role. Existing Member/Tester roles are not silently granted management permission. Super-admin JWT access follows the existing policy; API keys always honor their embedded project restrictions and scopes. Admin status does not expose another user's private dashboards.

## Architecture and storage

- `shared/src/dashboard.ts`: identities, versioned metric/view configuration, canonical result variants, capabilities, catalog, responsive layouts, and limits.
- `backend/src/dashboards/dashboard-access.policy.ts`: current membership, API-key restrictions, private ownership, shared editing, and all-required metric scopes. Future viewer grants extend this policy; no sharing tables or UI are installed.
- `dashboards.service.ts`: transactional lifecycle and remembered selection. Writes lock the owning project row, including initial default creation and quantity checks. Revision conflicts return HTTP 409 without overwriting a newer dashboard.
- `dashboard.entity.ts`: numeric dashboard/project/user IDs, UUID widget identities, one project default via a partial unique index, owner-scoped normalized personal names, and preference cascades. Widgets are stored as one JSONB collection on their dashboard rather than separate rows, so Save replaces the collection atomically and widget identities cannot resolve to another dashboard's records. This is a deliberate storage refinement of the planned dashboard/widget/preference entities.
- `widget.registry.ts`: explicit metric registration, permission-filtered catalog, config validation before querying, four-worker batch execution, per-widget errors, query deduplication independent of view, and no hidden-widget fetch. Metric definitions supply their own project-reference/config checks as each metric ships.
- `widget-validation.ts`: provider-independent shape and responsive grid bounds. Unknown/forbidden saved widgets can stay unchanged or be removed; they cannot be newly added or reconfigured.
- `dashboard-backup.ts`: only shared configuration is exported. Restore generates fresh dashboard/widget identities, remaps known folder/tag/run references, reports missing references and unknown metrics/versions, and retains recoverable configuration. Older backups receive the empty starter. Private dashboards and preferences are excluded; existing private dashboards are not overwritten. Default restore is audited and retains the existing restore permission.
- Frontend `dashboard/`: isolated edit drafts, explicit save/discard/stay switching, conflict recovery, pointer and keyboard move/size controls, collision settlement, 12/6/1-column layouts, independent widget results, and abort/obsolete-response protection. The workspace remounts across project/user changes. View renderers and metric config editors have separate extension registries; metric slices install implementations without changing dashboard persistence or layout.

The reversible migration is `1761400000000-CreateDashboards.ts` and is registered in the standard database configuration. Normal backend startup applies pending migrations through the existing migration runner.

## API

All paths are under `/api/v1/projects/:projectId`, authenticated through the existing JWT/API-key flow and wrapped in `{ data, meta }`.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/dashboards` | Shared default plus caller-owned dashboards and selected ID |
| POST | `/dashboards` | `{ name, sourceDashboardId? }`; copy omissions are reported |
| GET | `/dashboards/:dashboardId` | Same-project accessible definition with capabilities |
| PUT | `/dashboards/:dashboardId` | Atomic `{ expectedRevision, name, widgets }` save |
| DELETE | `/dashboards/:dashboardId?expectedRevision=N` | Owner-only personal delete; shared deletion refused |
| POST | `/dashboards/:dashboardId/reset` | Revision-checked reset: personal copies current default, shared restores starter |
| PUT | `/dashboard-preference` | `{ dashboardId }`; accessibility checked before saving |
| GET | `/dashboard/widget-catalog` | Permitted implemented metrics, currently empty |
| POST | `/dashboard/widgets/data` | `{ widgets }`, maximum 30, per-ID results; malformed envelopes return 400 |

## Verification

Focused tests cover membership revocation, API-key allowlists/scopes, private ownership, shared management permissions, catalog filtering, batch isolation/deduplication, restricted config preservation, backup export/old archives/reference remapping, multiple dashboard selection, draft cancel/conflict/switch choices, repeated widget instances, and breakpoint independence/collision handling.

The opt-in `dashboards.persistence.spec.ts` uses a dedicated disposable PostgreSQL container on `127.0.0.1:35439`, database `dashboard_test`, and runs only with `DASHBOARD_TEST_POSTGRES=1`. Never point this fixture at an application database. It verifies default creation concurrency, name/quantity constraints, route ownership, stale saves, audit writes, atomic widget collection saves, independent copies, reset, selection/delete fallback, cascade rules, and migration up/down. Test schemas avoid Vitest's different decorator metadata inference; compiled production entity metadata is validated separately.

Backend/frontend/shared typechecks, backend build, and frontend webpack production build passed. The normal Turbopack build could not complete in this environment because its local worker port was denied. The webpack build reports existing shared-package export warnings in unrelated application areas. The configured frontend lint command (`next lint`) is incompatible with the installed Next.js version. The MCP workspace typecheck exhausted the default heap and its increased-heap retry was stopped after stalling. No deployment or browser E2E run is claimed.

Next bounded slice: Part 2 — Error Rate, including its saved-snapshot reads, real catalog entry, view renderers, and widget lifecycle integration.
