---
name: postman-to-api
description: Use when asked to "convert Postman to Python API test code" or "generate API client models from a Postman request".
---
# Postman to API Skill
Convert a Postman request into Python API test artifacts used in NinjaVan QA codebases.

Postman MCP is required for this skill. If Postman MCP is unavailable, stop and ask the user to enable it before continuing.

## How It Works
1. Collect request source details from user: Postman Workspace, Collection, Request name, and Environment (if any).
2. Use Postman MCP to fetch the request details from Postman.
3. Normalize request payload, auth, path/query params, and required headers.
4. Generate Python artifacts by calling the converter script and passing metadata as JSON.
5. Produce output with suggested files:
   - `clients/<domain>/<name>_client.py`
   - `domains/<domain>/requests/<feature>_request.py`
   - `domains/<domain>/responses/<feature>_response.py`
   - Fixture and BDD step skeletons when requested.
6. Validate generated content against the project conventions in `references/api-client-rules.md`.

## Usage

```bash
node scripts/convert.mjs --input ./request.json --domain sort --feature global-inbound-scan
```

**Arguments:**
- `--input` - Path to a normalized Postman request JSON file.
- `--domain` - Domain folder under `src/clients` and `src/domains`.
- `--feature` - Feature name used for generated file naming.
- `--with-fixture` - Optional flag to include fixture skeleton output.
- `--with-steps` - Optional flag to include BDD step skeleton output.

**Examples:**
```bash
node scripts/convert.mjs --input ./samples/global-inbound.json --domain sort --feature global-inbound-scan
```

```bash
node scripts/convert.mjs --input ./samples/scan.json --domain sort --feature operator-scan --with-fixture --with-steps
```

## Output
Script writes status logs to `stderr` and JSON to `stdout`.

Example JSON:
```json
{
  "skill": "postman-to-api",
  "domain": "sort",
  "feature": "global-inbound-scan",
  "generated": [
    "src/clients/sort/sort_client.py",
    "src/domains/sort/requests/global_inbound_scan_request.py",
    "src/domains/sort/responses/global_inbound_scan_response.py"
  ],
  "notes": [
    "Use references/api-client-rules.md to finalize model validators and fixtures."
  ]
}
```

## Present Results to User
Use this format:

1. Request source summary (workspace/collection/request/environment).
2. Generated Python files and purpose of each.
3. Auth and header mapping notes.
4. Any assumptions or placeholders to confirm.
5. Next suggested action (run tests, add validators, wire fixture).

## Troubleshooting
- Missing Postman metadata:
  Ask user for Workspace, Collection, Request name, and target Environment.
- Postman MCP unavailable:
  Pause conversion and ask user to enable Postman MCP access first.
- Auth is ambiguous:
  Preserve auth header as-is and clearly mark assumptions.
- Request body format mismatch:
  Keep raw payload and annotate expected model types for manual cleanup.
- Model defaults unclear:
  Follow patterns in `references/api-client-rules.md`.

## Reference
See `references/api-client-rules.md` for complete NinjaVan API client and model conventions.
