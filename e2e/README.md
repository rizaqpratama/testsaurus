# Isolated browser release gate

Requires Node 24, Corepack/Yarn, Docker Compose, OpenSSL and Playwright Chromium.
From this directory:

```sh
corepack yarn install --immutable
corepack yarn install:browsers
corepack yarn typecheck
corepack yarn test
```

The harness builds production backend/frontend images and starts its own ephemeral
PostgreSQL, S3 and HTTPS identity fixtures. Its host ports are loopback-only: 3300,
3301, 35432, 3900, 3901 and 3902. Keep them free. It does not use application .env
files or an existing database. Setup generates a short-lived self-signed test
certificate; only the fixture containers trust it through NODE_EXTRA_CA_CERTS.
Teardown removes the owned compose project and generated certificate material.
Run one harness instance at a time; runtime-state and published ports are shared.

The historical minio service name now uses the same pinned RustFS S3 fixture as the
startup harness because the old MinIO image could not be pulled. The fixture uses
[documented RustFS environment variables and readiness endpoint](https://docs.rustfs.com/en/installation/container/docker).
This does not change production storage configuration.

The smoke test uses a test-owned Auth0 v4 stateless session and an RSA-signed access
token. The production frontend SDK decrypts the session; the backend verifies the
real signature, issuer and audience through the HTTPS JWKS fixture. No production
auth bypass or real provider credentials are introduced. Interactive provider login,
OAuth callback/refresh and external integration behavior are not covered here.

The smoke flow creates a project and creates/edits a Gherkin case through the UI,
reloads persisted data, records all manual execution steps through the UI and reloads
the result. API calls prepare a folder and run, verify a non-member receives 403,
validate deletion, and clean up the project. Existing source-map, security-header,
artifact-auth and report-route gates also run. This is focused smoke coverage, not
complete product E2E coverage.

On Docker engines with limited memory, use a dedicated serial builder:

```sh
docker buildx create --name testsaurus-e2e --driver docker-container \
  --driver-opt default-load=true --buildkitd-config buildkitd.toml
BUILDX_BUILDER=testsaurus-e2e COMPOSE_PARALLEL_LIMIT=1 corepack yarn test
# After validation, optionally remove only this dedicated builder:
docker buildx rm testsaurus-e2e
```

Reports and failure artifacts are ignored under playwright-report/ and artifacts/.
Some early compose failures clean their containers before logs can be collected;
setup.log collection is best effort. Reproduce an owned stack with Docker Compose
when a failure occurs before Testcontainers can attach log consumers.
