# Testsaurus User Guide

Welcome to **Testsaurus**, a modern, web-based test case management system featuring AI-assisted generation, hybrid search, and integrated test execution. This guide will help you navigate and master the platform.

---

## 1. Getting Started

### Accessing the App
Navigate to the Testsaurus URL. You will be prompted to log in. Once authenticated, you will be redirected to the **Project Picker** or your last active project.

### The Project Dashboard
The Dashboard provides a bird's-eye view of your project's health:

![Dashboard](/Users/rizaqpratama/.gemini/antigravity/brain/e6e6c685-a5ee-4392-961f-07d4e6a4958e/dashboard_png_1775114239205.png)

- **Test Case Stats**: Total count, recently updated, and distribution.
- **Test Run Trends**: Success/failure rates over time.
- **Recent Activity**: A feed of recent changes made by team members.

---

## 2. Managing Test Cases

Testsaurus uses a folder-based hierarchy to organize your test cases.

### Creating Folders
1. Navigate to **Test Cases** in the sidebar.

![Test Cases](/Users/rizaqpratama/.gemini/antigravity/brain/e6e6c685-a5ee-4392-961f-07d4e6a4958e/test_cases_png_1775114250315.png)

2. Click the **+ Folder** button or right-click an existing folder to create a sub-folder.

![Folder Detail](/Users/rizaqpratama/.gemini/antigravity/brain/e6e6c685-a5ee-4392-961f-07d4e6a4958e/folder_detail_png_1775114284579.png)

3. Folders can store **Background Gherkin** which is automatically inherited by all test cases within that folder (and its sub-folders).

### Creating and Editing Test Cases
Testsaurus uses the **Gherkin** syntax (Given/When/Then) for test definitions.

![Test Case Detail](/Users/rizaqpratama/.gemini/antigravity/brain/e6e6c685-a5ee-4392-961f-07d4e6a4958e/test_case_detail_png_1775114267353.png)

- **Gherkin Editor**: Enjoy syntax highlighting and intelligent **Step Autocomplete** based on existing tests in your project.
- **Metadata**: Add key-value pairs (e.g., `Priority: High`, `Component: Auth`) to filter and categorize tests.
- **Tags**: Use `@tags` for flexible grouping.
- **Inheritance**: Any `Background:` steps defined in parent folders will be displayed in the test case detail view, ensuring you see the full execution context.

### Importing Feature Files
You can import existing `.feature` files directly into a folder. Testsaurus will parse the file and create corresponding test cases and background blocks.

---

## 3. Modular Testing with Embedded Scenarios

If you have common test steps that are repeated across many test cases (e.g., "Login as an Admin"), you can create an **Embedded Scenario**.

![Embedded Scenarios](/Users/rizaqpratama/.gemini/antigravity/brain/e6e6c685-a5ee-4392-961f-07d4e6a4958e/embedded_scenarios_png_1775114351806.png)

- **Reusable Snippets**: Embedded Scenarios are Gherkin snippets that are not meant to be executed on their own.
- **How to Reference**: Use the `When call("Scenario Title")` syntax in any other test case. 
- **Expansion**: When you view or execute a test case that "calls" an embedded scenario, Testsaurus automatically expands the steps inline, so you see the full context without leaving the page.
- **Management**: You can find and manage all your reusable snippets in the **Embedded Scenarios** section in the sidebar.

---

## 4. AI-Assisted Generation

Accelerate your test writing using our Gemini-powered AI tools.

![Generation Profiles](/Users/rizaqpratama/.gemini/antigravity/brain/e6e6c685-a5ee-4392-961f-07d4e6a4958e/generation_profiles_png_1775114378479.png)

### Generate from Jira
1. Open the **AI Generation** modal (or click "Generate from Jira" in the test case form).
2. Enter a **Jira Ticket ID** or paste raw **Acceptance Criteria**.
3. Select a **Generation Profile** (which defines the tone and guidelines for the AI).
4. Review the proposed test cases. The AI will warn you if a similar test case already exists in your project.
5. Select the best proposals and import them directly into your folder of choice.

