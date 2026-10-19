# Cursor API key authentication and user-requested draft PRs

RequestFeedback = false

Status: implemented and deployed locally; real API-key smoke and daemon cutover verified

## Intended behavior

Keep Cursor CLI and Composer 2.5 as the repair runtime. Authenticate with the
company Cursor User API Key so a fresh VPS needs no browser login. The repair
agent still investigates cases and prepares eligible patches, but finishes with
the patch saved for review. Only a user clicking **Create draft PR** requests
GitHub publication. A job with no prepared changes, such as job 14, cannot create
a PR.

The queue, triage rules, batch checkpoints, lease fencing, patch policy, evidence
selection, model default, and QA validation behavior remain in place. No change
to the 20-attachment evidence limit is included in these two action items.

## 1. API key authentication

- Use Cursor's supported `CURSOR_API_KEY` authentication, supplied in the private
  `.env.repair-worker` file, as subsequently requested by the user. The example
  configuration contains an empty key placeholder. Never put an actual key in a
  tracked file or chat.
- Load the secret in the trusted worker and supply an explicit sanitized spawn
  environment for both control/preflight commands and sandboxed inference. The
  secret never appears in command arguments, prompts, or generated policy.
  Do not inherit backend, worker-token, or GitHub credentials into Cursor.
- Make key authentication explicit and required in this deployment. Do not
  silently fall back to an old browser session if the key is missing or invalid.
  Verify the pinned CLI's actual API-key status/model-list behavior; check
  Composer 2.5 access without relying on browser account settings.
- Stop mounting browser auth/settings volumes. Preserve the old volumes without
  deleting them. Keep mutable CLI settings temporary and trusted policy read-only.
  Move the existing exclusive worker lock out of the browser auth directory to
  a trusted location on the persistent work volume.
- Extend redaction and patch rejection to the actual Cursor key and its token
  format. Check logs, argv, reports, and sample patches for accidental disclosure.
  Cursor necessarily receives its own authentication credential; the existing
  isolation of worker/GitHub/application credentials must continue to pass.

Primary files: `repair-worker/cursor-runtime.mjs`, `repair-worker/cursor-runtime.test.mjs`, `repair-worker/worker.mjs`,
`repair-worker/Dockerfile`, `docker-compose.repair-worker.yml`,
`.env.repair-worker.example`, `.gitignore`, and relevant redaction/publisher
guards and their tests.

## 2. Require a user request before PR creation

- Both protocol-v2 build completion and the retained legacy completion path
  save eligible results as `patch_ready` with publication `off`, rather than
  automatically setting publication `pending`. Copy should say the saved fix
  is ready for review and draft PR creation.
- Reuse the existing scoped `POST :jobId/publish` endpoint and frontend handler.
  Rename **Publish saved fix** to **Create draft PR**, show the waiting-for-review
  state, retain **Retry draft PR**, publishing progress, errors, and **View draft
  PR**. Keep existing case outcomes and changed-file information available.
  Follow the existing components and DESIGN.md tokens; no page redesign.
- Enable the action only for an eligible completed patch and an authorized user
  while repair and publishing are enabled. No action for diagnosis-only results.
  The click queues one build-level draft PR; the background publisher performs
  the requested work and retains its existing duplicate-click/idempotency rules.
- Persist a nullable publication-request timestamp set only by the explicit
  endpoint. Require this marker when claiming or resuming publication, preventing
  old automatically queued rows from publishing after the change.
- Add a database migration: existing published PRs and patches are retained;
  unpublished queued rows wait for a fresh user request. Stop the publisher and
  confirm no publication is active before applying the transition. Preserve any
  saved publication commit so an explicit retry can recover safely.
- Keep backend eligibility, permissions, run enablement, source revision, file
  policy, and GitHub credential checks. A click does not bypass these checks or
  claim that QA validation passed. Creating a draft does not merge it.

Primary files: `backend/src/automation-repairs/automation-repairs.service.ts`,
`automation-repair-job.entity.ts`, `automation-repair-publisher.service.ts`,
their regression suites, one migration under `backend/src/database/migrations/`,
`frontend/src/components/test-runs/AutomatedRepairJobDetail.tsx`,
`AutomatedRepairLab.tsx`, and the relevant frontend tests.

## Verification and local rollout

1. Prove completion leaves publication off for both protocols; the publisher
   skips unrequested old rows; explicit requests queue eligible patches;
   incomplete/no-change/unauthorized requests remain rejected; repeated clicks
   and retries cannot create duplicate PRs.
2. Verify UI button states and one publication request per click, with no request
   triggered by polling or report completion. Run affected backend/frontend/
   worker tests and changed-workspace typechecks.
3. Rebuild the Docker image and repeat whole-process and nested sandbox probes.
   Verify missing/invalid API keys prevent claims even when browser volumes exist.
4. The user sets `CURSOR_API_KEY` in the private `.env.repair-worker` locally; never
   request it in chat. Check authenticated API-key status, exact model access,
   and isolated synthetic Composer diagnosis/patch generation before switching
   the daemon. Preserve accepted jobs and inspect active repair/publication
   state before restarting services.
5. Apply the local database migration with the old backend publisher stopped,
   start the updated backend/frontend and API-key worker, and confirm heartbeats.
   Do not create a GitHub PR merely to test the new button: publication remains
   a separate user action through Repair Lab.
6. Update `docs/automation-repair-worker.md`, deployment verification notes, and
   run `graphify update .` after code changes.

## Remaining input and trade-offs

- The user supplied the API key through the private environment file. Real
  authenticated model lookup and isolated diagnosis/patch/image smoke passed;
  the local daemon now uses API key authentication.
- Use a single explicit creation button, without another confirmation dialog or
  a checkbox claiming the outcomes were read. Server checks enforce eligibility;
  the user chooses when to request publication.
- A small database migration is justified to distinguish a deliberate request
  from the old automatic queue and to prevent a restart from publishing old work.
- This rollout targets the existing local setup. The same private environment-file setup
  is documented for a future VPS; no VPS connection or deployment is included.

Reference: [Cursor CLI authentication](https://cursor.com/docs/cli/reference/authentication).

## Implementation decisions and current state

The existing process runner already accepts an explicit `env` object, so no extra
launcher is needed: the trusted worker reads its `CURSOR_API_KEY` environment value and
passes only the allowlisted Cursor environment to the absolute `/usr/sbin/gosu`
command. Cursor's key is absent from argv and candidate mounts. This preserves
the intended boundary with fewer subprocesses.

The user initially requested an empty secret file, then explicitly changed the
storage preference to `CURSOR_API_KEY` in `.env.repair-worker`. The private file
now contains the key entry and remains mode 600; the committed example contains
an empty placeholder. The unused empty secret file was removed. Compose no
longer declares or mounts a Docker secret. The user supplied the key, the real API-key preflight and isolated Composer
smoke passed, and the browser-authenticated container was replaced with the
API-key worker. Manual PR publishing remains enforced by the updated backend.

The pinned CLI's browser-oriented status check was replaced by the authenticated
remote model lookup after live testing showed it ignores API-key authentication.
Credential storage uses the pinned CLI's in-memory mode, avoiding read-only home
writes and persistent token files. Tests reject nonzero lookup results even if
the output names the requested model. Both real-key success and invalid-key
rejection were verified before recreating the worker.
