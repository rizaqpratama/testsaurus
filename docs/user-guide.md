# Testsaurus User Guide

Welcome to **Testsaurus** v0.2.0, a web-based test case management system featuring AI-assisted generation, semantic search, and integrated test execution. This guide explains the product as it exists in the current repository.

---

## 1. Getting Started

### Accessing the App
Navigate to the Testsaurus URL. You will be prompted to log in via **Auth0** (single sign-on). Once authenticated, you will enter the app shell and see the **Projects** page.

### The Projects Page
On first load (or when clicking the **Testsaurus** logo), you land on the Projects page. This page lists all projects you have access to, displayed as cards showing:
- **Project avatar** (first letter of the project name)
- **Project title** and **description**
- **Created date**

Click any project card to enter that project's workspace. You can also click **New Project** to create a new project.

### Customizable Dashboards

Open **Dashboards** in project navigation to view a personal dashboard or the shared project default. If you can edit the selected dashboard, choose **Edit dashboard** in the page header to open the dashboard editor and start a draft. Choose **Add widget** in the editing toolbar to open the widget picker. Use the dashboard selector in the header to switch dashboards. The **Dashboard actions** (•••) menu beside it contains **New dashboard**, **Copy dashboard**, and, for dashboards you own, **Delete dashboard**. These actions are available outside edit mode; switching with unsaved changes prompts you to save or discard the draft.

Closing the picker adds nothing. Use **Save** to persist your draft or **Cancel** to discard it; **Undo** and **Redo** work on draft changes. Each dashboard supports up to 30 widgets, including hidden widgets. Read-only dashboards and unsupported dashboard versions do not offer the header edit action.

### Exploring Error Rate

Choose **View breakdown** on the Error Rate card, click a chart point, or open a calculation from its table to visit the dedicated Error Rate page. It shows the exact saved calculation you opened, including its overall rate and counts. Click a contributing test run’s name to expand its included builds directly underneath, in the same table. Click the name again to collapse it. Builds from different test runs are kept separate. Available build links open the exact build in a new browser tab; deleted builds keep their saved evidence.

The calculation includes up to 30 eligible builds per measured test run from the preceding 90 days after outlier filtering. Each build can contain many test results. Error rate combines failed and errored results and divides by all executed passed/failed/errored results; it does not average build percentages. Skipped and unexecuted results are excluded. Changing the run shown on the detail page only changes the breakdown being viewed. The saved project calculation stays the same.

The page URL retains the calculation, selected run, and build page for sharing or revisiting. Use **Back to dashboard** to return. If saved contributor evidence is incomplete, run/build summaries are marked as partial and the original overall rate remains visible.

### The Project Dashboard
Each project has its own **Dashboard** that provides a bird's-eye view of project health:

![Dashboard](./.images/dashboard.png)

The dashboard displays:

- **Stats row** (top):
  - **Total Test Cases** — total count of all test cases in the project
  - **Active Test Cases** — count and percentage of active (non-draft) test cases
  - **Total Test Runs** — total number of test runs ever created
  - **Pass Rate** — overall pass rate from the last completed run, with the run name shown for context

- **Test Cases by Status** — bar chart showing counts of Active, Draft, and Deprecated test cases

- **Test Cases by Priority** — bar chart showing Critical, High, Medium, and Low priority counts

- **Test Coverage** — percentage of active test cases that have been included in at least one test run (e.g., "100% — 7/7 active TCs")

- **Top Tags** — most-used tags in the project, with test case counts per tag

- **Pass Rate Trend (Last 4 Completed Runs)** — horizontal bar chart showing pass rates for the 4 most recent completed test runs

- **Recent Test Runs** — list of the 5 most recent test runs, showing run name, status (Completed / In Progress / Not Started), test case count, and creation date. Click "View all →" to go to the full Test Runs list.

- **Recent Test Cases** — list of the 5 most recently updated test cases, showing TC ID, title, status, priority, and date

- **Folder Breakdown** — per-folder test case counts (e.g., "CS AI: 5")

- **Team Workload (In-Progress Runs)** — shows each team member's executed/total count for currently in-progress runs (e.g., "Ekki Syam: 3/3")

---

## 2. Managing Test Cases

