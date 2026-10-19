# Cursor repair worker implementation

Approved by the user on 2026-10-19, with Composer 2.5 as the default model.

- [x] Verify pinned Linux CLI/model ID, input contract, unauthenticated status, and isolation.
- [x] Verify company login, account model access, and real diagnosis/patch/image inference.
- [x] Replace execution and enforce report schemas locally.
- [x] Replace runtime/container setup and preserve cancellation/isolation.
- [x] Adapt bounded progress events and unknown usage reporting.
- [x] Add compatible metadata and narrow UI wording/usage updates.
- [x] Run worker/backend/frontend tests, changed-workspace typechecks, and hardened container checks.
- [ ] Full MCP typecheck (unrelated default-heap exhaustion; larger-heap retry bounded).
- [x] Update runbook, verification notes, and graphify.

- [x] Deploy Cursor as the primary local Docker worker; stop/remove the old Codex container.
- [ ] Exercise a new failed-build investigation through backend draft PR publication (separate from the isolated model smoke).

Company sign-in and local Docker deployment are complete. Cursor queue polling
and fresh backend worker heartbeats were verified. No production deployment or
new GitHub PR publication was performed.
