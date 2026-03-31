# Tags Module

**Path**: `backend/src/tags/`  
**Entity**: `Tag`

---

## Entity Schema

```ts
@Entity('tags')
class Tag {
  id: number
  name: string
  color: string     // hex color, e.g. '#22c55e'
  projectId: number
  project: Project
  testCases: TestCase[]   // many-to-many via test_case_tags
}
```

---

## API Endpoints

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/tags` | `READ_TAGS` | List all tags for a project |
| `POST` | `/projects/:projectId/tags` | `WRITE_TAGS` | Create a tag |
| `DELETE` | `/tags/:id` | `DELETE_TAGS` | Delete a tag |

Tags are managed at the project level. Deleting a tag removes it from all associated test cases via the `test_case_tags` join table.

---

# Generation Profiles Module

**Path**: `backend/src/generation-profiles/`  
**Entity**: `GenerationProfile`

---

## Entity Schema

```ts
@Entity('generation_profiles')
class GenerationProfile {
  id: number
  name: string
  description: string | null
  content: string       // plain-text guidelines sent to Gemini at generation time
  projectId: number
  createdAt: Date
  updatedAt: Date
}
```

---

## API Endpoints

| Method | Path | Scope | Description |
|---|---|---|---|
| `GET` | `/projects/:projectId/generation-profiles` | `READ_TEST_CASES` | List profiles |
| `POST` | `/projects/:projectId/generation-profiles` | `WRITE_TEST_CASES` | Create a profile |
| `GET` | `/generation-profiles/:id` | `READ_TEST_CASES` | Get one profile |
| `PATCH` | `/generation-profiles/:id` | `WRITE_TEST_CASES` | Update profile |
| `DELETE` | `/generation-profiles/:id` | `DELETE_TEST_CASES` | Delete profile |

Generation profiles allow teams to define project-specific QA conventions (e.g. "always include accessibility checks", "use our internal naming conventions") that are injected into the AI prompt at generation time.

---

# Jira Module

**Path**: `backend/src/jira/`  
**Service**: `JiraService`

The Jira module is a stateless HTTP client that wraps Atlassian's REST API.

## Configuration

Jira credentials can be set at two levels:
1. **System-wide** via env vars (`JIRA_BASE_URL`, `JIRA_USER_EMAIL`, `JIRA_API_TOKEN`)
2. **Per-user** via the user's personal settings stored in `User.jiraToken` + `User.jiraBaseUrl`

Per-user credentials take precedence during operations.

## Key Operations

### `getTicket(ticketId, creds?): JiraTicket`
Fetches ticket details from Jira REST API v3 (`/rest/api/3/issue/${ticketId}`). Extracts:
- `id`, `summary`, `description`
- `acceptanceCriteria` — looks for an "Acceptance Criteria" field by common custom field names

### `uploadAttachment(ticketId, filename, buffer, contentType, creds): { filename, url }`
Uploads a file to a Jira ticket via `/rest/api/3/issue/${ticketId}/attachments`.

### `postComment(ticketId, body, creds): { commentId }`
Posts a comment to a Jira ticket. `body` can be either:
- **ADF** (Atlassian Document Format JSON) for Jira Cloud (`*.atlassian.net`)
- **Plain text** for Jira Server/Data Center

### `buildAdfComment(item, attachments, extra?): AdfObject`
Builds an ADF comment body from a `TestRunItem`, including: test case title, execution status, step statuses, notes, and attachment links.

### `buildTextComment(item, attachments, extra?): string`
Builds a plain-text equivalent for Jira Server.
