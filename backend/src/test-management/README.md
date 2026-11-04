# Test Management

TestManagementModule owns tag, project, folder and suite/workflow slices, three
case query slices, seven case metadata/tag/order/reference commands, public catalog capabilities and resource ownership lookups.
Execution captures plain catalog snapshots through an opaque transaction scope;
its overview evidence is registered with the catalog aggregator without a reverse
context dependency. Intelligence supplies optional post-commit enrichment through a public registry. Remaining test-case operations, Cucumber, coverage/health and
job-plan configuration retain their active legacy paths until their owning slices.

Use public Identity scope/authorization contracts. New operations belong in named feature slices;
shared catalog concepts belong in domain/ only when actually reused. Do not add more methods to
legacy catch-all services.

See ../../../docs/architecture/arch-02-04-progress.md for current migration status.
