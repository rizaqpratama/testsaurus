---
name: curl-to-postman
description: Use when asked to "convert cURL to Postman" or "create a Postman request from curl command".
---
# cURL to Postman Skill
Convert a cURL command into a Postman-compatible request payload with clean headers and reusable variables.

Postman MCP is required for this skill. If Postman MCP is unavailable, stop and ask the user to enable it before continuing.

## How It Works
1. Parse the cURL command into method, URL, params, headers, body, and auth components.
2. Remove browser-only headers such as `sec-*` and any empty-body `Content-Type`.
3. Convert path literals to variables where useful, for example `/users/123` to `/users/{{id}}`.
4. Generate import-ready Postman JSON and store it through Postman MCP.
5. Ask whether to create a new collection or append to an existing collection in a specific Workspace.

## Usage

```bash
node scripts/convert.mjs --input ./curl.txt --name "Get User"
```

**Arguments:**
- `--input` - Path to file containing the raw cURL command.
- `--name` - Request name for Postman.
- `--collection` - Optional collection name for grouping.
- `--workspace` - Optional Postman workspace hint.
- `--parametrize-path` - Optional flag to convert trailing IDs to `{{id}}`.

**Examples:**
```bash
node scripts/convert.mjs --input ./curl/get-user.txt --name "Get User" --parametrize-path
```

```bash
node scripts/convert.mjs --input ./curl/create-order.txt --name "Create Order" --collection "Orders API" --workspace "QA Team"
```

## Output
Script writes status logs to `stderr` and JSON to `stdout`.

Example JSON:
```json
{
  "skill": "curl-to-postman",
  "name": "Get User",
  "collection": "Orders API",
  "request": {
    "method": "GET",
    "url": "https://api.example.com/users/{{id}}"
  },
  "notes": [
    "Removed sec-* headers.",
    "Removed Content-Type because request body is empty."
  ]
}
```

## Present Results to User
Use this format:
1. Original cURL summary (method, URL, auth type).
2. Postman request JSON result or collection insertion target.
3. Header cleanup and parameterization decisions.
4. Import instructions or MCP storage confirmation.
5. Any assumptions that need user confirmation.

## Troubleshooting
- cURL includes shell variables:
  Ask user for resolved values or preserve variables as Postman variables.
- Multipart form parsing fails:
  Keep raw form-data note and ask user to verify file field mappings.
- Auth translation unclear:
  Preserve original auth headers and note fallback mapping.
- Missing workspace/collection context:
  Ask user whether to create a new collection or append to an existing one.
- Postman MCP unavailable:
  Pause conversion and ask user to enable Postman MCP access first.
