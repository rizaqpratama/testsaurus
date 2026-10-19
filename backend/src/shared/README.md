# Backend shared primitives

Only small, pure, framework-neutral helpers, generic types, and generic errors
belong here. Do not move business rules, integration helpers, authorization,
or infrastructure providers here. No helpers are introduced by ARCH-01.

This directory is distinct from the root `shared/` workspace (`@testsaurus/shared`),
whose existing frontend/backend/MCP contracts and exports remain compatible.
See the [conventions](../../../docs/architecture/backend-architecture-conventions.md#shared-code).
