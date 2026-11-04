# ARCH-02–04 resume checkpoint

Worktree: `/Users/ekkisyam/Workspace/qa/qax/testsaurus`
Branch: `refactor/arch-02-04-boundaries-identity-catalog`
Release base: `e31205e1ac1a70c7e471ae0c5a587a235eb8927e`
Target: `release/refactor-hexagon-arch`

The user resumed after their usage reset. Continue implementation; do not restart
or assume #165 is complete. Use gh CLI for GitHub. No issue
was closed, no branch was pushed and no PR was opened. Preserve the unrelated
untracked `.local/`, `work/` and `backend/allure-report/` directories.

## Implemented

- #163: executable resolved-import/layer/slice/ownership/public-contract checks,
  exact temporary import/runtime-cycle/controller-operation inventories, 28 fixtures.
- #164: Identity user/member/role/API-key/auth/credential slices and public contracts;
  owner-side project authorization resolvers; unchanged crypto mechanics in Platform.
- #165: tags, projects, folders, suites/workflows and three test-case query operations
  (title conflicts, metadata-key suggestions, project steps) and seven case metadata/tag/order/reference commands in catalog slices. Four semantic/embedding endpoints now belong to Intelligence slices.
- Execution reads catalog definitions/configuration through plain public contracts.
  Opaque transaction participation preserves existing connection/isolation/locks.
- D-04 credential custody and D-05 project listing/overview contracts are documented.
  The project overview aggregates owner-supplied Execution evidence without a
  Management → Execution dependency. All 112 PostgreSQL tests passed after the subsequent case command extraction.

Read `arch-02-04-progress.md`, `credential-custody-contract.md`,
`transaction-participation-contract.md`, `project-composition-contract.md`, and the
canonical architecture conventions before continuing. The standard is authoritative.

## Next work

1. Finish test-case/embedded-scenario search and mutation slices. The remaining
   `test-cases/test-cases.service.ts` and controller are active. Preserve creation
   project locks/ref sequencing, folder reorder, bulk-tag atomicity, reference
   synchronization conflicts, cache invalidation and post-commit audit/embedding.
   Promote genuinely reused rules into the context domain, not sibling imports or
   a renamed catch-all service. The three autocomplete queries and seven metadata/tag/order/reference commands already moved.
2. Publish minimal plain catalog read/write contracts for Intelligence/Cucumber and
   replace their direct legacy service/repository access. Keep HTTP shape unchanged.
   Management → Intelligence orchestration coupling is removed: semantic endpoints
   belong to Intelligence, and Intelligence supplies catalog post-commit enrichment
   through CatalogEnrichmentRegistry. Preserve that direction.
   Existing hybrid SQL joins, derived search columns and optional provider behavior
   need an explicit ownership/consistency decision before splitting queries.
3. Migrate Cucumber import, coverage/health scheduled workflows and catalog job-plan
   configuration. Complete the D-05 configuration/Execution dispatch contract.
4. Preserve D-01 dashboard/review, D-02 backups and D-03 audit whole transactional
   paths under exact exceptions where their #168 contracts are not ready. Do not
   split atomic calls or expand this into unrelated #166–168 migrations.
5. Remove migrated exceptions with explicit mappings; never regenerate a permissive
   cycle baseline. New migrated-context cycles are forbidden even if legacy cycles
   exist. Legacy API relation hydration and raw foreign SQL remain review obligations.
6. Repeat focused/full tests, real PostgreSQL and clean committed startup comparison,
   update evidence, then prepare a coherent reviewable result without closing issues
   before all their acceptance criteria are actually satisfied.

## Validation commands

Use Node 24 (the shell default may be Node 22):

```sh
export PATH=/Users/ekkisyam/.nvm/versions/node/v24.22.0/bin:$PATH
corepack yarn workspace testsaurus-backend typecheck
corepack yarn workspace testsaurus-backend architecture:check
corepack yarn workspace testsaurus-backend test:architecture
corepack yarn test:backend
corepack yarn test:migration:persistence
node backend/scripts/validate-arch01-startup.cjs e31205e1ac1a70c7e471ae0c5a587a235eb8927e HEAD /private/tmp/testsaurus-arch0204-next-startup
```

The last two commands use newly owned disposable Docker services and need socket
access. The persistence driver compiles production decorator metadata, waits for
final PostgreSQL TCP readiness and never connects to existing local databases.
Startup snapshots must be committed. It compares schema object keys and enum value
sets canonically; all other array order, routes, migrations, tables, tasks and
Swagger UI HTML remain exact. External paid LLM generation is not exercised.
Run `graphify query` for code questions and `graphify update .` after code batches.
