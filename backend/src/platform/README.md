# Platform

Owns generic database, storage, scheduling, cryptography, HTTP, logging, and observability mechanisms.

Migration workstream: ARCH-07. This module is an empty composition boundary;
existing modules remain wired as before until their incremental migration.

Follow the [backend architecture conventions](../../../docs/architecture/backend-architecture-conventions.md)
for slice layout, public contracts, dependency rules, and unresolved ownership gates.
The `public/`, `domain/`, `features/`, and `adapters/` directories are reserved
without placeholder interfaces, entities, or business operations.
