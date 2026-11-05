# Backend architecture validation

These checks implement [the approved backend architecture standard](../../docs/architecture/testsaurus-backend-architecture-standard.md)
and the ARCH-01 migration conventions.

`yarn workspace testsaurus-backend architecture:check` runs the ESLint boundary
rules over `src/` and checks the dependency graph among the five bounded contexts.
The rules cover static imports, type-only imports, dynamic imports, and re-exports;
relative paths and the supported `@/`, `src/`, and `backend/src/` aliases are
resolved before a boundary decision is made.

The validator also classifies legacy roots using the ARCH-01 ownership map and
records current cross-owner imports individually in `exceptions.json`. Each
entry includes its importer, exact import specifier, owning migration issue,
reason, and removal condition. New cross-owner imports fail ESLint. Some
legacy areas retain explicitly named unresolved ownership gates:
GitHub/Jira integration glue, the job-plan split, dashboards, backups, audit,
review, and a reviewed-generic utility. Their decisions remain with ARCH-07 and
the coordinating context issues. Crossing a named gate requires an exact import
exception too; it is not a blanket exemption. Execution report ownership is mapped
to Test Execution. New source roots require a recorded owner or gate. The cycle check covers the same mapped legacy owner graph. Its
currently observed cycles are listed with their owner issues and removal
conditions in `cycle-exceptions.json`; any additional cycle fails validation.

Identity now owns migrated operations, Management owns its initial catalog slices,
and the other contexts register owner-side authorization adapters. ESLint applies
immediately as operations move into their contexts. A temporary exception
must be one exact importer path and import specifier in `exceptions.json`, with a
reason, owner issue, and removal condition; broad path globs and blanket legacy
allowlists are not accepted. Remove an exception when its migration is complete.

Cross-context access uses the owning context's `public/` contract. Nest module
files may import another context module for provider composition, and public
capabilities may use an owning context's local feature internally. Platform and
`shared/` remain independent of business-context implementations. Feature slices
do not import sibling slices or adapter implementations, while domain, adapter,
and port code do not import feature implementations. Feature files live in a
named `features/<action>-<subject>/` directory; use-case classes use the matching
`<action>-<subject>.use-case.ts` name with an `execute(input)` method. The separate
graph check rejects dependency cycles,
including cycles made only of public contracts or module composition.

Run the rule tests with `yarn workspace testsaurus-backend test:architecture`.

The cycle validator additionally checks `cycle-edge-exceptions.json`: each
exception identifies an exact importer, import specifier, resolved target and
context pair. Accepting a legacy context cycle does not accept new files or new
imports on that cycle. Duplicate and stale edge exceptions fail validation;
remove an entry when its import disappears or no longer participates in a cycle.
Do not regenerate this inventory to accept new migration dependencies.

Public contract annotations may not expose imported context-internal types,
including nested generic/union signatures and interface inheritance. Literal
CommonJS `require()` calls are checked alongside ES/TypeScript imports. These
syntax checks do not prove that inferred return values are safe; explicit public
result types and behavioral contract review remain required.

Exact entity-import exceptions marked `kind: metadata` permit only TypeORM
relation callbacks, type annotations and the named central entity-registration
array. They do not permit repository lookups or arbitrary runtime expressions,
including inside a relation callback. Boundary lint validates these uses before
cycle validation omits these metadata-only edges. Runtime cycle validation also
omits test-only edges; test imports still pass through the boundary rules.

The graph among migrated contexts must be acyclic even when a legacy exception
exists. Explicit public return types prevent inferred implementation types from
becoming part of a capability signature. New consumers may access Platform only
through its public surface or explicit owning-module composition.

`legacy-operation-exceptions.json` records the exact existing legacy HTTP methods.
New controller methods must be context feature slices; adding a method to a
previously grandfathered legacy controller does not bypass structural checks.
Remove a method exception when its operation migrates. Public signatures may not
hide internal types behind local aliases or export persistence/SDK types. Use-case
class names match their slice; context-wide request DTO directories are rejected.
Exception metadata must be nonempty and unique, and stale imports fail the check.

These checks validate structure and syntax, not business meaning. Review remains
necessary for policy ownership, dynamic dependency construction, transaction
semantics and the unresolved D-01–05 ownership decisions.

Completed Identity/catalog roots are retired: new source under `users`, `roles`,
`projects`, `folders`, `test-cases`, `test-suites`, `tags`, `cucumber-import`,
`coverage-reporting` or `project-job-plans` fails ownership validation. The former
`common/gherkin.utils.ts` business helper is also retired. Historical ownership
mappings remain available to interpret old inventory evidence, not to reopen those
paths. Catalog language consumers use its public Gherkin contract.
