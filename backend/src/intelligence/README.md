# Intelligence

Owns chat, generation, knowledge retrieval, prompts, model configuration, embeddings, and AI orchestration.

Migration workstream: ARCH-06/07. This module registers its owner-side
authorization adapter, ticket-reading transport, backup participant, and
post-commit catalog enrichment through the catalog public registry.

Follow the [backend architecture conventions](../../../docs/architecture/backend-architecture-conventions.md)
for slice layout, public contracts, and dependency rules.
Keep provider orchestration and enrichment here; catalog writes must not import Intelligence internals.