Testsaurus uses a **folder-based hierarchy** to organize test cases. Folders can be nested, and each folder can define **Background Gherkin** steps that are automatically inherited by all test cases within.

### Project Sidebar Navigation
Each project has a collapsible sidebar on the left with these sections:

| Section | Description |
|---|---|
| **Dashboard** | Project overview and stats |
| **Test Cases** | Browse and manage test cases and folders |
| **Test Runs** | Execute and track test runs |
| **Report** | Coming soon |
| **Embedded Scenarios** | Reusable Gherkin snippets |
| **Generation Profiles** | ✦ AI generation guidelines |
| **Product Knowledge** | RAG-backed knowledge base |
| **Project Settings** | General, Members, Backup & Restore |
| **Settings** | Global user settings (Profile, Appearance, Integrations, API Keys) |
| **Users / Roles / Prompts** | SuperAdmin-only administration |

The sidebar shows the currently selected project name at the top (e.g., "CX - Customer Service"). Click the project name to switch to a different project.

### Test Cases Page

![Test Cases](./.images/test_cases.png)

The Test Cases page displays a **tree view** of all folders and test cases:

**Top bar**:
- **New folder** button — creates a new folder at the root level
- **New test case** button — creates a new test case (navigates to form)
- **Import from Cucumber Studio** link — imports test cases from Cucumber Studio
- **Generate** button — opens the AI generation dialog

**Left panel (folder tree)**:
- Expand/collapse folders by clicking the chevron icon
- Root-level folder(s) shown first (e.g., "CS AI" with 5 tests)
- Nested sub-folders shown indented (e.g., inside "Parcel Issues Flow", nested folders like "Resolution", "Courier Delivery and RTS", "Courier Pickup", etc.)
- Each folder shows its test case count (e.g., "10 tests")

**Right panel (test case list)**:
- Each test case row shows:
  - TC reference ID (e.g., "TC-8")
  - TC title
  - **Tags** (e.g., `@parcel_issues`)
  - **Priority** badge (critical/high/medium/low)
  - **Status** badge (active/draft/deprecated)
  - Last updated date
  - **Open in split view** button
  - **Delete test case** button — moves the case to **Trash** for 30 days. If the case is used by a test run you are asked to type its ID (for example `TC-123`) first; after a plain delete, **Undo** appears for 10 seconds.

### Trash and Restore
Deleted test cases go to **Trash** (project navigation) and stay there for 30 days before being removed for good.
- **Undo**: right after deleting, click **Undo** in the notification to bring the cases back.
- **Restore**: open **Trash**, tick cases, click **Restore**. Cases return to their folder, or to a recreated folder, or to the project root if their folder path can't be rebuilt.
- **Delete permanently**: removes cases from Trash after a confirmation. This can't be undone.
- **Test runs are not affected.** Past builds keep their results, notes and attachments and show a **Source deleted** badge. Deleted cases are removed from upcoming builds and job assignments. Restoring a case does not add it back to upcoming builds; run settings lists what was removed so you can add it back or dismiss it.
- **Typed confirmation**: deleting a case that appears in any test run asks you to type its ID. When deleting several cases or a folder, type the number of cases that are used by test runs.
- Cases deleted before Trash existed can't be restored from here; use a project backup.

### Creating a Folder
1. On the Test Cases page, click **New Folder** in the left panel.
2. Enter the folder name and click confirm.
3. The new folder appears in the tree and you can drag test cases into it.

### Creating a Test Case
1. Click **New Test Case** (top right) or click **New test case** link in the sidebar.
2. Fill in the form:
   - **Title** (required)
   - **Gherkin content** using the syntax editor (Given / When / Then steps)
   - **Status**: Active, Draft, or Deprecated
   - **Priority**: Critical, High, Medium, or Low
   - **Tags**: Select or create tags
   - **Metadata**: Add key-value custom fields
3. Click **Save** to create the test case in the selected folder.

### Test Case Detail View

![Test Case Detail](./.images/test_case_detail.png)

Click any test case to open its detail view. The detail view shows:

