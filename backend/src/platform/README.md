# Platform

PlatformModule is the single home of application infrastructure. It imports global
configuration, the in-memory cache, the TypeORM connection, the scheduler and the
global QA-report storage bucket, and registers and exports integration-token encryption,
LLM BYOK encryption, secret hashing and transaction scopes. Their public contracts
do not expose SDK clients or persistence handles. AppModule imports only the five context
modules; main.ts reaches Platform through public/ (http-behavior).

The health endpoint (GET /health) is a technical controller in http/. It opts out of
authentication through the metadata key Platform owns in public/public-route; Identity's
SkipAuth writes the same key and its AuthGuard reads it.

`database/` contains the unchanged TypeORM entity/migration registry and connection
configuration. `storage/` contains the S3 adapter behind the public StorageService
capability; bucket selection remains in the public Nest modules. `http/` contains the
global exception filter, response interceptor, and security headers. `scheduling/`
contains task discovery, registration, cron execution, persistence, and payload-policy
dispatch. Business contexts register their own task executors and payload policies.

Business schedule consumers use SchedulerAdministrationFacade for reads and writes.
The archival policy entity retains its TypeORM relation to Schedule as a narrow
metadata exception. Dashboard ownership is in Test Execution, audit ownership is
in Identity, and the project backup coordinator is in Test Management. None of
those business workflows belongs in Platform.

See ../../../docs/architecture/backend-architecture-conventions.md and
../../../docs/architecture/arch-07-infrastructure-checkpoint.md.
