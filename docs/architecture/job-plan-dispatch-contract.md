# D-05 catalog definitions and Execution dispatch

This checkout has no project-job-plan entity, repository, module or HTTP controller.
`project-job-plans/` contained only a pure YAML serializer and its tests. Do not invent
configuration CRUD as part of the migration. Project settings and suite workflow
configuration already belong to Test Management slices.

Management owns the definition-format parser, normalization and validation rules in
its domain. Execution calls the minimal public `job-plan-format` functions with the
existing shared JobPlanDocument. These are pure synchronous capabilities: no entities,
repositories, credentials, clients, transaction handles or mutable module state cross
the boundary. Editable parsing still performs the legacy concurrency normalization;
dispatch parsing still requires compiled refs. Serialized dispatch size limits, key
rules, automation modes, tag requirements and error messages remain unchanged.

Execution continues to select branches, compile refs, interpret phased jobs and save
runtime YAML on executions. Those writes and their existing transactions remain in
Execution. The shared package remains the canonical plain document/layout types;
no duplicate domain models or new persistent plan representation is introduced.

Four GitHub catalog-discovery operations (repositories, workflow files, branches and
test-data profiles) live in Management slices. A local fixed-origin source adapter
uses Identity-resolved PATs and owner-local project configuration. Execution's branch
configuration editor calls CatalogDiscoveryFacade after its existing run/workflow/
actor checks. Runtime run-status/attempt/cancel/rerun calls remain with the legacy
Execution integration for ARCH-05; no reverse Management dependency is introduced.

Existing org-to-user repository fallback, branch pagination, ref defaults, workflow
file discovery and synthetic IDs, profile filtering/sorting and external-error mapping
are preserved. Each owner has its own adapter; the few transport header/error helpers
are deliberately local rather than a new shared business service or technology context.
