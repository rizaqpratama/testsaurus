## Implementation Plan: AI Graph Viewer Backend Endpoints

RequestFeedback: true

### Goal
Add project-scoped backend endpoints that expose graph visualization outputs (Mermaid text, PNG image, and metadata) for frontend graph viewer integration.

### Scope in this change
1. Add a new backend module at `backend/src/ai-graph/` with:
- `ai-graph.module.ts`
- `ai-graph.controller.ts`
- `ai-graph.service.ts`
- DTOs for validated path/query params

2. Add project-scoped routes:
- `GET /api/v1/projects/:projectId/ai-graph/:graphId/mermaid`
- `GET /api/v1/projects/:projectId/ai-graph/:graphId/meta`
- `GET /api/v1/projects/:projectId/ai-graph/:graphId/image`

3. Enforce auth and RBAC using existing scope system:
- introduce new scope `READ_AI_GRAPHS`
- protect endpoints with `@RequireScope(Scope.READ_AI_GRAPHS)`

4. Implement service behavior with a provider abstraction:
- support an initial mock/static provider (safe bootstrap)
- return consistent payload shape for Mermaid and meta
- return PNG bytes for image endpoint with proper `Content-Type`

5. Register module in `app.module.ts` and keep behavior aligned with global response envelope where applicable.

### Design choices
- Start with a deterministic in-process stub provider so API contracts can be integrated immediately without blocking on LangGraph runtime wiring.
- Keep a clear seam in service for later swap to JS LangGraph or Python microservice-backed renderer.
- Use project route shape already used across backend (`projects/:projectId/...`) so existing ProjectScopeGuard resolution works.

### Validation steps
1. Type-check backend workspace.
2. Verify route handlers compile and return expected content types.
3. Smoke-check with curl:
- Mermaid returns JSON envelope.
- Meta returns JSON envelope.
- Image returns `image/png` bytes.

### Out of scope
- Real LangGraph execution/runtime integration.
- Caching/persistence layer for rendered graphs.
- Frontend viewer implementation.
