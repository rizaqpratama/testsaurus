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
legacy areas remain unclassified while the approved ownership gates are open:
GitHub/Jira integration glue, the job-plan split, dashboards, backups, audit,
and a reviewed-generic utility. Their decisions remain with ARCH-07 and the
coordinating context issues; they are recorded here instead of silently mapped
to Platform. The cycle check covers the same mapped legacy owner graph. Its
currently observed cycles are listed with their owner issues and removal
conditions in `cycle-exceptions.json`; any additional cycle fails validation.

The current five context directories are still ARCH-01 skeletons. As code moves
into a context, ESLint applies immediately. A temporary exception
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
