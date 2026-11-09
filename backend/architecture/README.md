# Backend architecture validation

These checks implement [the approved backend architecture standard](../../docs/architecture/testsaurus-backend-architecture-standard.md)
and the ARCH-01 migration conventions.

`yarn workspace testsaurus-backend architecture:check` runs the ESLint boundary
rules over `src/` and checks the dependency graph among the five bounded contexts.
The rules cover static imports, type-only imports, dynamic imports, and re-exports;
relative paths and the supported `@/`, `src/`, and `backend/src/` aliases are
resolved before a boundary decision is made.

## Source ownership

Only these sources are valid under `src/`:

* the five contexts: `identity`, `test-management`, `test-execution`, `intelligence`
  and `platform`;
* `shared/`, for generic backend-local primitives;
* the named root files `app.module.ts`, `main.ts` and `vitest-compat.d.ts`.

Every other root fails closed with an ownership error, including each retired flat
business root (`users`, `projects`, `test-runs`, `dashboards`, `common` and the
rest). A new root needs a recorded owner before it can hold source. There is no
per-root classification map and no ownership-gate registry left to extend:
`source-ownership.mjs` is the whole definition.

The root files have their own import rule:

* `app.module.ts` may import only `@nestjs/*` packages and the five context root
  modules. It declares `imports` and nothing else; the boundary tests assert that
  it has no providers, controllers or exports.
* `main.ts` may import only `app.module`, `platform/public/**` and
  `identity/public/**` (the Swagger scope names). The global pipes, interceptors,
  filters and security headers are registered there; Platform's implementations
  are obtained through `platform/public/http-behavior`.

## Boundaries inside and between contexts

Cross-context access uses the owning context's `public/` contract. Nest module
files may import another context's root module for provider composition, and public
capabilities may use an owning context's local feature internally. Platform and
`shared/` remain independent of business-context implementations. Feature slices
do not import sibling slices or adapter implementations, while domain, adapter,
and port code do not import feature implementations. Feature files live in a
named `features/<action>-<subject>/` directory; use-case classes use the matching
`<action>-<subject>.use-case.ts` name with an `execute(input)` method. Platform
owns no feature slices; its one technical controller (health) lives in
`platform/http/`. The separate graph check rejects dependency cycles, including
cycles made only of public contracts or module composition.

Nest `exports` carry only providers that another context's module actually
injects. Context-internal providers are not exported.

Run the rule tests with `yarn workspace testsaurus-backend test:architecture`.

## Exceptions

`exceptions.json` records the remaining cross-owner imports individually. Each
entry includes its importer, exact import specifier, owning migration issue,
reason, and removal condition. New cross-owner imports fail ESLint. A temporary
exception must be one exact importer path and import specifier, with a reason,
owner issue, and removal condition; broad path globs and blanket allowlists are not
accepted. Exception metadata must be nonempty and unique, and a stale import fails
the check. Remove an exception when its import is gone.

Exact entity-import exceptions marked `kind: metadata` permit only TypeORM
relation callbacks, type annotations and the named central entity-registration
array. They do not permit repository lookups or arbitrary runtime expressions,
including inside a relation callback. Boundary lint validates these uses before
cycle validation omits these metadata-only edges. Runtime cycle validation also
omits test-only edges; test imports still pass through the boundary rules.

The remaining entries are TypeORM metadata and disposable PostgreSQL test
fixtures. The project owner approved these exact entries in ARCH-08 review; that
approval does not extend to new entries. The grouped inventory is in
[the ARCH-08 progress record](../../docs/architecture/arch-08-progress.md).

## Dependency cycles

The graph among contexts must be acyclic. `cycle-exceptions.json` and
`cycle-edge-exceptions.json` are empty and must stay empty: a new cycle fails
validation, and `forwardRef()` is not a way around it. The cycle validator also
checks the edge inventory: each edge exception identifies an exact importer,
import specifier, resolved target and context pair; duplicate and stale entries
fail validation. Do not regenerate this inventory to accept new migration
dependencies. Migrated context cycles can never use the baseline.

## Public contracts

Public contract annotations may not expose imported context-internal types,
including nested generic/union signatures and interface inheritance. Literal
CommonJS `require()` calls are checked alongside ES/TypeScript imports. Public
capabilities require explicit return types so inferred internal types cannot
escape, and local aliases cannot hide internal types. Public files may not export
persistence or SDK types. These syntax checks do not prove that every inferred
value is safe; explicit public result types and behavioral contract review
remain required.

New consumers may access Platform only through its public surface or explicit
owning-module composition. Credential custody stays with Identity: other contexts
use a purpose-specific Identity capability instead of Platform's crypto mechanism,
and cannot read model or integration credentials from the environment.

## Controller structure

`controller-operations.mjs` is part of `yarn lint`. It fails when a `@Controller`
class declares an HTTP operation outside `<context>/features/<action>-<subject>/`.
The one allowance is a Platform technical controller directly under
`platform/http/`. There is no exception inventory: every operation is a slice,
and a new operation cannot be added to a flat controller.

## Limits

These checks validate structure and syntax, not business meaning. Review remains
necessary for policy ownership, dynamic dependency construction, transaction
semantics and the D-01 to D-05 ownership decisions recorded in the conventions.
