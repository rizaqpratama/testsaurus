# ARCH-01 validation

Validated on 2026-10-19 on `arch/162-architecture-skeleton`, based on `dev` at
`9614f27`. See the [conventions](backend-architecture-conventions.md) and
[reference slice](reference-vertical-slice.md).

| Check | Result |
| --- | --- |
| `npm run build:backend` | Passed before and after the foundation change |
| `npm run typecheck --workspace=backend` | Passed before and after the foundation change |
| `npm run test:backend` | 879 passed, 33 skipped, 4 failed; baseline reproduction below |
| Full configured backend startup | Passed on clean baseline `9614f27` and candidate `bb9ce85` snapshots using their compiled, unmodified `main.js`, all real Nest providers, disposable PostgreSQL/pgvector and RustFS; no provider overrides |
| Full configured backend restart | Passed for both snapshots; persisted data, routes and migration history preserved; PostgreSQL LangGraph checkpointers ready without fallback |
| HTTP/auth smoke | Actual `/health`, prefix exclusion, `data`/`meta.timestamp` envelope, HTTPS JWKS/RS256 authentication, user sync, API keys/project restrictions, DTO validation, project/tag persistence and semantic capabilities passed for both snapshots |
| Runtime route comparison | All 214 Nest-registered method/path entries identical, including multiplicity; no added, removed or changed route registrations |
| OpenAPI comparison | Entire canonical JSON documents from `/api/docs-json` identical, with 136 documented paths; Swagger/raw adapter routes checked separately from the Nest registration list |
| Database initialization | 55 normal application migrations executed only in each disposable database; 54 public tables and migration histories identical across snapshots |
| Infrastructure integrations | Both S3 buckets initialized; real StorageService upload/read/delete passed; six registered task executors and three scheduled job types identical |
| Legacy composition comparison | Removing only the five added imports/registrations and their comment restores the `dev` AppModule byte-for-byte |
| Local documentation links and skeleton structure | Passed |
| `git diff --check` and new-file whitespace checks | Passed |
| `graphify update .` | Passed, AST-only; graph updated to 7,897 nodes and 19,097 edges |

The four failing tests reproduce against a temporary, untouched `git archive dev`
snapshot using the installed dependency tree and the original Vitest configuration:

* `shared/src/job-plan-execution-plan.test.ts`: phase ordering and compiled case
  counts (2 failures).
* `shared/src/test-data-profiles.test.ts`: missing helper function exports at runtime
  (2 failures).

These shared-package files are unchanged by ARCH-01. No unrelated fixes were made.
The 33 skipped tests are not claimed as passing integration coverage.

## Authoritative standard publication

The [approved standard](testsaurus-backend-architecture-standard.md) is now tracked
in dedicated publication commit `bb9ce85`, unchanged from the supplied approved file.
Its original “Proposal” field and Markdown formatting were preserved byte-for-byte.
SHA-256: `edfa5fbc9f74ec467f42711943592f1ccd722806a61c348aa2c70475bed14fd4`.
The validator confirms the file exists with this checksum inside a clean candidate
`git archive`, so parallel developers do not depend on an untracked local document.
The publication retains existing Markdown hard-break whitespace; it was not normalized.

## Reproducing configured startup and route comparison

The [validator](../../backend/scripts/validate-arch01-startup.cjs) uses the installed
workspace dependencies without installing packages. It builds separate clean Git
snapshots of both revisions, starts the actual compiled `main.js` processes with
`NODE_ENV=production`, explicit test-only environment variables and no developer
`.env`, and creates separate empty databases in its own disposable PostgreSQL
container. Normal application migrations are enabled only against those databases.
Object data is confined to a disposable RustFS container. Both containers use random
loopback host ports and temporary memory-backed storage.

From the repository root, with Docker, openssl and the existing dependencies available:

```sh
docker pull pgvector/pgvector:0.8.2-pg18-trixie
docker pull rustfs/rustfs@sha256:9ca9559533b537d10482fe923288b676ad08f92a7069d9a17327fbae3cab688b
node backend/scripts/validate-arch01-startup.cjs 9614f27 bb9ce85 /tmp/arch01-startup-evidence
```

The run completed at `2026-10-19T07:08:54.650Z` on Node `v24.19.0`. The committed
[sanitized evidence](arch-01-startup-evidence.json) records revision IDs, image
digests, checks performed, complete runtime route manifests, OpenAPI hashes,
migration names, tables, task executors and warnings. The validator also writes
raw local build/startup logs to the chosen output directory. Those logs are not
required in the checkout; credentials, JWTs and private fixture keys are not included
in the committed evidence. The run removed all its containers, processes, and private
fixture keys; Docker inspection confirmed no containers remained. No developer or
production database was contacted.

Both route manifests hash to
`c6be2cee9fffbf27e613d8d976b02f4ba1b958ef65bbdeec0ff9f7c57fac3df3`.
Both complete OpenAPI documents hash to
`9540dc1e94cd2264af1aa6b6ef8504e5ec233981113a0442fb1acca8eeb01f74`.
Hashes use SHA-256 over recursively key-sorted JSON; runtime route lists are sorted
without deduplication. Exact equality is asserted before evidence is emitted.

## Integration limits and baseline warnings

* Authentication uses an isolated HTTPS JWKS fixture with an ephemeral trusted
  certificate, real RSA signatures, and the unmodified JWT guards. It validates the
  backend authentication integration, not external Auth0 availability or browser SSO.
* A placeholder Google key enables the real provider, pgvector initialization,
  generation graph compilation, chat graphs and PostgreSQL checkpointer startup.
  No paid LLM generation or embedding requests are made. Jira, Confluence and Cucumber
  remain optional and disabled through configuration; their remote workflows are not
  claimed as covered.
* Both fresh-database starts show the existing concurrent LangGraph checkpoint setup
  race and use the existing in-memory fallback for one graph. Baseline reports a
  `pg_type_typname_nsp_index` collision; candidate reports a `checkpoint_migrations_pkey`
  collision. Both remain healthy. On restart, both initialize PostgreSQL checkpointers
  without fallback, with identical route registrations and retained tag/API-key data.
  This pre-existing behavior is recorded, not silently fixed as architecture work.
* The E2E configuration's MinIO image could not be pulled from Docker Hub or Quay.
  RustFS was used as the real S3-compatible service; its exact image digest is recorded.
  The storage providers were neither stubbed nor replaced.
* ARCH-02 enforcement is not implemented by ARCH-01 and is not reported as passing.
