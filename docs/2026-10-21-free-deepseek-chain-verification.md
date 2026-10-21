# Ordered repair model chain — 21 October 2026

Configured order: OpenCode `deepseek-v4.1-flash-free` → direct DeepSeek `deepseek-flash` → Google `gemini-2.5-flash-lite`.

The private worker environment sets `REPAIR_PRIMARY_PROVIDER=opencode`. Cursor is retained for compatibility with older deployments and records, but is not selected or preflighted in this mode. The public free credential is sent only to OpenCode; the direct DeepSeek key is sent only to the fixed official DeepSeek endpoint.

Verification:

- Worker regression suite: 161 tests passed.
- Backend focused provider/repair/DTO suite: 88 tests passed.
- Frontend usage display/pricing suite: 24 tests passed.
- Shared build, backend build, backend and frontend TypeScript checks passed.
- Docker runtime preflight passed: pinned harness, configured model access, isolation/cancellation probes, backend capabilities including ordered fallback.
- Live disposable fixture, real OpenCode harness: free DeepSeek failed twice with typed `rate_limit`; selection advanced to direct DeepSeek, which completed native file read, bash, and structured output. No actual repair job was claimed for the smoke.
- Separate live direct DeepSeek vision fixture passed: native read/bash, red PNG classified as red, valid structured output.
- Free model catalog and models.dev metadata list image/tool support, 200,000 context and 32,000 output. Free inference success could not be verified because the endpoint was rate limited. A plain standalone HTTP completion probe returned `FreeTierError`; the real OpenCode harness received `rate_limit` instead. No client identity spoofing or permission changes were introduced.
- Gemini inference was already verified by job 5 attempt 3; this deployment also passed its configured model preflight. Full three-provider progression, retries, rollback, budget reserves, sticky phase selection, and backend rejection of skipped providers are regression tested.
- Backend restarted successfully; `/health` returned HTTP 200. No queued/running repair jobs existed at deployment.

The free endpoint is temporary and availability is independent of the direct API. Model-catalog access does not guarantee inference capacity. Invalid structured reports and authentication/permission errors remain terminal rather than authorizing fallback.

Cursor incident evidence was preserved before container replacement in [the shareable rate-limit report](2026-10-21-cursor-rate-limit-report.md).

Deployment completed: both worker slots logged readiness with `opencode/deepseek-v4.1-flash-free` primary and `deepseek-flash` secondary. Running image SHA: `5c477602ca6901531fc9403fdc7acd02560a1e9ca9bea9733a1d822c4f085eac` (`testsaurus-opencode-1.19.3-free-deepseek-chain-v1`). Backend health remained HTTP 200.
