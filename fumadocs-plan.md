## Task
Add Fumadocs as a new workspace (`fumadocs/`) to the Testsaurus monorepo, alongside the existing Docusaurus `docs-site/` workspace.

## Current State
- The monorepo uses npm workspaces + Turbo.
- Existing `docs-site/` uses Docusaurus v3 with React 18.
- Frontend uses Next.js 15 + React 19.
- Root `package.json` workspaces: `backend`, `frontend`, `shared`, `docs-site`, `mcp-server`.
- `turbo.json` inputs include `docs-site/**` but no new workspace yet.
- Node.js >= 24 is required (compatible with Fumadocs minimum of Node.js 22).

## Implementation Plan

### 1. Create `fumadocs/` workspace scaffold
**New files to add:**
- `fumadocs/package.json` — workspace manifest with Next.js 15, React 19, Fumadocs packages.
- `fumadocs/tsconfig.json` — TypeScript config aligned with the frontend's setup.
- `fumadocs/next.config.ts` — Next.js config with `createMDX` from `fumadocs-mdx/next`.
- `fumadocs/.gitignore` — standard Next.js + Fumadocs ignores.

### 2. Set up Fumadocs Core + MDX content source
**New files to add:**
- `fumadocs/source.config.ts` — define `docs` collection with `defineDocs({ dir: 'content/docs' })`.
- `fumadocs/lib/source.ts` — loader setup: `import { docs } from 'collections/server'` + `loader({ baseUrl: '/docs', source: docs.toFumadocsSource() })`.
- `fumadocs/tsconfig.json` paths alias: `"collections/*": ["./.source/*"]`.

### 3. Create app shell and routing
**New files to add:**
- `fumadocs/app/layout.tsx` — root layout with `RootProvider` from `fumadocs-ui`.
- `fumadocs/app/page.tsx` — landing page (redirects or renders a welcome page).
- `fumadocs/app/docs/[[...slug]]/page.tsx` — catch-all docs route using `source.getPage()` and `source.getPages()`.
- `fumadocs/app/docs/layout.tsx` — docs layout using `DocsLayout` from `fumadocs-ui`.
- `fumadocs/app/global.css` — global styles importing `fumadocs-ui` CSS.
- `fumadocs/content/docs/index.mdx` — sample hello-world page.
- `fumadocs/content/docs/meta.json` — root nav metadata.

### 4. Wire into monorepo build system
**Files to modify:**
- `package.json` — add `fumadocs` to `workspaces` array; add scripts `dev:fumadocs`, `build:fumadocs`.
- `turbo.json` — add `fumadocs/**` to `build` and `dev` task inputs.

### 5. Docker (optional — out of scope for now)
The existing `docker-compose.yml` serves `docs-site` on a port. Fumadocs will be available via `npm run dev:fumadocs` and can be added to compose later if desired.

## Packages to Install
- `fumadocs-core`
- `fumadocs-ui`
- `fumadocs-mdx`
- `next` (aligned with frontend ^15.5.0)
- `react`, `react-dom` (aligned with frontend ^19.0.0)
- `typescript`, `@types/react`, `@types/react-dom`, `@types/mdx`
- `tailwindcss`, `postcss`, `autoprefixer` (Fumadocs UI depends on Tailwind)

## Notes / Trade-offs / Open Questions
- **React 19 compatibility**: Fumadocs UI officially targets React 18, but Next.js 15 supports React 19. We will use React 19 to stay consistent with the frontend workspace. If runtime issues surface, we can downgrade to React 18 within the `fumadocs/` workspace only.
- **Port**: Suggest `3006` for `fumadocs` dev server to avoid collision with frontend (`3000`) and docs-site (`3005`).
- **Content**: Starting with a single sample page. Migrating existing Docusaurus content is out of scope for this plan.
- **ESM-only**: `fumadocs-mdx` is ESM-only. `next.config.ts` will use ESM syntax.

## RequestFeedback
Please confirm the plan above, especially:
1. Should we proceed with React 19 in the new workspace, or pin React 18 for Fumadocs compatibility?
2. Is port `3006` acceptable for local dev?
3. Should we include the new workspace in `docker-compose.yml` now or defer?

true
