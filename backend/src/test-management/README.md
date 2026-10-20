# Test Management

Owns projects, folders, test definitions, suites, tags, reusable scenarios, and catalog configuration.

Migration workstream: ARCH-04. This module is an empty composition boundary;
existing modules remain wired as before until their incremental migration.

Follow the [backend architecture conventions](../../../docs/architecture/backend-architecture-conventions.md)
for slice layout, public contracts, dependency rules, and unresolved ownership gates.
The `public/`, `domain/`, `features/`, and `adapters/` directories are reserved
without placeholder interfaces, entities, or business operations.
