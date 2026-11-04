# ARCH-02–04 completion audit

Reviewed against the live GitHub issue descriptions using `gh`, the approved
architecture standard, and the release base
`e31205e1ac1a70c7e471ae0c5a587a235eb8927e`. Implementation review covers the branch
through `a00a285`; the subsequent docs-build repair is validated separately below.
All three issues remain open. No issue closure or merge is implied by this record.

## Follow-up implementation (November 5)

The user authorized fixing these findings. The Identity access gap is repaired:
backup membership/contact operations and audit actor projections now use owner
public capabilities, preserving the restore transaction and non-secret actor API.
An independent Spec recheck found no remaining runtime foreign Identity repository
or SQL access. The scheduler HTTP policy is extracted into Identity slices, leaving
zero context cycles. Two new Standards findings (noun slice naming and re-exporting
an internal scheduler module) were also corrected. See the
[Identity consumer contract](identity-directory-consumer-contract.md).

The optional logging duplication is removed. Chat tools use a project-scoped owner
lookup instead of catalog SQL. Execution live case/folder/workflow hydration now
uses plain owner projections and scoped consistent reads; see the
[Execution contract](execution-live-catalog-contract.md).

Intelligence search/embedding, active-case chat lookup and AI coverage analysis are
also repaired through catalog evidence capabilities; the paged implementation matches
the frozen previous SQL on real PostgreSQL. See the
[search contract](catalog-search-projection-contract.md). D-01/D-02 participants and
health evidence remain in progress.

The previously failing frontend suites are repaired: all 190 files / 1,885 tests
pass (seven existing skips). The strict committed 500cc07→59f1cbd startup comparison
passes with identical routes, OpenAPI, auth/storage, schema/migrations and schedules.
Later consumer refinements are checked separately before their final evidence.
Backend unit tests pass (1,151); disposable PostgreSQL tests pass (139 across 18
suites). Architecture checks pass with zero context cycles.

#163 meets its enforcement scope; #164's reported public-contract criterion is
resolved. #165 remains in progress: D-01/D-02 catalog participants and joined health evidence
still need owner capabilities.
The sections below preserve the initial audit and its completion sequence; they
are not a claim that repaired paths remain outstanding. No issue has been closed.

## Standards (initial audit)

No substantive new standards violation remains after comparing findings with the
release baseline. Four erased request types in migrated controllers were already
erased in the original controllers: user sync, workflow update, semantic search,
and metadata upsert. Adding class validation would change the preserved validation
contract and needs separate behavior hardening. Root-level slice suites retain
legacy coverage while exercising multiple extracted use cases; moving those tests
is cleanup, not a demonstrated correctness defect.

One optional P3 judgement call remains: the four GitHub discovery controllers
repeat request/success/failure logging. A shared logging interceptor could reduce
duplication later; retaining the existing logging does not block the migration.
No additional credential, transaction-participation, public-contract, ownership,
or job-plan-format violation was identified in the migrated implementation.

## Spec

