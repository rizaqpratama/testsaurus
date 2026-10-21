# Cursor rate-limit incident — 21 October 2026

Repair job **5**, test run **146**, attempt **3**, triage group **1**.

- Worker: `repair-worker-slot1-55b2405b-d214-4f0b-affe-20cae5940081`
- Model: `composer-2.5` via `cursor-opencode-provider` **0.8.3**
- Harness: OpenCode **1.19.3**
- Source commit: `2d5b582cb59e6265058315750f7721adde5b4a27`
- Time: **2026-10-21 02:00 UTC / 09:00 Asia/Jakarta**
- Report: http://localhost:3000/projects/2/test-runs/146?view=repair-lab&repairJob=5&build=12

## Docker log excerpt

These are original timestamped lines from the worker container, excluding prompts and evidence.

```text
2026-10-21T02:00:17.904132221Z [repair 5][triage group 1][+11.5s] OpenCode error: Provider ended: rate_limit
2026-10-21T02:00:19.099094764Z [repair 5][worker][+12.7s] Cursor unavailable (rate_limit); continuing with Gemini for triage
```

## Persisted execution records

| Sequence | Provider / model | Start (UTC) | Finish (UTC) | Result |
|---|---|---|---|---|
| 1 | cursor / `composer-2.5` | 2026-10-21T02:00:11.128Z | 2026-10-21T02:00:17.970Z | failed: rate_limit |
| 2 | cursor / `composer-2.5` | 2026-10-21T02:00:19.050Z | 2026-10-21T02:00:19.068Z | failed: rate_limit |
| 3 | google / `gemini-2.5-flash-lite` | 2026-10-21T02:00:19.128Z | 2026-10-21T02:00:30.949Z | completed: completed |

The first Cursor execution reached the OpenCode provider and returned the adapter's typed `rate_limit` error. Its session ID was `ses_ea3cff3e6ffe5WLNvCJ1rY70jc`; execution ID was `c3d1164d-f579-4464-bb54-13f619a993da`.

The second execution lasted 18 ms and was rejected by the pool-wide Cursor cooldown after the first error. It did **not** make another upstream inference request. The worker then selected Gemini, which completed at 02:00:30.949 UTC.

The original upstream response body, HTTP/gRPC status, request ID, retry-after header, and account quota/reset details were **not retained**. The available evidence confirms the provider's `rate_limit` classification; it does not establish whether the cause was a short rate cap or a longer account allowance limit. No credentials, repository prompts, or test evidence are included in this excerpt.
