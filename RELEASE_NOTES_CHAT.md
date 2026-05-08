# 🚀 Testsaurus Release Notes — Share to GChat

---

**New version just landed on http://testsaurus.qa.tech.nv**  
*Merge: dev → master (PR #33)*

Hey team — fresh release is live. Here's what's new:

---

### 🤖 AI & LLM (Biggest change)
- Migrated AI chat + generation to **LangGraph** — more reliable orchestration, streaming responses, and iterative test case refinement
- AI now validates Gherkin syntax before returning proposals
- Prompt versioning + super-admin CRUD for prompt templates
- Folder context injection — AI knows your folder structure for smarter suggestions

### 🛠️ MCP Server (New)
- External AI agents can now connect to Testsaurus via MCP
- Supports creating/updating test cases from external tools
- API key auth built-in

### 🔐 Auth
- New **API key authentication** for machine-to-machine / service access

### 🎨 UI/UX
- Full design token migration — consistent colors, spacing, and typography across all pages
- Dark mode support throughout
- Search filters in the global search dialog
- Test case page layout improved (folder tree moved to secondary sidebar)
- Toast notifications added

### 🗄️ Backend
- **TypeORM migrations** are now in place (no more sync-on-startup surprises)
- **Project backup & restore** workflows with guardrails
- Rate limiting on AI endpoints
- Scheduler support for background jobs

### 🔧 DevEx & Stability
- Shared package build fixed
- Test suite repaired and expanded
- TypeScript errors cleaned up

---

**Try it out** — pull latest master and `npm run dev` as usual.  
Hit me up if anything looks off.

---

*Draft ready to copy-paste into GChat*
