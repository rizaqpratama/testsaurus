# Intelligence

Owns chat, generation, knowledge retrieval, prompts, model configuration, embeddings, and AI orchestration.

Migration workstream: ARCH-06. This module registers its owner-side authorization adapter and four semantic/embedding endpoint slices required by the catalog migration. Intelligence registers optional post-commit catalog enrichment through the catalog public registry. Remaining operations stay on legacy paths until their incremental migration.

Follow the [backend architecture conventions](../../../docs/architecture/backend-architecture-conventions.md)
for slice layout, public contracts, dependency rules, and unresolved ownership gates.
Keep provider orchestration and enrichment here; catalog writes must not import Intelligence internals.
