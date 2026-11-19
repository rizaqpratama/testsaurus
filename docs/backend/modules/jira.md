# Jira Module

**Path**: `backend/src/jira/`  
**Service**: `JiraService`

---

## Overview

A stateless Atlassian Jira REST API client. Supports Jira Cloud (`*.atlassian.net`) and Jira Server/Data Center. The base URL is always system-wide (`JIRA_BASE_URL`); only the authentication token/email may be per-user.

---

## Configuration

### System-wide (Environment Variables)

| Variable | Description |
|---|---|
| `JIRA_BASE_URL` | Jira instance base URL (e.g. `https://your-org.atlassian.net`) |
| `JIRA_USER_EMAIL` | Atlassian account email for API authentication |
| `JIRA_API_TOKEN` | Atlassian API token |

### Per-user

Stored in `User.jiraToken` (PAT or API token) only. Loaded via `UsersService.resolveJiraCredentials()` which decrypts the AES-256-GCM ciphertext at rest and pairs it with the system `JIRA_BASE_URL`. The base URL can never be set per-user — this prevents a user from redirecting outbound requests (and the token in the `Authorization` header) to an attacker-controlled host.

---

## Key Methods

### `getTicket(ticketId, creds?): JiraTicket`

Calls `GET /rest/api/{v}/issue/{ticketId}?fields=summary,description,customfield_10016,customfield_10014`, where `v` is `3` for Jira Cloud (`*.atlassian.net`) and `2` for Jira Server/Data Center, and returns:
```ts
{
  id: string;
  summary: string;
  acceptanceCriteria: string | null;
  url: string; // `${JIRA_BASE_URL}/browse/${ticketId}`
}
```
The base URL is always the system-owned `JIRA_BASE_URL`; only the token (and, for Cloud, the email) comes from the user. Server/Data Center authenticates with `Authorization: Bearer <PAT>`, Cloud with Basic email:token. A missing ticket maps to `404 Jira ticket {id} not found`; any other failure maps to `503 Failed to reach Jira: …`.
`acceptanceCriteria` is parsed from custom fields by scanning for common custom field names used in Jira projects. Falls back to `null` if not found.

### `uploadAttachment(ticketId, filename, buffer, contentType, creds): { id, filename, url, thumbnailUrl }`

Uploads a binary attachment to a Jira ticket via multipart POST to `/rest/api/2/issue/{ticketId}/attachments` (always v2, for Cloud and Server alike) with `X-Atlassian-Token: no-check`. Returns the attachment id, filename, Jira-hosted content URL and optional thumbnail URL.

### `postComment(ticketId, body, creds): { commentId }`

Posts a comment via `POST /rest/api/{v}/issue/{ticketId}/comment`. On v2 (Server/Data Center) the body is sent as a plain string; on v3 (Cloud) as an ADF document. `body` can be either:
- **ADF JSON** (Jira Cloud) — via `buildAdfComment()`
- **Plain text string** (Jira Server) — via `buildTextComment()`

### `buildAdfComment(item, attachments, extra?): AdfDocument`

Builds an Atlassian Document Format comment including:
- Test case title and reference ID
- Execution status badge
- Step-by-step results table (if stepStatuses is set)
- Notes block
- Attachment links

### `buildTextComment(item, attachments, extra?): string`

Markdown-style plain text equivalent of the ADF comment for Jira Server compatibility.

---

## Cloud vs. Server Detection

```ts
const isCloud = baseUrl.includes('.atlassian.net');
const commentBody = isCloud
  ? jira.buildAdfComment(item, attachments, dto.commentBody)
  : jira.buildTextComment(item, attachments, dto.commentBody);
```

The comment format is automatically selected based on the presence of `.atlassian.net` in the base URL.
