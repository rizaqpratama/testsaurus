# DeepSeek repair worker activation — 21 October 2026

DeepSeek V4.1 Flash is enabled locally as the primary for loaded screenshot
evidence, using the official `deepseek-flash` API ID. Cursor Composer 2.5 remains
the text primary; Gemini 2.5 Flash-Lite remains the availability fallback.

## Live verification

- The private worker key successfully accessed the official model catalog;
  preflight returned `available: true` and `supportsImages: true`.
- A disposable live OpenCode smoke passed in both read-only triage and writable
  repair modes. Both correctly identified a generated red image and used native
  file-read and shell tools. Repair also wrote `src/result.txt` and read it back.
- The smoke produced valid structured JSON. Recorded partial provider usage was
  9,685 input / 159 output / 4,736 cached tokens for triage and 23,057 input /
  290 output / 20,096 cached tokens for repair. These are fixture checks, not
  reproduction or validation of a real QA failure.
- Whole-process filesystem/tool-network/credential isolation passed.
- Full runtime readiness passed for pinned OpenCode, configured provider access,
  sandboxing and backend execution accounting.

## Local cutover

The existing local API was stopped. Its configured PostgreSQL database
`testsaurus_oct6` was reachable on port 55442 and its worker token matched the
private worker configuration. The backend was rebuilt and restarted using
`backend/.env`; `/health` returned HTTP 200 and worker capabilities advertised
`cursor`, `google` and `deepseek`.

Set `REPAIR_DEEPSEEK_ENABLED=true` in the existing private `.env.repair-worker`,
retaining mode 600. No credential values are included in this record.

Rebuilt and recreated the existing `testsaurus-repair-worker` Compose service.
Both worker slots passed startup and reported ready with DeepSeek configured.
The replacement container was running with zero restarts at verification.

- Active image: `sha256:065997151518d68f3292d3d79bbe8ccfc647d1bb83f6ad1e1644ba1cac6d2b57`.
- Previous worker image retained as `testsaurus-repair-worker:pre-deepseek-20261021`.
- Existing worker volume retained; no database migration or data replacement.

The backend remains a local host process on port 3001; the worker runs in Docker
and reaches it through `host.docker.internal`. No remote deployment or real QA
job was created for verification.