- **Header**: TC reference ID, title, status badge, priority badge, folder location
- **Action buttons**: Export .feature, Move, Edit, Delete
- **Background section**: Shows inherited Background Gherkin from the parent folder (labeled "from [Folder Name]")
- **Steps section**: The Given/When/Then steps defined in the test case
- **Similar Test Cases AI** button: Uses semantic search to find similar existing test cases before you create duplicates
- **Change History** button: Shows revision history of the test case content
- **Metadata**: Displays all custom key-value metadata fields
- **Footer**: Created date/time, last updated date/time, and the user who created/updated it

### Folder Detail Page

![Folder Detail](./.images/folder_detail.png)

Click any folder name to open its detail page. This shows:

- **Breadcrumb**: `← Test Cases / [Folder Name]`
- **Folder name** (editable inline via "Edit folder name" button)
- **Parent**: Which parent folder this belongs to (or "Root")
- **Subfolders**: Count and list of child folders with links
- **Test cases**: Count and list of test cases in this folder
- **Description**: Editable text field for folder documentation
- **Background**: Editable Gherkin Background section that applies to all test cases in this folder
- **Actions**: New Test Case button, Actions dropdown

### Background Inheritance
When a folder has a Background defined, all test cases in that folder (and any sub-folders) automatically inherit those steps. Inherited Background steps are shown in the test case detail view under a **"Background"** section labeled with the source folder name, so testers always see the full context before executing the test.

### Importing Feature Files
Click **Import from Cucumber Studio** at the top of the Test Cases page to import existing `.feature` files. Testsaurus parses the file and creates corresponding test cases and background blocks in the selected folder.

---

## 3. Test Runs

Test Runs are where you execute test cases and track their results.

### Test Runs List Page

![Test Runs](./.images/test_runs.png)

The Test Runs page lists all runs for the current project:

- Each row shows:
  - **Run name** (clickable link)
  - **Status badge**: Not Started, In Progress, or Completed
  - **Description** (if set)
  - **Execution progress**: e.g., "5/5 executed · 5 passed" or "8/9 executed · 8 passed"
  - **Test case count**: e.g., "5 TCs"
  - **Created date**
  - **Delete test run** button (trash icon)

### Creating a Test Run
1. Go to **Test Runs** and click **New Test Run**.
2. Enter a **name** and optional **description**.
3. Select test cases to include — you can type to search and add from the "+ Add another test case to this run…" field.
4. Assign each test case to an **Assignee** (text field with name autocomplete).
5. Set the initial **status** of the run: Not Started, In Progress, or Completed.
6. Click **Save** to create the run.

### Test Run Detail Page

![Test Run Detail](./.images/test_run_detail.png)

The Test Run Detail page shows the full execution view:

- **Header**:
  - Run name (editable)
  - Status dropdown: Not Started / In Progress / Completed
  - Description
  - Summary: e.g., "5/5 executed · 5 Passed"
  - "+ Add another test case to this run…" field

- **Per-test-case cards**, grouped by folder:
  - **Folder name** as section header (e.g., "Courier Delivery and RTS")
  - For each test case:
    - TC reference ID and title (linked)
    - **"Open"** link — opens the test case detail in a side panel
    - **Steps count**: e.g., "7/7 steps" — shows completed/total steps
    - **Assignee** text field
    - **Status dropdown**: Not Executed, Passed, Failed, Skipped, Error, Other
    - **Notes button** (number icon) — click to add execution notes
    - **✓ button** — quick-pass all steps
    - **Remove from run** button (trash icon)

### Executing Steps
Within each test case card in a run, you can mark the overall status or click "Open" to see step-by-step execution. Step statuses map to: Passed, Failed, Skipped, Error, or Other.

### Post to Jira
Once a run is completed, a **"Post to Jira"** button appears. Clicking it posts the execution summary (pass/fail counts and notes) to the linked Jira ticket.

---

## 4. Modular Testing with Embedded Scenarios

If you have common test steps repeated across many test cases (e.g., "Login as an Admin"), you can create an **Embedded Scenario** — a reusable Gherkin snippet.

![Embedded Scenarios](./.images/embedded_scenarios.png)

