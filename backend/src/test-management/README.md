# Test Management

TestManagementModule currently registers tag command/query slices and catalog resource ownership
lookups for Identity authorization. Projects, folders, cases, suites, Cucumber import, coverage,
health and job-plan configuration remain on their legacy paths until their ARCH-04 migrations.

Use public Identity scope/authorization contracts. New operations belong in named feature slices;
shared catalog concepts belong in domain/ only when actually reused. Do not add more methods to
legacy catch-all services.

See ../../../docs/architecture/arch-02-04-progress.md for current migration status.
