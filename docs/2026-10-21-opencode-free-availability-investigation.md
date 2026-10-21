# OpenCode free DeepSeek availability investigation — 21 October 2026

## Observed response

A disposable triage fixture reproduced the failure through the real OpenCode 1.19.3 harness, using the deployed adapter, official endpoint, and exact free model. No repair jobs were claimed or requeued. The diagnostic adapter was mounted only in a temporary container; the deployed worker was not changed.

At **02:44:47 UTC / 09:44:47 Asia/Jakarta**, the gateway returned:

```json
{
  "status": 429,
  "headers": {
    "cf-ray": "a4dcec230ec7efc2-PDX",
    "content-type": "application/json",
    "date": "Wed, 21 Oct 2026 02:44:47 GMT"
  },
  "error": {
    "type": "server_error",
    "message": "Upstream request failed: Endpoint is unavailable."
  }
}
```

The captured request metadata (no prompt content or credentials):

```json
{
  "model": "deepseek-v4.1-flash-free",
  "messages": 2,
  "tools": [
    "bash",
    "glob",
    "grep",
    "read"
  ],
  "bodyBytes": 18978,
  "hasSession": true,
  "hasRequest": true,
  "client": "cli",
  "userAgent": "opencode/1.19.3 ai-sdk/provider-utils/4.0.61 runtime/bun/1.3.14"
}
```

The request originated from the pinned OpenCode CLI and included genuine session/request headers. It contained two messages and the normal permitted native tools. The provider rejected this small synthetic fixture too, so the repair evidence payload is not required to reproduce the failure.

## Interpretation and limits

`classifyProviderError` maps HTTP 429 to `rate_limit`. That label accurately reflects the status code but hides the upstream `server_error` / `Endpoint is unavailable` detail. This response is evidence of an upstream endpoint availability problem; it is not evidence that this user's quota is exhausted. The response included no `Retry-After` or `x-ratelimit-*` fields, so it provides no reset time or quota scope. It does not identify whether the underlying cause is routing, capacity, model maintenance, or a quota mechanism expressed as unavailability.

OpenCode maintainer context: [free usage is dynamically adjusted according to capacity and demand](https://github.com/anomalyco/opencode/issues/28055). The comment is contextual evidence, not proof of the cause of this particular response. [Issue 55816](https://github.com/anomalyco/opencode/issues/55816) also asks for clearer free-model limits and response headers.

## Actual repair behavior

Job 6 attempt 1 recorded one real free-provider execution (02:38:46.987–02:39:20.121 UTC, some token usage reported), followed by a local cooldown rejection lasting 27 ms (02:39:21.216–02:39:21.243 UTC, no upstream request). The worker switched to direct DeepSeek at 02:39:21.315 UTC. Docker activity records show its accepted triage checkpoint at 02:42:53.642 UTC and completion of investigation of 20 cases with no code changes prepared.

The diagnostic probe captures a new response from the same route; the original job's upstream body was not retained, so it cannot establish that job 6 received this identical message.

## Controlled adapter comparison and fix

Using the same pinned OpenCode 1.19.3 binary, model, public credential, isolated policy, prompt, tool-capable harness, and disposable fixture, I compared the built-in `opencode` provider with the worker's custom provider override. The built-in provider completed the fixture. The custom `@ai-sdk/deepseek` adapter returned the same 429 `server_error: Endpoint is unavailable` shape. Replacing only the adapter library with `@ai-sdk/openai-compatible` while retaining the custom provider override still returned 429; switching back to OpenCode's built-in provider then succeeded on the adjacent request. The patched worker, with the override removed, also passed the live fixture.

This isolates the repair-worker integration as the cause of the reproducible harness failure. OpenCode's model catalog declares this route as OpenAI-compatible at the same `/inference/openai/v1` URL, and OpenCode 1.19.3 resolves its bundled/catalogued SDK and model metadata when the custom `npm` override is absent. The old override forced a separate SDK path and discarded the catalog-selected provider behavior. The exact request-field difference responsible for the gateway response was not captured, so it would be too strong to claim a specific unsupported field or to infer the gateway's internal routing rule.

The fix is to leave `provider.opencode.npm` unset in the managed repair policy so the pinned CLI selects its official provider. The direct DeepSeek and Gemini routes are unchanged. Upstream diagnostics are now extracted from bounded structured error fields: HTTP status, sanitized error type/message, allowlisted request IDs, and retry delay/reset hints. Arbitrary response bodies, prompts, and credentials are not persisted.

Testsaurus report: all 164 repair-worker tests passed. A fresh diagnostic image built from this change completed the same small fixture through the built-in provider. The deployed worker was not rebuilt in place or restarted; deployment should wait until its active-job state has been checked.

## Upstream context

OpenCode's [model catalog entry](https://github.com/anomalyco/models.dev/blob/dev/providers/opencode/models/deepseek-v4.1-flash-free.toml) declares `deepseek-v4.1-flash-free` with base model `deepseek/deepseek-v4.1-flash`, zero token costs, and API `https://opencode.ai/inference/openai/v1`. Its [provider catalog](https://github.com/anomalyco/models.dev/blob/dev/providers/opencode/provider.toml) selects `@ai-sdk/openai-compatible`. OpenCode 1.19.3 [provider source](https://github.com/anomalyco/opencode/blob/v1.19.3/packages/opencode/src/provider/provider.ts) resolves a model's declared npm SDK unless an explicit provider/model config overrides it, and automatically includes usage for compatible providers. These source declarations match the fixed harness path.

Related public OpenCode reports describe the same `Endpoint is unavailable` response across other free models and inconsistent free-model availability ([#54770](https://github.com/anomalyco/opencode/issues/54770), [#56219](https://github.com/anomalyco/opencode/issues/56219)). Those reports support an upstream availability/capacity/routing hypothesis for the *gateway's* message, but they do not establish the specific backend cause of this DeepSeek response. The reproduced custom-vs-built-in difference shows that our integration also had a defect; both facts can be true.

## Follow-up

Keep the direct DeepSeek secondary in place. A useful observability change would retain allowlisted upstream status/error type/message and retry/reset headers, and label local cooldown rejections separately. Avoid inferring that every 429 is a personal allowance limit or assigning a reset time without an upstream hint. If reporting to OpenCode support, include the model, UTC timestamp, version, response body, and `cf-ray` above; do not include API keys or repair prompts.