- **Reusable Snippets**: Embedded Scenarios are Gherkin snippets that are not meant to be executed on their own.
- **How to Reference**: Use the `When call("Scenario Title")` syntax in any other test case.
- **Expansion**: When you view or execute a test case that "calls" an embedded scenario, Testsaurus automatically expands the steps inline, so you see the full context without leaving the page.
- **Management**: Find and manage all reusable snippets in the **Embedded Scenarios** section in the sidebar. Click **New Embedded Scenario** to create one.

---

## 5. AI-Assisted Generation

Accelerate test writing using Gemini-powered AI tools.

### Generation Profiles

![Generation Profiles](./.images/generation_profiles.png)

Generation Profiles let you configure **project-specific writing guidelines** that are injected into the AI prompt during test case generation. Each profile defines tone, domain-specific rules, and formatting conventions.

Click **New Profile** to create one. Profiles include a name, description, and the guideline text that shapes how the AI writes test cases.

### Generate Button (AI Generation Modal)

In the Test Cases list, clicking the **Generate** button opens the AI generation dialog:

1. **Source step**: Choose the input type:
   - **From Jira** — enter a Jira ticket ID and the AI fetches the ticket description/acceptance criteria
   - **From Text** — paste raw acceptance criteria or feature description directly
2. **Profile selection**: Choose which Generation Profile to use (determines AI tone/guidelines)
3. **Generation**: The AI proposes several test case candidates based on the input
4. **Review step**: See all proposed test cases with their Gherkin content. The AI may show a warning if a similar test case already exists.
5. **Import step**: Select which proposals to import, choose the target folder, and click **Import Selected** to create them in your project.

### Interactive AI Chat

The **✦ Ask AI** button is available on every page as your personal QA assistant. Clicking it opens a chat panel where you can:

- **Ask anything**: "Which test cases cover the login flow?", "Explain the inheritance of background steps for Folder X", or "Suggest a regression test plan for the new payment feature."
- **Context Awareness**: The AI has access to your project's folder structure, all test cases, and your **Product Knowledge** base.
- **Actionable Suggestions**: The AI can:
  - **Propose Test Cases**: After a discussion, it can suggest new test cases which you can import with one click
  - **Recommend Folders**: Suggest where a new test should live based on existing patterns
  - **Draft Test Runs**: Ask it to "Create a smoke test run for the auth module" and it prepares a draft run for your review

---

## 6. Product Knowledge (RAG)

Build a local knowledge base that the AI uses to generate better, context-aware test cases.

![Product Knowledge](./.images/product_knowledge.png)

The **Product Knowledge** page lets you add documentation that the AI will reference when generating test cases or answering questions:

- **Add Document** button — upload a file or paste text
- Supported formats: Plain text, PDF, Markdown
- **Confluence Sync**: Connect your Confluence space and Testsaurus will automatically pull in pages on demand

When you generate test cases from Jira tickets, the AI automatically retrieves relevant chunks from your Product Knowledge base to produce more accurate, context-aware test cases. The same knowledge base is also queried during AI Chat conversations.

---

## 7. Global Search & Navigation

### Command Palette (⌘K)
Press **⌘K** (Mac) or **Ctrl+K** (Windows) from anywhere in the app to open the command palette. Start typing a test case title, TC ID, or folder name to instantly search across the entire current project.

### Project Tree (Sidebar)
Use the sidebar to navigate the folder hierarchy. Each folder can be collapsed/expanded by clicking the chevron icon. Deep hierarchies are fully supported.

### Split View
On any test case row in the list, click the **"Open in split view"** icon (two-panel icon) to open that test case's detail in a right-side panel while keeping the list visible. This allows side-by-side navigation without losing your place.

### Test Case Tabs
When you open multiple test cases by clicking their links, each opens as a tab at the top of the content area. Click the **×** on a tab to close it, or click **"Close all"** to close all open tabs.

---

## 8. Project Settings

Access project settings via the sidebar under **Project Settings** (the gear icon).

### General
- **Project Name** — the display name of the project
- **TC Ref Prefix** — an optional prefix for test case reference IDs (e.g., setting "AUTH" makes future TCs look like "AUTH-1" instead of just "TC-1")

### Members
Manage which users have access to this project and assign them roles:

![Members](./.images/members.png)

- **Add Member**: Select a user from the dropdown and assign one of three roles:
  - **Member** — full access to create, edit, and delete project content
  - **Tester** — can view content and execute test runs
  - **Viewer** — read-only access