---

## 5. Interactive AI Chat

Beyond simple generation, Testsaurus offers an **Interactive AI Chat** that acts as your personal QA assistant.

### How to use the Chat
- **Ask anything**: "Which test cases cover the login flow?", "Explain the inheritance of background steps for Folder X", or "Suggest a regression test plan for the new payment feature."
- **Context Awareness**: The AI has access to your project's folder structure, test cases, and your **Product Knowledge** base.
- **Actionable Suggestions**: The AI can do more than just talk. It can:
    - **Propose Test Cases**: After a discussion, it can suggest new test cases which you can import with one click.
    - **Recommend Folders**: It can suggest where a new test should live based on existing patterns.
    - **Draft Test Runs**: Ask it to "Create a smoke test run for the auth module," and it will prepare a draft run for your review.

### Feedback
You can give a thumbs-up or thumbs-down to the AI's responses to help improve its future performance.

---

## 6. Executing Test Runs

Track your testing progress with integrated Test Runs.

![Test Runs](/Users/rizaqpratama/.gemini/antigravity/brain/e6e6c685-a5ee-4392-961f-07d4e6a4958e/test_runs_png_1775114303015.png)

### Creating a Run
1. Go to **Test Runs** and click **New Run**.
2. Select the test cases or folders you want to include.
3. Assign a name and environment to the run.

### Executing Steps

![Test Run Detail](/Users/rizaqpratama/.gemini/antigravity/brain/e6e6c685-a5ee-4392-961f-07d4e6a4958e/test_run_detail_png_1775114325339.png)

- **Step-by-Step Status**: Mark individual steps as *Passed*, *Failed*, or *Skipped*.
- **Notes & Artifacts**: Add execution notes or upload screenshots/logs for specific steps or the entire run.
- **Inherited Context**: The background steps from parent folders are clearly displayed so you know exactly how to set up the test.
- **Jira Integration**: Once finished, click **Post to Jira** to automatically update the linked ticket with the execution results.

---

## 7. Product Knowledge (RAG)

The **Product Knowledge** section allows you to build a local knowledge base that the AI uses to generate better, more context-aware test cases.

![Product Knowledge](/Users/rizaqpratama/.gemini/antigravity/brain/e6e6c685-a5ee-4392-961f-07d4e6a4958e/product_knowledge_png_1775114402414.png)

- **Uploads**: Add text snippets or upload PDF/Markdown files.
- **Confluence Sync**: Connect to your Confluence space to automatically ingest product requirements.
- **Hybrid Search**: Use the global search to find relevant knowledge chunks using both keyword and semantic (vector) search.

---

## 8. Global Search & Navigation

- **Command Palette (Cmd + K)**: Quickly find any test case or folder by title, ID, or content from anywhere in the app.
- **Project Tree**: Use the sidebar to navigate your folder structure. It supports collapsing and expanding for deep hierarchies.

---

## 9. Administration

### Project Members & Roles

![Members](/Users/rizaqpratama/.gemini/antigravity/brain/e6e6c685-a5ee-4392-961f-07d4e6a4958e/members_png_1775114438846.png)

(For SuperAdmins and Project Leads)
- **Manage Members**: Invite team members and assign them roles (e.g., Viewer, Editor, Lead).
- **Scopes**: Control fine-grained permissions like `WRITE_TEST_CASES` or `EXECUTE_RUNS`.

---

## 10. Support & Troubleshooting

### Common Questions
- **Why can't I see the "Post to Jira" button?**
    Ensure the project has a linked Jira ticket and that you have the `EXECUTE_RUNS` scope.
- **Why is the AI not generating good test cases?**
    Try updating your **Generation Profile** with more specific guidelines or adding more context to your **Product Knowledge** base.
- **How do I recover a deleted test case?**
    Check the **Audit Log** to see who deleted it and when. Contact your SuperAdmin for data recovery options.

### Need Help?
For technical support or feature requests, please contact your internal QA Platform team.
