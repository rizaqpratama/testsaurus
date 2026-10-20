# Intelligence

Owns chat, generation, knowledge retrieval, prompts, model configuration, embeddings, and AI orchestration.

Migration workstream: ARCH-06. This module is an empty composition boundary;
existing modules remain wired as before until their incremental migration.

Follow the [backend architecture conventions](../../../docs/architecture/backend-architecture-conventions.md)
for slice layout, public contracts, dependency rules, and unresolved ownership gates.
The `public/`, `domain/`, `features/`, and `adapters/` directories are reserved
without placeholder interfaces, entities, or business operations.