- Existing members are listed with their role shown; you can change or remove them

### Backup & Restore
Backup and restore project data including all test cases, folders, and test runs. (Accessed via the "Backup & Restore" link in the Project Settings navigation.)

---

## 9. Global User Settings

Click your user avatar in the top-right corner and select **Settings** (or navigate to `/settings`) to access:

- **Profile** — update your display name, email, and password
- **Appearance** — toggle between light and dark theme using the switch in the top bar (the sun/moon icon). Theme preference is also available here.
- **Integrations** — connect Jira and Confluence accounts for credential management
- **API Keys** — generate and manage personal API tokens for external integrations

---

## 10. Administration (SuperAdmin Only)

### Users (`/admin/users`)
View all registered users across all projects. For each user you can:
- See their name, email, and current role
- **Make super admin** — grants SuperAdmin status (full system access)
- **Remove super admin** — revokes SuperAdmin status from a user

### Roles (`/admin/roles`)
Manage global RBAC roles and their scope sets:

| Role | Description | Scopes |
|---|---|---|
| **Member** (built-in) | Full access to create, edit, and delete project content | READ/WRITE/DELETE_TEST_CASES, READ/WRITE/DELETE_FOLDERS, READ/WRITE/DELETE_TEST_RUNS, READ/WRITE/DELETE_TAGS, READ/WRITE/DELETE_EMBEDDED_SCENARIOS, + 8 more |
| **Tester** (built-in) | Can view content and execute test runs | READ_TEST_CASES, READ_FOLDERS, READ_TEST_RUNS, EXECUTE_TEST_RUNS, READ_TAGS, READ_EMBEDDED_SCENARIOS |
| **Viewer** (built-in) | Read-only access | READ_TEST_CASES, READ_FOLDERS, READ_TEST_RUNS, READ_TAGS, READ_EMBEDDED_SCENARIOS |

Custom roles can be created, edited, and deleted. Click **New Role** to create a custom role and assign specific scopes.

### Prompts (`/admin/prompts`)
Manage the prompt templates used by the AI engine. Each prompt has:
- A **version label** (e.g., "1.1.1")
- A **status**: Active or Inactive
- A **block count**: Number of prompt blocks in this version
- **Created** date

Actions:
- **Clone active** — creates a new version based on the currently active prompt
- **Edit** — opens the prompt editor for a version
- **Activate** — sets a version as the active prompt (only one can be active at a time)
- **Delete** — removes an inactive version

---

## 11. Support & Troubleshooting

### Common Questions

**Why can't I see the "Post to Jira" button?**
Ensure Jira credentials are configured in **Settings → Integrations** and that you have the `EXECUTE_TEST_RUNS` scope in your role.

**Why is the AI not generating good test cases?**
Try updating your **Generation Profile** with more specific guidelines, or add more context to your **Product Knowledge** base. The more domain-specific context the AI has, the better the generated test cases will be.

**How do I recover a deleted test case?**
Check the **Audit Log** (available to SuperAdmins) to see who deleted it and when. Contact your SuperAdmin for data recovery options.

**How do I switch projects?**
Click the current project name in the sidebar (e.g., "CX - Customer Service") and select a different project from the dropdown.

**What does "Inherited Background" mean in a test case?**
It means the folder this test case belongs to (or a parent folder) has a Background Gherkin block defined. Those steps will run before this test case every time. The source folder is shown so you know where the background comes from.

### Need Help?
For technical support or feature requests, please contact your internal QA Platform team via the **Feedback** link in the footer.

### Excluding builds from Error Rate

Super Admins can expand a test run and choose **Exclude** directly beside a build. A confirmation dialog identifies the run and build and requires a reason. The **Current build exclusions** section lists current exclusions with a **Restore** action on each row; restoration also requires a reason. Readers can see excluded builds, reasons, and who changed the policy, but cannot modify it.

Exclusions affect the next daily calculation, removing all of the build’s passed, failed and errored results. The next eligible older build can fill the slot within the existing 90-day window and 30-build cap. Historical calculations remain unchanged. The project-wide exclusion list remains available even when an excluded run no longer has any included builds.
