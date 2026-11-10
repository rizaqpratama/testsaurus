# Identity

IdentityModule owns user/profile, membership, role, API-key and integration-credential operations.
Commands and queries live in named feature slices; TypeORM entities and usage tracking live in domain/.
Global API-key authentication runs before JWT authentication, with one usage-tracker lifecycle.

Other contexts consume public/identity.facade.ts, public principal/scope data and auth decorators/guards.
ProjectOwnershipRegistry accepts owner-side lookups registered by Management, Execution and Intelligence;
Identity does not query those business repositories. Missing lookups fail closed; duplicate registrations fail startup.

Model and system integration credential policy now lives behind purpose-specific public
capabilities. Configuration owners atomically persist Identity-managed opaque payloads in
their existing rows. See ../../../docs/architecture/credential-custody-contract.md for D-04.

See ../../../docs/architecture/arch-02-04-progress.md for evidence and remaining work.
