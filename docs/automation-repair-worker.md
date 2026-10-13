# Codex automation repair worker

The repair worker is an optional Docker Compose service that runs alongside Testsaurus. It is a separate Compose project, has no network attachment to the application/database/object-storage stacks, and calls only the Testsaurus API. It receives a dedicated worker token and a read-only GitHub token. Its Codex CLI account cache is held in a separate named volume.

## Current live milestone

The UI can create a durable repair job from failed cases in an automated execution. The worker claims the job, checks out the exact recorded commit, gives Codex CLI a clean copy of the automation repository and selected failure evidence, and returns a diagnosis and proposed diff. Evidence includes the case snapshots, step statuses, redacted error text, and attachment metadata; binary attachment contents are not included yet. The candidate process runs as a separate unprivileged user without Git metadata or the worker/GitHub tokens. The worker accepts changes only under `src/` and `tests/`.

This milestone does not reproduce or validate the case, push a branch, or open a pull request. Jobs with a patch are marked **Patch ready — unvalidated**. Do not treat that status as a successful fix. QA endpoint/data profiles, exact case selection, and a trusted PR publisher are follow-up provisioning and implementation work.

## Provisioning on the VPS

1. Configure `AUTOMATION_REPAIR_WORKER_TOKEN` in the Testsaurus backend environment and restart the backend. Generate a unique high-entropy value for this service; it is not a model API key.
2. Create a read-only GitHub token that can clone `ninja-van/qa-cs---py`. Do not give this token write or workflow permissions.
3. Copy `.env.repair-worker.example` to `.env.repair-worker` on the VPS. Set the public Testsaurus API base URL, the same worker token, the read-only GitHub token, and review the pinned `CODEX_CLI_VERSION` before building.
4. Build and start the separate service:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml up -d --build
   ```

5. Sign the Codex CLI in once using the service's persistent volume. Use the account/device login flow supported by the installed CLI version; no `OPENAI_API_KEY` is configured for the agent:

   ```sh
   docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml exec repair-worker gosu codex codex login --device-auth
   ```

   If the VPS cannot complete device login, seed the dedicated volume from a trusted machine using a secure operator process. Never copy the account cache into the application container or repository.
6. Check `docker compose ... logs -f repair-worker`. The worker polls the queue and remains idle when no eligible jobs exist.

The worker only claims `ninja-van/qa-cs---py` jobs with a complete commit SHA. It does not mount the Testsaurus repository, database credentials, MinIO credentials, Docker socket, application `.env`, or QA environment credentials. Its candidate process can access the Codex account cache needed to run Codex; use a trusted private repository and restrict access to the worker host.

The image includes `bubblewrap` for Codex's Linux workspace sandbox. The VPS must permit the user namespace setup that sandbox uses; if Codex logs a sandbox initialization warning, fix the host's user-namespace/AppArmor configuration before running jobs. Do not switch the worker to full-access mode to bypass a sandbox setup problem.

## Local setup

Run the backend with `AUTOMATION_REPAIR_WORKER_TOKEN` set. Copy the example environment file, set `TESTSAURUS_REPAIR_API_URL=http://host.docker.internal:3001/api/v1`, use a read-only GitHub token and a pinned Codex CLI version, then start the repair-worker Compose file. Sign in to Codex in its named volume before queuing a job.

Without a running worker, jobs remain queued. Without GitHub access or a Codex account session, the worker reports the setup failure on the job. The current worker does not consume LLM provider API keys or use Testsaurus' model-card system.
