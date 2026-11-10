# Test Execution

Owns test runs, execution state, ingestion, snapshots, artifacts, archival,
execution reporting, dashboards, review, and CI dispatch. Its GitHub workflow
adapter sits behind a domain port; Jira comments and attachments use an
Execution-owned adapter. Schedule reads use Platform's public facade.

Review is one slice per operation (run review, run invalid Gherkin, promote run,
anomaly queue, anomaly case runs, promote stale cases); the shared queue read and
promotion, with their repeatable-read snapshots, locks, audit insert and post-commit
cache handling, are in domain/review/. Dashboards are one slice per operation; the
entity, access policy, widget registry, backup mapping, metrics and the shared
write rules (project lock, revision conflicts, audit) are in domain/dashboards/.

The module registers its owner-side project-authorization lookup adapter, its
backup participant and its automation-health evidence reader.

Follow the [backend architecture conventions](../../../docs/architecture/backend-architecture-conventions.md)
for slice layout, public contracts, and dependency rules.
