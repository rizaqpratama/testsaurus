# Test Execution

Owns test runs, execution state, ingestion, snapshots, artifacts, archival,
execution reporting, dashboards, review, and CI dispatch. Its GitHub workflow
adapter sits behind a domain port; Jira comments and attachments use an
Execution-owned adapter. Schedule reads use Platform's public facade.

Migration workstream: ARCH-05/07. The module registers its owner-side
project-authorization lookup adapter and backup participant.

Follow the [backend architecture conventions](../../../docs/architecture/backend-architecture-conventions.md)
for slice layout, public contracts, and dependency rules.
