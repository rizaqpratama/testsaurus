# Yarn Build Migration Design

## Goal

Replace npm as Testsaurus's package manager for dependency installation,
workspace commands, CI, Docker builds, contributor instructions, and the
standalone E2E harness.

## Scope

- Use a pinned Yarn release through Corepack and declare it in the root
  `packageManager` field.
- Replace the root npm lockfile with a committed `yarn.lock`.
- Convert root workspace scripts, GitHub Actions, and all three Dockerfiles to
  Yarn commands.
- Convert the E2E harness's installation and execution instructions to Yarn.
- Update current README and infrastructure documentation.

Historical plans and archived design documents keep their original npm commands
so they remain accurate records of the work performed at the time.

## Architecture

The root `package.json` remains the workspace authority. Yarn's workspace
commands run each package's existing scripts, while Turbo continues to
orchestrate root-level development, build, test, and start tasks.

Every CI or Docker dependency-install layer enables Corepack before invoking
Yarn. Installs use Yarn's immutable mode, so a manifest and lockfile mismatch
fails rather than silently changing dependency resolution. Docker build stages
copy the root Yarn metadata and lockfile before application sources to retain
dependency-layer caching.

The E2E directory remains outside the root workspaces. It receives its own
Yarn lockfile and documented commands, preserving its independent
Testcontainers lifecycle.

## Compatibility And Safety

- Node.js 24+ remains the required runtime.
- Production dependency images install only production dependencies.
- The build and runtime behavior of backend, frontend, Fumadocs, MCP server,
  and E2E tests remains otherwise unchanged.
- Do not retain `package-lock.json`; it would create two competing dependency
  authorities.
- No credentials, environment settings, or application code are changed.

## Validation

- Verify each lockfile is generated from its matching manifest.
- Run immutable installs at the root and inside `e2e/`.
- Run the root build and test commands through Yarn.
- Build the backend, frontend, and Fumadocs Docker images to verify their
  dependency layers and workspace paths.
- Confirm GitHub Actions uses Yarn caching and immutable installation.
