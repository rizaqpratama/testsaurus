# Cursor local reproduction — 21 October 2026

A disposable local Docker fixture reproduced the Cursor failure without E2E, application UI automation, a repair job, or scenario execution. It used the pinned real OpenCode 1.19.3 harness, cursor-opencode-provider 0.8.3, and exact requested model `composer-2.5`. No production provider selection was changed.

## Captured upstream failure

At **06:31:12 UTC / 13:31:12 Asia/Jakarta**, the error cause reported:

```text
Too many computers. Too many computers used within the last 24 hours for the same Cursor account.
```

The remainder of the upstream message says this is an abuse-prevention limit and asks users with legitimate many-computer use cases to contact Cursor for review. No credentials or account email are included here.

```json
{
  "at": "2026-10-21T06:31:12.009Z",
  "chain": [
    {
      "name": "AI_APICallError",
      "message": "Cursor API error (code=capacity_limit): Too many computers. Too many computers used within the last 24 hours for the same Cursor account. Please t ry again later, use a different Cursor account, or contact us at [email redacted] if you believe this is a mistake. We have this limit in place to prevent abuse, but if you have a legitimate use case for using many computers, please do email us and we will unblock you.",
      "statusCode": 429,
      "isRetryable": false
    },
    {
      "name": "CursorServerError",
      "message": "Cursor API error (code=resource_exhausted): Too many computers. Too many computers used within the last 24 hours for the same Cursor account. Please try again later, use a different Cursor account, or contact us at [email redacted] if you believe this is a mistake. We have this limit in place to prevent abuse, but if you have a legitimate use case for using many computers, please do email us and we will unblock you.",
      "origin": "server",
      "code": "resource_exhausted",
      "retryable": false,
      "transient": false
    }
  ]
}
```

The provider's original cause was `CursorServerError`, code `resource_exhausted`, `retryable:false`, `transient:false`. Its host-facing error mapped that code to HTTP 429. Testsaurus then classified it as `rate_limit`. The reproduction establishes a computer/device-count policy refusal, not token-budget exhaustion. It does not retroactively prove that the earlier job 5 incident had exactly the same reason; its original upstream body was not retained.

## Container identity evidence

The pinned SDK derives its device identity from Linux machine-id, then MAC address, then hostname. In the deployed container both `/etc/machine-id` and `/var/lib/dbus/machine-id` are absent, while a nonzero network MAC is present. Two fresh containers were checked offline, without making any Cursor requests: both the derived machine identity and MAC identity differed between the two containers. Identity values were not printed into this report.

Consequently, repeated container recreation and disposable Cursor smoke requests can appear as separate computers to this SDK. This is a plausible contributor to the account limit; the probe cannot enumerate all computers Cursor has counted or establish the exact threshold/reset time. A 24-hour lookback is stated by the response, not a promise that access returns 24 hours from this request.

## Reproduction

The existing basic smoke command is:

```bash
docker compose --env-file .env.repair-worker -f docker-compose.repair-worker.yml run --rm --no-deps \
  -e REPAIR_SMOKE_PHASE=triage repair-worker \
  node /app/opencode-smoke.mjs cursor composer-2.5
```

That command reports the normalized failure. For this investigation only, temporary copies of the provider and smoke runner captured allowlisted error-cause fields before normalization:

- `/tmp/testsaurus-cursor-diagnostic-provider.mjs`
- `/tmp/testsaurus-cursor-diagnostic-smoke.mjs`
- `/tmp/testsaurus-cursor-local-probe-20261021.log`

They were bind-mounted in the disposable container. Authentication material and authorization headers were excluded/redacted, and the fixture contained only synthetic read/bash instructions. The smoke never claimed a job and was restricted to its read-only triage phase. Additional live retries are not useful while Cursor's nonretryable device restriction remains in place.

## Next step

Ask Cursor to review the legitimate container-based use case and confirm supported device/account behavior. Investigate an approved stable deployment identity before restoring Cursor as a production route. Do not rotate identities or accounts to evade the restriction. The active DeepSeek/Gemini chain remains independent of this Cursor probe.
