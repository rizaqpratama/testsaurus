# ARCH-02–04 checkpoint

Worktree: `/Users/ekkisyam/Workspace/qa/qax/testsaurus`
Branch: `refactor/arch-02-04-boundaries-identity-catalog`
Release base: `e31205e1ac1a70c7e471ae0c5a587a235eb8927e`
Target: `release/refactor-hexagon-arch`

The user resumed after a usage reset and authorized implementation. Use gh CLI for
GitHub. No issue has been closed, no branch pushed and no PR opened. Preserve the
unrelated untracked `.local/`, `work/` and `backend/allure-report/` directories.

## Consolidated implementation

- #163: resolved-import/layer/slice/ownership/public-contract checks, exact temporary
  import/runtime-cycle/controller-operation inventories, and 29 enforcement fixtures.
  Retired Identity/catalog roots reject new source. Local/CI commands are wired.
- #164: 34 Identity slices, entities, API-key/JWT/auth/scope contracts, owner-side
  authorization resolvers and controlled credential use. Generic crypto remains
  unchanged in Platform. Existing-row model-card sealed payload persistence remains.
- #165: 68 Management slices cover tags, projects, folders, suites/workflows, cases/
  metadata/search/embedded scenarios, Cucumber browse/import/sync/skips, coverage and
  health orchestration. Entities and shared catalog rules now live in Management.
- Execution and Intelligence use plain catalog capabilities for migrated operations.
  Opaque transaction participation preserves existing connections/isolation/locks.
  Overview evidence and optional post-commit enrichment register in the acyclic
  direction. Four semantic/embedding endpoints are Intelligence slices.
- GitHub catalog discovery belongs to Management; Execution branch configuration uses
  its public discovery facade. There is no persisted job-plan module in this checkout:
  Management owns pure definition-format rules; Execution owns compilation/runtime.
- Coverage/health scheduler adapters/bootstrap/module composition now live in
  Management. Both remain explicitly loaded by AppModule; all seven tasks must match.

Read arch-02-04-progress.md, arch-02-04-known-gaps.md, the credential/transaction/
project/dispatch contracts, and canonical architecture conventions before changing
ownership or transaction timing. The standard is authoritative despite its status.

## Validation and limits

Node 24 backend build/typecheck pass. Full backend: 99 files / 1,146 tests pass;
16 opt-in files / 118 tests skip without fixtures. PostgreSQL: 15 suites / 117 pass.
Architecture: 701 files pass, seven documented legacy cycles, migrated-context graph
acyclic. Backend Scope names/values equal release; frontend's missing AI_CHAT picker
entry is pre-existing. Graphify update has been run after code batches.

Clean startup comparison passed for consolidated production commit 88c3612. Evidence
is recorded in arch-02-04-startup-evidence.json and the final progress checkpoint.
It compares 237 routes, 158 OpenAPI paths, schema/migrations, task registrations/
schedules, restart, real JWT/API-key authorization and disposable storage roundtrip.

The new import persistence test exposed a release defect: singular migration table
`cucumber_migration_skip` versus plural entity `cucumber_migration_skips`. The test
repairs only its disposable fixture when necessary. Production schema is unchanged;
this test is not evidence that fresh release Cucumber import works unmodified.

D-01–03 joined dashboards/review, backups and audit remain whole under their exact
exceptions. Health joined evidence, legacy Execution relation hydration and
Intelligence hybrid SQL await ARCH-05/06/07 owner contracts. Do not close #165 or
claim the full multi-context migration complete without resolving those acceptance
conditions. No blanket baseline regeneration, unrelated operation migration,
transaction splitting, schema redesign or live-database repair is authorized here.

## Commands

Use Node 24 (the shell default may be Node 22):

```sh
export PATH=/Users/ekkisyam/.nvm/versions/node/v24.22.0/bin:$PATH
corepack yarn build:backend
corepack yarn workspace testsaurus-backend typecheck
corepack yarn workspace testsaurus-backend architecture:check
corepack yarn workspace testsaurus-backend test:architecture
corepack yarn test:backend
corepack yarn test:migration:persistence
node backend/scripts/validate-arch01-startup.cjs e31205e1ac1a70c7e471ae0c5a587a235eb8927e HEAD /private/tmp/testsaurus-arch0204-next-startup
```

The last two commands use newly owned disposable Docker services and need socket
access. The persistence driver compiles production metadata and never connects to
existing local databases. Startup snapshots must be committed. The comparison
canonicalizes schema object keys and enum value sets, preserving all other array
order and exact API values. External paid LLM generation and browser E2E are not
exercised. Run graphify query for code questions and graphify update . after edits.
