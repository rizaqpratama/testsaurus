# ARCH-02–04 checkpoint

## Completed November 5

Issues #163, #164 and #165 are implemented; final code is `f360588` and the
[completion audit](arch-02-04-completion-audit.md) supersedes earlier partial
verdicts below. Standards has zero actionable findings; Spec's final P2 project-lock
finding is fixed, with no outstanding findings. Explicit D-01–D-03 participant
ownership decisions are recorded without expanding this work into ARCH-07.

Final evidence: backend 1,155 tests; frontend 1,885 tests; PostgreSQL 151 / 20 suites;
architecture 782 files, 30 fixtures, zero cycles; production Chromium 18 / 18;
exact release-base startup/restart/API/OpenAPI/auth/storage/schema/tasks pass.
Backend/frontend/shared typechecks pass; optional MCP typecheck was stopped after
10 minutes without a result, so full root typecheck is not claimed. The final code
CI check is recorded in the completion audit. Vercel remains externally blocked.

Only documentation/evidence may follow `f360588`; compare its production source
trees before attributing subsequent metadata commits to a different code build.
The remaining historical notes below describe the implementation sequence.


Worktree: `/Users/ekkisyam/Workspace/qa/qax/testsaurus`
Branch: `refactor/arch-02-04-boundaries-identity-catalog`
Release base: `e31205e1ac1a70c7e471ae0c5a587a235eb8927e`
Target: `release/refactor-hexagon-arch`

The user approved the original implementation, manually tested it, and authorized
commit/push. c42a496 was pushed. They then approved planning and implementing the
five hardening fixes in arch-02-04-hardening-plan.md, and resumed after a usage reset.
Use gh CLI for GitHub. Do not close issues, merge, or alter unrelated `.local/`,
`work/` and `backend/allure-report/` directories.

## Consolidated implementation

- #163: resolved import/layer/slice/ownership/public-contract validation, exact legacy
  import/operation/cycle inventories, retired-root checks, 30 fixtures and CI wiring.
  Stale/duplicate cycle exceptions fail. Only one legacy cycle remains: Identity /
  Platform through scheduler HTTP authorization. Migrated contexts remain acyclic.
- #164: 52 Identity slices, entities, API-key/JWT/auth/scopes, owner-side authorization
  and controlled credentials. Platform supplies crypto; existing-row custody persists.
- #165: 71 Management slices, catalog entities/rules, Cucumber import, coverage/health
  orchestration and schedulers, GitHub catalog discovery and definition formats.
  Execution/Intelligence consume plain public capabilities on migrated paths.
- Opaque transaction scopes preserve connection/isolation/locks; overview evidence and
  post-commit enrichment register in the acyclic direction. Four semantic/embedding
  endpoints are Intelligence slices. Dispatch compilation/runtime stays Execution.
- 3356b6b: Platform PartialTaskFailureError replaces the scheduler's business error
  import while preserving health name/message/counts. Historical outline/reference
  migrations use frozen migration-local rules. Six legacy cycles were removed.
- be5b4ff: transactional Cucumber skip table repair, singular/plural/neither/dual data,
  conflicts/ID allocation/constraints, retained dual source, explicit unsafe-down
  refusal. The import test no longer patches its own schema. See repair contract.
- d9a352d: @testsaurus/shared is a backend runtime dependency. Production focus had
  omitted it and caused MODULE_NOT_FOUND. Developer env files are excluded from builds.
- 6c7d200 browser hardening: HTTPS JWKS/test session fixture, 18 real production browser gates,
  authenticated catalog/manual-result smoke, corrected report API prefix and protected
  page authentication. RustFS replaces the unpullable MinIO test image; production S3
  config is unchanged. Tests use loopback ports and clean owned stacks/TLS material.

Read progress, known-gaps, hardening-plan, repair/deployment and public capability /
transaction contracts before altering ownership, schema or consistency behavior.

## Validation

Node 24 backend production build and typecheck pass. Full backend: 101 files / 1,151
passing tests; 17 opt-in files / 131 skipped without fixtures. Disposable PostgreSQL:
16 suites / 130 tests pass, including actual historical replay/down and all repair
cases. Architecture: 706 files / 30 fixtures pass; migrated graph acyclic, one legacy
cycle. E2E typecheck and all 18 Chromium gates pass (no failures/skips).

3356b6b passed strict c42a496 startup/API/schema comparison. be5b4ff passed the same
with the reviewed cucumber-skip-schema-delta.json: one added migration and fresh-table
rename only. All 237 routes / 158 OpenAPI paths, auth/storage, seven task types,
schedules and restart checks remain exact. 6c7d200 also passed direct original-release comparison with that exact schema delta.
Final evidence is recorded with progress and arch-02-04-startup-evidence.json.

A root frontend unit run found nine failures in ReviewCaseList/ProjectTree; the exact
nine reproduce from a clean c42a496 archive with unchanged dependencies (90 tests pass
in those two suites). Do not report full frontend units as green. Root typecheck also
hit the unchanged MCP workspace's default ~2 GiB heap limit after backend/frontend/
shared passed. Backend and E2E checks pass separately. See known-gaps.

Important correction: validation commands used disposable databases, but the already-
running user dev watcher automatically applied the registered Cucumber repair locally.
A read-only loopback migration-table query confirmed it. Earlier claims that the local
DB was untouched were incorrect and are corrected in progress/repair/known-gaps notes.
Do not attempt automatic down or any further local/live reconciliation. No production
DB was accessed. The migration's safe-deployment and conflict limits remain explicit.

