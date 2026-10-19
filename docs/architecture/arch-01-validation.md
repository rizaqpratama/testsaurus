# ARCH-01 validation

Validated on 2026-10-19 on `arch/162-architecture-skeleton`, based on `dev` at
`9614f27`. See the [conventions](backend-architecture-conventions.md) and
[reference slice](reference-vertical-slice.md).

| Check | Result |
| --- | --- |
| `npm run build:backend` | Passed before and after the foundation change |
| `npm run typecheck --workspace=backend` | Passed before and after the foundation change |
| `npm run test:backend` | 879 passed, 33 skipped, 4 failed; baseline reproduction below |
| Isolated compiled Nest HTTP startup | All five context modules initialized with the existing AppController and a stubbed SemanticSearchService |
| HTTP smoke | `/health` and `/api/v1/capabilities` returned 200 with the existing `data`/`meta.timestamp` envelope; `/api/v1/health` returned 404 |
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

The isolated HTTP check does not validate full AppModule startup with PostgreSQL,
object storage, authentication, or AI providers. That configured startup check remains
outstanding. No database migrations were run; the existing application configuration
enables automatic migration execution on normal database startup, so it was not used
merely to smoke-test this additive skeleton. ARCH-02 enforcement is not implemented
by ARCH-01 and was not reported as passing.

The approved standard was already present as an untracked file in this checkout.
Its contents were not modified. Publication/tracking of that document remains
separate from this validation record.
