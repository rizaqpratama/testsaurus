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

---

## Purpose

Generation profiles let teams define project-specific QA conventions that are automatically injected into the AI prompt when generating test cases. Examples:

- "Always include accessibility (ARIA) checks"
- "Use our internal BDD naming convention: `As a <role>, I <action>`"
- "Generate negative test cases for all WRITE operations"
- "All Given steps should reference the test data spreadsheet ID"

When a profile is selected in the `GenerateFromJiraModal`, the profile's `content` is included in the Gemini prompt as:

```
Project-specific guidelines (follow these precisely):
<content>
```

Teams can maintain multiple profiles for different feature areas (e.g., "API Tests", "UI Tests", "Performance Tests").