D-01–03 dashboards/review, backup/restore and audit stay whole under exact exceptions;
joined health evidence and legacy Execution/Intelligence SQL/hydration await #166–168.
Interactive provider login/callback/refresh and external integrations are not covered
by the fixture-owned session smoke. Do not claim #164 or #165's full acceptance is
closed: backup/restore still queries Identity repositories and audit hydrates actors;
Execution/Intelligence and cross-cutting consumers retain catalog access. #163 meets
its stated enforcement scope. See arch-02-04-completion-audit.md for the reviewed
paths, separate Standards/Spec findings and concrete completion sequence.

The final audit also repaired PR #225's docs build: configure Tailwind's PostCSS
plugin and pin Fumadocs Core/UI to compatible 16.9.2. Docs production build, immutable
installation, high-severity audit and repeated architecture checks pass. Full-root
CI is not claimed green; retain the frontend/MCP limitations above and check the
latest GitHub run before reporting CI status. Final full production build passes
with `NODE_OPTIONS=--max-old-space-size=4096` (five workspaces, four reused successful
build caches); default-heap MCP and frontend unit limits remain. Vercel reported deployment blocked;
no deployment/account settings were changed.

GitHub reproduced MCP heap exhaustion after the docs fix (run 41839594686). The
workflow build step now sets the verified 4 GiB NODE_OPTIONS allocation; no test or
type-checking step was disabled. Check latest-head CI rather than citing that older
failed run as the result of the heap fix.

## Commands

Use Node 24. The user's interactive zsh now switches from .nvmrc automatically; tool
noninteractive shells may still need the explicit PATH:

```sh
export PATH=/Users/ekkisyam/.nvm/versions/node/v24.22.0/bin:$PATH
corepack yarn build:backend
corepack yarn workspace testsaurus-backend typecheck
corepack yarn architecture:check
corepack yarn test:architecture
corepack yarn test:backend
corepack yarn test:migration:persistence
node backend/scripts/validate-arch01-startup.cjs c42a496 HEAD /private/tmp/testsaurus-next-startup docs/architecture/cucumber-skip-schema-delta.json
cd e2e
corepack yarn typecheck
corepack yarn test
```

Docker checks need socket access and own disposable services. Startup requires committed
snapshots. E2E needs Chromium/OpenSSL and free loopback ports; memory-constrained Docker
can use the dedicated serial builder documented in e2e/README.md. Do not run root
`yarn test` when intending E2E. Root unit failures/heap limits above remain separate.
Run graphify query for code questions and graphify update . after source changes.

## Active findings follow-up (November 5)

Latest user request: fix the reported findings. Continue implementation, not just
another audit. db5c75c fixes all nine frontend assertions (190 suites/1,885 pass).
a4ae203 adds Identity backup/directory participation, consistent audit actor reads,
scheduler HTTP slices, chat owner lookup and shared GitHub logging. 4ecf212 and
59f1cbd restore exact scheduler OpenAPI compatibility. Strict 500cc07→59f1cbd startup
comparison passed; tracked evidence is arch-02-04-findings-identity-evidence.json.

Subsequent refinements narrow contact versus audit actor projections, fix two
Standards findings (noun slice names and an internal scheduler module re-export),
and replace Execution live case/folder/workflow hydration with owner capabilities.
Tests: backend 1,151; frontend 1,885; disposable PostgreSQL 139/18 suites; architecture
zero cycles. Original #164 runtime access finding is resolved by independent review.

Still implement #165 Intelligence embedding/hybrid-search catalog access, D-01/D-02
catalog participant access, and joined-health evidence owner integration. Preserve
SQL/filter/ranking/read consistency and restore atomicity; no foreign SQL wrappers
or raw handles in public contracts. Metadata relation annotations remain for TypeORM/
Swagger only. Use the new Identity and Execution contracts as reference. Recheck
API parity and browser gates after final committed changes, update graphify and push
checkpoints on the same authorized branch. Leave issues open and unrelated local
folders untouched. Current user request authorizes these follow-up fixes.

## Search follow-up checkpoint

cc64c7f is pushed and its Node.js GitHub CI passes (41928261164); Vercel remains
externally blocked. Strict 500cc07→cc64c7f startup/API/schema parity passes.
Subsequent search integration removes Intelligence catalog SQL (except the existing
index FK schema declaration): CatalogSearchFacade owns predicates, embedding input,
derived catalog writes and paged text/tag evidence. Intelligence owns vectors,
provider calls, ranking and MMR. Shared read scopes preserve visibility. Page size
is bounded at 1,000 and per-page top pools merge globally without population loss.
AI coverage and active-case lookups also use public owner capabilities.
Tests: backend 1,154/102 files; PostgreSQL 145/19 suites; architecture 757/zero cycles.
The search contract and frozen previous-query PG oracle document exact compatibility.

Next implement D-02 catalog backup/export/restore participation, D-01 dashboard/review
catalog access (including project locks and filter predicates), automation-reporting's
Project lock, and the joined health evidence contracts. Do not stop after reporting
these as remaining: the user's latest request authorizes fixing them. Preserve the
original writer transaction, FK/deletion order, ID maps, storage compensation and
read isolation. Add PostgreSQL equivalence/rollback/lock evidence and then recheck
final startup/browser/CI and issue acceptance. Metadata callbacks alone may remain.