| Issue | Verdict | Acceptance evidence or missing work |
| --- | --- | --- |
| [#163](https://github.com/rizaqpratama/testsaurus/issues/163) | Implemented for its stated enforcement scope | Resolved ESLint boundaries, slice/layer/ownership/public checks, exact exceptions, cycle ratchet and CI wiring; 706 files and 30 fixtures pass. The one documented legacy cycle does not permit new migrated-context cycles. Raw SQL meaning remains an explicit human review obligation, as the issue allows. |
| [#164](https://github.com/rizaqpratama/testsaurus/issues/164) | Partial; do not close | Identity owns its migrated operations and persistence, but “Other contexts use explicit Identity public contracts” is not yet true for backup/restore and audit actor queries. |
| [#165](https://github.com/rizaqpratama/testsaurus/issues/165) | Partial; do not close | Catalog slices and public capabilities are implemented, but “Execution, Intelligence, and other consumers use Test Management public contracts” is not yet true for all retained consumers. |

### #164: remaining runtime access

- `backend/src/project-backups/project-backups.service.ts:81–83` injects
  `ProjectMember`, `User`, and `Role` repositories. Restore also performs Identity
  lookups and membership writes directly. D-02 must replace these with owner-side
  export/restore participants in the existing shared transaction.
- `backend/src/audit-log/audit-log.service.ts:70–88` hydrates `actor` and reads
  Identity names/emails; `:111–123` joins and returns hydrated actors. A relation
  metadata exception does not authorize this runtime query. D-03 needs an actor
  projection/query contract preserving response shape and read semantics.

Other retained Identity entity references found by review are metadata callbacks or
central entity registration. They do not independently establish runtime access.
Solving backup alone will not finish #164 while audit actor hydration remains.

### #165: remaining runtime access

- `backend/src/ai-chat/graph/chat-tools.ts:93–114,270–285` performs catalog SQL.
- `backend/src/embedding/embedding.service.ts:110–140,197–215,274–300` and
  `backend/src/embedding/semantic-search.service.ts:149–160,395–397` retain
  catalog/embedding joined reads. These require coordinated ARCH-06 capabilities,
  preserving filtering, ranking, visibility, and consistent read behavior.
- `backend/src/test-runs/test-runs.service.ts:4020–4023,4640–4643` hydrates live
  catalog relations. ARCH-05 must use explicit catalog projections while preserving
  snapshots, deleted-case handling, authorization, and response compatibility.
- `backend/src/automation-health-check/automation-health-check.sql.ts:11–50`
  joins catalog, execution, and audit evidence. The documented evidence gate remains
  unresolved; splitting one joined statement into unrelated reads is not equivalent.
- D-01 dashboard/review and D-02 backup/restore still access catalog data. Their
  existing exceptions are temporary migration allowances, not completed acceptance.

### Concrete completion sequence

1. Resolve D-03 audit ownership and dependency direction with ARCH-07. Provide plain
   actor projections and an acyclic audit sink/query contract. Preserve transactional
   versus best-effort delivery and response fields; verify actor deletion and cache
   behavior. Remove runtime Identity hydration, retaining only required metadata.
2. Resolve D-02 backup orchestration and participant contracts with ARCH-07. Identity,
   Management, Execution and Intelligence each own export/restore of their data.
   Preserve one transaction, ID remapping, deletion/FK order, storage compensation,
   and post-commit work. Test rollback after each participant and real round trips.
3. Complete ARCH-05/06 consumer integration using owner capabilities. Replace live
   Execution hydration and Intelligence catalog SQL without exposing repositories,
   managers, SQL fragments or entities through public contracts. Verify selection,
   ranking, deleted relations, snapshots and authorization against release behavior.
4. Resolve D-01 and joined-health evidence with an acyclic query/composition design.
   Preserve joined-read visibility, repeatable-read isolation, project locking,
   revisions and transactional audit. Require PostgreSQL consistency tests.
5. Delete only the exceptions made obsolete by those changes. Repeat architecture,
   backend, PostgreSQL, browser and committed startup/API comparisons. Re-audit every
   literal acceptance criterion before declaring #164/#165 complete.

These steps implement the existing named ownership gates; moving whole cross-context
workflows into Platform or adding facade wrappers around foreign repositories would
not satisfy them. They extend beyond the five approved hardening fixes, all of which
are implemented. See [known gaps](arch-02-04-known-gaps.md) and the
[hardening plan](arch-02-04-hardening-plan.md).

## Verification and CI

Recorded migration evidence: backend 1,151 passing tests; disposable PostgreSQL 130
passing tests; all 18 Chromium gates pass; backend/E2E typechecks pass. Original
release startup comparison preserves 237 routes, 158 OpenAPI paths, auth/storage,
seven task types, schedules and restart behavior with only the declared Cucumber
schema delta. See the tracked startup/browser evidence and deployment limitations.

Final audit reran architecture validation: 706 files, 30 fixtures, one documented
legacy cycle, all passing. The PR's failed CI build exposed a missing Fumadocs
PostCSS configuration and UI/OpenAPI package incompatibility. Adding the Tailwind
PostCSS plugin configuration and pinning Core/UI to the compatible 16.9.2 release
restores the docs production build; immutable installation and high-severity audit
also pass. This does not establish that all CI steps pass.

The default-heap full build passed shared, backend, frontend and docs, then exhausted
MCP's approximately 2 GiB heap. A separate MCP production build and the complete
five-workspace `yarn build` pass with `NODE_OPTIONS=--max-old-space-size=4096`
(the final combined run reused four successful workspace build caches). The optional
parallel MCP typecheck was stopped to free memory for that build; a larger-heap
MCP typecheck pass is not claimed. The previously reproduced nine frontend
test failures remain separate; full-root checks are not claimed green. The
Vercel status reports “Deployment was blocked,” which is not evidence of a code
build failure and has not been bypassed or changed.

GitHub run 41839594686 passed the repaired docs compilation but then reproduced
MCP's default-heap exhaustion in `yarn build`. CI's build step now explicitly uses
the same bounded 4 GiB heap validated locally. This changes allocation only; it
does not disable TypeScript checks or alter the test step. Latest-head CI must
still be checked, including the known frontend failures.

Review summary: Standards — zero substantive introduced violations, one optional P3
duplication heuristic. Spec — two incomplete issues (#164 and #165); #163 meets its
stated scope. Exceptions do not close those acceptance gaps.
