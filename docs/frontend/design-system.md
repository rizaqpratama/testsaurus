# Testsaurus Frontend Design System

> **AI-CONTEXT:** This is the authoritative style and component specification for the Testsaurus Next.js frontend. Follow every rule here when generating or modifying frontend code. Rules use **MUST**/**MUST NOT** for requirements, **PREFER** for strong preferences, and **MAY** for options.

---

## 1. Toolchain

| Tool | Usage |
|---|---|
| **Tailwind CSS 3.4** | Primary styling — utility classes only |
| **CVA** (`class-variance-authority`) | Variant logic for UI components |
| **`cn()`** from `@/lib/utils` | Class merging (`clsx` + `tailwind-merge`) |
| **Radix UI** (`radix-ui` package) | Headless component primitives |
| **`lucide-react`** | All icons |
| **Geist** (via `next/font/google`) | Application font (`--font-sans`) |

- MUST NOT use CSS modules, styled-components, or Sass.
- Inline `style={}` is allowed **only** for dynamic runtime values (e.g., tag colors computed at runtime).
- MUST NOT import `@radix-ui/react-*` sub-packages — use the unified `radix-ui` package.
- `cn()` exists in both `@/lib/cn` and `@/lib/utils` (identical). PREFER `@/lib/utils` for new code.

---

## 2. Color Tokens

All colors MUST use semantic CSS variable tokens, not raw Tailwind color literals. The tokens are defined in `frontend/src/app/globals.css` and automatically switch between light and dark mode.

### Semantic Tokens (canonical — use these)

| Tailwind class | Use for |
|---|---|
| `bg-background` / `text-foreground` | Page background, primary body text |
| `bg-primary` / `text-primary-foreground` | Primary action buttons, key UI elements |
| `bg-secondary` / `text-secondary-foreground` | Secondary buttons, subtle containers |
| `bg-muted` / `text-muted-foreground` | Disabled backgrounds, placeholders, captions, helper text |
| `bg-accent` / `text-accent-foreground` | Hover states, active row highlights |
| `text-destructive` / `bg-destructive` | Delete actions, errors, critical alerts |
| `border-border` | All dividers, container borders |
| `border-input` / `bg-input` | Form field borders and backgrounds |
| `ring-ring` | Focus rings |
| `bg-card` / `text-card-foreground` | Card/panel surfaces |
| `bg-popover` / `text-popover-foreground` | Dropdown menus, tooltips |

### Brand Palette (accents only)

`brand-50` through `brand-800` (purple/indigo: `brand-500 = #6366f1`). Use for brand highlights, active nav indicators, and link colors — not for general UI.

### Rules

- MUST NOT use raw gray literals (`text-gray-*`, `bg-gray-*`, `border-gray-*`) in new code.
- Existing raw-gray usage in `MetadataEditor`, `TestCaseForm`, `EmptyState`, `TagSelector`, `InputField`, `Spinner`, `ConfirmDialog` is legacy — migrate to semantic tokens when touching those files.
- **Exception allowed:** `ColorBadge` uses `style={{ backgroundColor: color + '20', color }}` for dynamic tag colors. This is intentional.

### Opacity Modifiers

Tailwind opacity modifiers work with all semantic tokens:
```tsx
className="bg-destructive/10 border border-destructive/30 text-destructive"  // error banner
className="bg-muted/50"                                                        // subtle bg
```

---

## 3. Typography Scale

| Class | Size | Use |
|---|---|---|
| `text-xs` | 12px | Badge text, form hints, metadata, captions, table sub-labels |
| `text-sm` | 14px | Body text, input values, list items, button labels, dialog descriptions |
| `text-base` | 16px | Dialog titles (`DialogTitle` renders `text-base`), section headings within a panel |
| `text-lg` | 18px | Page-level H1 headings only |
| `text-xl+` | 20px+ | Not used in application UI. Avoid. |

Font weight conventions:
- `font-medium` — most UI elements (buttons, badges, form labels)
- `font-semibold` — table column headers, small section labels
- `font-normal` — body paragraphs, list item text

The monospace stack (`JetBrains Mono, Fira Code, Cascadia Code`) applies **only** inside `.cm-scroller` (the GherkinEditor). MUST NOT use `font-mono` for application UI elements.

---

## 4. Spacing and Sizing

### Border Radius

| Class | Use |
|---|---|
| `rounded-lg` | Standard containers, cards, larger surfaces |
| `rounded-md` | Default buttons, inputs, selects, standard controls |
| `rounded-sm` | Small buttons and compact controls |
| `rounded-xl` | Dialog content (`DialogContent` uses this) |
| `rounded-full` | Tags, badges, chips, avatar indicators |

### Control Heights

| Class | Height | Use |
|---|---|---|
| `h-8` | 32px | Default input, select trigger, default button |
| `h-7` | 28px | `size="sm"` button, small SelectTrigger |
| `h-6` | 24px | `size="xs"` button |
| `h-9` | 36px | `size="lg"` button |

### Gap and Padding Rhythm

- Within a form field group (label + input + error): `gap-1`
- Between form fields: `gap-4`
- Between form sections: `gap-6`
- Page content padding: `p-4` to `p-6`
- Dialog padding: `p-4` (set by `DialogContent`)
- Footer action gap: `gap-2`

---

## 5. Component Library Reference

All UI components live in `frontend/src/components/ui/`.

### Button

```tsx
import Button from '@/components/ui/Button';
// or: import { Button } from '@/components/ui/Button';

// variants: 'default' | 'outline' | 'secondary' | 'subtle' | 'ghost' | 'destructive' | 'link'
// sizes:    'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg'

<Button>Save</Button>
<Button variant="outline" size="sm">Cancel</Button>
<Button variant="destructive" size="sm">Delete</Button>
<Button variant="subtle" size="sm">Close all</Button>
<Button variant="ghost" size="icon"><TrashIcon /></Button>

// Navigation — use asChild + Link, never onClick={() => router.push(...)}
<Button asChild><Link href="/path">Go somewhere</Link></Button>

// Loading state
<Button disabled={loading}>
  {loading ? <><Spinner className="w-4 h-4" /> Saving...</> : 'Save'}
</Button>
```

Icons inside `Button` auto-size to `size-4` (16px). Explicit size classes override this.

### Input / InputField

```tsx
import { Input } from '@/components/ui/Input';     // bare input element
import InputField from '@/components/ui/Input';    // input + label + optional error

// Bare Input — use when label is managed externally
<Input value={val} onChange={...} placeholder="Search..." />

// InputField — use in forms (label + error compound)
<InputField
  label="Test case title"
  error={errors.title}
  value={title}
  onChange={(e) => setTitle(e.target.value)}
  placeholder="Enter title..."
/>
```

### Badge / ColorBadge

```tsx
import { Badge } from '@/components/ui/Badge';      // named: semantic badge
import ColorBadge from '@/components/ui/Badge';     // default: dynamic color badge for tags

// variants: 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | 'link'
<Badge variant="secondary">Draft</Badge>
<Badge variant="destructive">Deprecated</Badge>
<Badge variant="outline">Low</Badge>

// Use ColorBadge for tag display (dynamic color from tag.color hex)
<ColorBadge label={tag.name} color={tag.color} />
// ColorBadge falls back to <Badge> if no color provided
```

### Modal

```tsx
import Modal from '@/components/ui/Modal';

// sizes: 'sm' (max-w-sm) | 'md' (default, max-w-lg) | 'lg' (max-w-3xl)
// Max height: 90vh with overflow-y-auto
<Modal open={open} onClose={onClose} title="Create Folder" size="md">
  <FolderForm onSuccess={onClose} onCancel={onClose} />
</Modal>
```

Use `Modal` for simple titled dialogs. It automatically renders `DialogTitle` and a close button.

### Dialog (compound — advanced use)

```tsx
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogFooter, DialogClose,
  DialogTrigger, DialogOverlay, DialogPortal,
} from '@/components/ui/Dialog';

// DialogContent props:
//   showCloseButton?: boolean  (default: true)
// DialogFooter props:
//   showCloseButton?: boolean  (default: false)

<Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
  <DialogContent className="sm:max-w-lg" showCloseButton={false}>
    <DialogHeader>
      <DialogTitle>Multi-step title</DialogTitle>
      <DialogDescription>Optional description text</DialogDescription>
    </DialogHeader>
    {/* step content */}
    <DialogFooter showCloseButton={false}>
      <Button variant="secondary" size="sm" onClick={onBack}>Back</Button>
      <Button onClick={onNext}>Next</Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
```

Use raw `Dialog` only when you need per-step footer control or `showCloseButton={false}`. Otherwise use `Modal`.

### ConfirmDialog

```tsx
import ConfirmDialog from '@/components/ui/ConfirmDialog';

// confirmVariant: 'destructive' (default) | 'default' | 'secondary'
// confirmLabel default: 'Delete'
<ConfirmDialog
  open={confirmOpen}
  title="Delete test case?"
  description="This action cannot be undone."
  confirmLabel="Delete"
  confirmVariant="destructive"
  loading={loading}
  onConfirm={handleDelete}
  onCancel={() => setConfirmOpen(false)}
/>
```

MUST use `ConfirmDialog` for all destructive confirmations. MUST NOT build ad-hoc confirm UI.

### Select / NativeSelect

```tsx
import {
  Select, SelectTrigger, SelectValue, SelectContent,
  SelectItem, SelectLabel, SelectGroup, SelectSeparator,
} from '@/components/ui/Select';
import NativeSelect from '@/components/ui/Select';

// Radix compound — for custom-styled dropdowns
<Select value={val} onValueChange={setVal}>
  <SelectTrigger size="sm">
    <SelectValue placeholder="Select status" />
  </SelectTrigger>
  <SelectContent>
    <SelectItem value="draft">Draft</SelectItem>
    <SelectItem value="active">Active</SelectItem>
  </SelectContent>
</Select>

// NativeSelect — for simple forms preferring native behavior
<NativeSelect value={val} onChange={(e) => setVal(e.target.value)}>
  <option value="draft">Draft</option>
  <option value="active">Active</option>
</NativeSelect>
```

### Spinner

```tsx
import Spinner from '@/components/ui/Spinner';

// Default: h-5 w-5, text-gray-600 (legacy color — override with className)
<Spinner />                          // 20px default
<Spinner className="w-4 h-4" />     // 16px inline with button
<Spinner className="w-6 h-6" />     // 24px full-page loader
```

MUST use `Spinner` for loading indicators. MUST NOT create custom SVG spinners.

### EmptyState

```tsx
import EmptyState from '@/components/ui/EmptyState';

<EmptyState
  title="No test cases yet"
  description="Create your first test case to get started."
  action={
    <Button size="sm" onClick={() => openModal('create-test-case')}>
      New Test Case
    </Button>
  }
/>
```

MUST use `EmptyState` for all zero-result states. MUST NOT show bare text or an empty container.

### TagSelector

```tsx
import TagSelector from '@/components/ui/TagSelector';

<TagSelector
  allTags={projectTags}          // Tag[]
  selectedIds={selectedTagIds}   // number[]
  onSelect={(tag) => ...}        // add tag
  onDeselect={(tagId) => ...}    // remove tag
  onCreate={(name) => ...}       // create new tag
/>
```

### Label / Separator

```tsx
import { Label } from '@/components/ui/Label';
import { Separator } from '@/components/ui/Separator';

<Label htmlFor="title">Title</Label>
<Separator />                          // horizontal (default)
<Separator orientation="vertical" />  // vertical
```

---

## 6. Component Usage Decision Rules

| Situation | Use |
|---|---|
| Simple titled dialog (form, info) | `Modal` |
| Multi-step dialog / custom footer | Raw `Dialog` compound |
| Destructive confirmation | `ConfirmDialog` — always |
| Form field with label + validation | `InputField` |
| Standalone input (label external) | `Input` |
| Tag display | `ColorBadge` |
| Status/priority display | `Badge` with semantic variant |
| Zero-result list | `EmptyState` — always |
| Loading indicator | `Spinner` |
| Navigation button | `Button asChild` + `<Link>` |
| Dropdown with custom styling | Radix `Select` compound |
| Simple form dropdown | `NativeSelect` |

---

## 7. Form Pattern

Canonical form component structure (reference: `TestCaseForm.tsx`, `FolderForm.tsx`):

```tsx
'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import InputField from '@/components/ui/Input';
import Spinner from '@/components/ui/Spinner';
import { xyzApi } from '@/lib/api/xyz';
import type { Xyz } from '@/types';

interface XyzFormProps {
  projectId: number;
  item?: Xyz;          // undefined = create mode, defined = edit mode
  onSuccess: (result: Xyz) => void;
  onCancel: () => void;
}

export default function XyzForm({ projectId, item, onSuccess, onCancel }: XyzFormProps) {
  const [name, setName] = useState(item?.name ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // 1. Validate BEFORE setLoading
    if (!name.trim()) return setError('Name is required');
    // 2. Start loading, clear stale error
    setLoading(true);
    setError('');
    try {
      const res = item
        ? await xyzApi.update(item.id, { name })
        : await xyzApi.create(projectId, { name });
      onSuccess(res.data);
    } catch (err: any) {
      setError(err.message || 'Failed to save');
    } finally {
      setLoading(false); // ALWAYS in finally
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <div className="bg-destructive/10 border border-destructive/30 text-destructive text-sm px-4 py-3 rounded-md">
          {error}
        </div>
      )}
      <InputField
        label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Enter name..."
        autoFocus
      />
      <div className="flex justify-end gap-2 pt-2 border-t border-border">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={loading}>
          Cancel
        </Button>
        <Button type="submit" disabled={loading}>
          {loading ? <><Spinner className="w-4 h-4" /> Saving...</> : item ? 'Update' : 'Create'}
        </Button>
      </div>
    </form>
  );
}
```

### Form Rules

- MUST validate before calling `setLoading(true)`.
- MUST call `setLoading(false)` in `finally` — never in try or catch alone.
- MUST clear stale error (`setError('')`) before the try block on re-submit.
- MUST use `err: any` in catch — backend errors surface via `ApiError` with `.message`.
- Error banner MUST use `bg-destructive/10 border border-destructive/30 text-destructive`. MUST NOT use `bg-red-50 text-red-700`.
- Cancel button: `variant="secondary" size="sm"`.
- Submit button: default variant, shows inline `<Spinner className="w-4 h-4" />` + label text during loading.
- Footer: `flex justify-end gap-2 pt-2 border-t border-border`.
- MUST NOT use `window.alert()` or `window.confirm()` for any user feedback.

---

## 8. Loading State Patterns

```tsx
// Full-page loading (while fetching page data)
<div className="flex items-center justify-center py-16">
  <Spinner className="w-6 h-6" />
</div>

// Skeleton placeholder (for list items loading)
<div className="animate-pulse bg-muted rounded-md h-8 w-full" />
<div className="animate-pulse bg-muted rounded-md h-4 w-2/3 mt-2" />

// Inline button loading
<Button disabled={loading}>
  {loading ? <><Spinner className="w-4 h-4" /> Loading...</> : 'Action'}
</Button>

// GherkinEditor lazy load placeholder (required with dynamic import)
dynamic(() => import('@/components/editor/GherkinEditor'), {
  ssr: false,
  loading: () => <div className="h-96 bg-muted rounded-md animate-pulse" />,
})
```

---

## 9. Error State Pattern

```tsx
// Page-level data fetch error (render inline, not modal)
if (fetchError) {
  return (
    <div className="text-sm text-destructive px-4 py-3 rounded-md bg-destructive/10 border border-destructive/30">
      {fetchError}
    </div>
  );
}

// Form-level error — see Section 7 (error banner above form fields)
```

---

## 10. Empty State Pattern

```tsx
// Always use EmptyState component — never bare text or empty div
<EmptyState
  title="No folders yet"
  description="Organize your test cases by creating a folder."
  action={
    canWrite && (
      <Button size="sm" onClick={() => openModal('create-folder', { projectId })}>
        New Folder
      </Button>
    )
  }
/>
```

---

## 11. Modal Pattern (Global Modal System)

All modals MUST go through the centralized modal system.

### Adding a New Modal

**Step 1** — Add the modal type to `activeModal` union in `frontend/src/store/index.ts`:
```ts
activeModal: 'create-project' | 'edit-folder' | 'your-new-modal' | null;
```

**Step 2** — Add the render case to `frontend/src/app/GlobalModals.tsx`:
```tsx
<Modal open={activeModal === 'your-new-modal'} onClose={closeModal} title="Your Modal">
  {activeModal === 'your-new-modal' && (
    <YourForm
      projectId={(modalPayload as { projectId: number }).projectId}
      onSuccess={() => { closeModal(); router.refresh(); }}
      onCancel={closeModal}
    />
  )}
</Modal>
```

**Step 3** — Trigger from any component:
```tsx
const { openModal } = useAppStore();
openModal('your-new-modal', { projectId: 42 });
```

### Rules

- MUST guard modal content with `activeModal === 'x' &&` — prevents stale renders after close animation.
- MUST cast `modalPayload` with `as { ... }` — it is typed `unknown` in the store.
- MUST NOT create modals via local state + conditional render outside `GlobalModals.tsx`.

---

## 12. Multi-Step Modal Pattern

Reference implementation: `frontend/src/components/ai/GenerateFromJiraModal.tsx`

```tsx
'use client';

type Step = 'source' | 'review' | 'done';   // string union, NOT enum

export default function MultiStepModal({ open, onClose }: Props) {
  const [step, setStep] = useState<Step>('source');
  // Accumulate all state at top level — do NOT lift state per step
  const [sourceData, setSourceData] = useState<SourceData | null>(null);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-2xl" showCloseButton>
        <DialogHeader>
          <DialogTitle>Generate Test Cases</DialogTitle>
        </DialogHeader>

        {step === 'source' && (
          <SourcePanel onComplete={(data) => { setSourceData(data); setStep('review'); }} />
        )}
        {step === 'review' && sourceData && (
          <ReviewPanel data={sourceData} onConfirm={...} onBack={() => setStep('source')} />
        )}
        {step === 'done' && (
          <DonePanel onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}
```

- MUST use `type Step = '...' | '...'` (string union, not enum).
- MUST use raw `Dialog` compound (not `Modal`) to control footer per step independently.
- MUST accumulate state at the top-level component and pass data down via callbacks.
- Step panels are render-gated (`{step === 'x' && <Panel />}`) — not unmounted/remounted.

---

## 13. State Management Rules

| State type | Where |
|---|---|
| Component-local (form fields, toggle, local loading) | `useState` |
| Cross-component / global | `useAppStore()` from `@/store` |

- MUST NOT create new Zustand stores — all global state goes into the single store.
- `refreshProjects()` — call after project mutations (increments `projectsVersion` to trigger project list re-fetch).
- `router.refresh()` — call after any mutation that affects Next.js server component data.
- `openTab({ title, path, projectId, type })` — for pages that open in the tab bar.
- `openSplitView(testCaseId)` / `closeSplitView()` — only for test case detail preview panel.

**Persisted across page reload:** `activeProjectId`, `sidebarCollapsed`, `tabs`, `activeTabId`.
**Not persisted (reset on reload):** `currentUser`, `userReady`, `currentProjectScopes`, `activeModal`, `modalPayload`, `splitView`.

---

## 14. API Client Rules

```tsx
// CORRECT — import from domain file
import { testCasesApi } from '@/lib/api/test-cases';
const res = await testCasesApi.get(id);     // ApiResponse<TestCase>
const item = res.data;                       // unwrap once with .data

// WRONG — do not import api directly in components
import { api } from '@/lib/api/client';     // only for domain file authors
```

### Creating a New Domain API File

```ts
// frontend/src/lib/api/widgets.ts
import { api } from './client';
import type { ApiResponse, PaginatedResponse } from '@/types';
import type { Widget } from '@/types';

export const widgetsApi = {
  list: (projectId: number) =>
    api.get<PaginatedResponse<Widget>>(`/projects/${projectId}/widgets`),
  get: (id: number) =>
    api.get<ApiResponse<Widget>>(`/widgets/${id}`),
  create: (projectId: number, data: { name: string }) =>
    api.post<ApiResponse<Widget>>(`/projects/${projectId}/widgets`, data),
  update: (id: number, data: Partial<{ name: string }>) =>
    api.patch<ApiResponse<Widget>>(`/widgets/${id}`, data),
  delete: (id: number) =>
    api.delete<void>(`/widgets/${id}`),
};
```

### Rules

- MUST export a single `const xyzApi = {}` object per domain file.
- MUST use `ApiResponse<T>` for single-entity responses, `PaginatedResponse<T>` for list responses.
- MUST unwrap with `.data` once — MUST NOT do `.data.data`.
- `api.delete` returns `void` — MUST NOT access `.data` on delete results.
- MUST NOT add try/catch inside domain API files — let errors propagate to the component.
- Backend API base: `/api/v1` (configured in client, do not include in paths).

---

## 15. File and Naming Conventions

| Item | Convention | Example |
|---|---|---|
| Component file | PascalCase | `TestCaseList.tsx` |
| Hook file | camelCase, `use` prefix | `useProjectScope.ts` |
| API domain file | kebab-case | `test-cases.ts` |
| Utility file | camelCase | `gherkin.ts` |
| All imports | `@/` alias | `import Button from '@/components/ui/Button'` |
| Type imports | `import type { X }` | `import type { TestCase } from '@/types'` |
| Component export | Default | `export default function TestCaseList` |
| Props interface | Above function, `XxxProps` | `interface TestCaseListProps {}` |

- MUST import shared types from `@/types` (re-exports `@testsaurus/shared`). MUST NOT import from `@testsaurus/shared` directly.
- MUST NOT use `@radix-ui/react-*` sub-packages — use `radix-ui`.

---

## 16. Dark Mode Rules

Dark mode is class-based (`darkMode: 'class'` in Tailwind config). The `.dark` class on `<html>` switches all CSS variable values.

- **Semantic tokens automatically handle dark mode** — `bg-background`, `text-foreground`, `border-border`, etc. flip to dark values without any `dark:` prefix.
- Use `dark:` prefix only when using non-semantic values or for specific overrides.
- MUST NOT remove the inline `<script>` in `frontend/src/app/layout.tsx` — it reads `localStorage['theme']` before first paint to prevent flash of wrong theme.
- Dark mode toggle writes to `localStorage['theme']` and adds/removes `.dark` class on `<html>`.

```tsx
// Semantic tokens — dark mode handled automatically (PREFERRED)
className="bg-background text-foreground border-border"

// Manual dark: overrides — only when semantic tokens don't apply
className="text-gray-700 dark:text-gray-300"  // legacy pattern, migrate to text-foreground
```

---

## 17. SSR and Client Component Rules

- MUST add `'use client'` to any component using React hooks, browser APIs, or event handlers.
- MUST NOT add `'use client'` to page entry files in `app/` that perform server-side data fetching.
- `GherkinEditor` **MUST always** be imported with `dynamic(..., { ssr: false })`. CodeMirror does not support SSR. This is non-negotiable.
- Any component using `useSearchParams()` MUST be wrapped in `<Suspense>` at the call site.
- `app/layout.tsx` is a server component — it fetches Auth0 session and access token server-side.

```tsx
// GherkinEditor import pattern — always do this
import dynamic from 'next/dynamic';
const GherkinEditor = dynamic(() => import('@/components/editor/GherkinEditor'), {
  ssr: false,
  loading: () => <div className="h-96 bg-muted rounded-md animate-pulse" />,
});
```

---

## 18. Authorization and Scope Gates

```tsx
import { useHasScope } from '@/lib/useProjectScope';
import { Scope } from '@/lib/scopes';

// Inside a client component:
const canWrite = useHasScope(Scope.WRITE_TEST_CASES);
const canDelete = useHasScope(Scope.DELETE_TEST_CASES);

// Gate UI — hide if unauthorized
if (!canWrite) return null;

// Or conditionally render
{canDelete && (
  <Button variant="ghost" size="icon-sm" onClick={() => setConfirmOpen(true)}>
    <TrashIcon />
  </Button>
)}
```

### Rules

- MUST gate destructive actions and write actions behind `useHasScope`.
- MUST hide gated UI (`return null` or conditional render) — do NOT disable with a tooltip.
- `isSuperAdmin` bypasses all scope checks automatically inside `useHasScope`.
- MUST NOT call `useHasScope` in server components — it reads from Zustand client state.

Available scopes: `READ/WRITE/DELETE_TEST_CASES`, `READ/WRITE/DELETE_FOLDERS`, `READ/WRITE/DELETE/EXECUTE_TEST_RUNS`, `READ/WRITE/DELETE_TAGS`, `READ/WRITE/DELETE_EMBEDDED_SCENARIOS`.

---

## 19. Icon Usage

```tsx
import { TrashIcon, PlusIcon, ChevronDownIcon, XIcon } from 'lucide-react';

// Size via className
<TrashIcon className="size-4" />   // 16px (standard)
<PlusIcon className="size-5" />    // 20px (slightly larger)

// Inside Button — auto-sizes to size-4 via CVA base class
<Button variant="ghost" size="icon">
  <TrashIcon />   {/* no className needed — auto-sized */}
</Button>

// Explicit size override inside Button
<Button>
  <PlusIcon className="size-3.5" />  New Item
</Button>
```

- MUST use `lucide-react` for all icons.
- MUST NOT inline `<svg>` elements for standard icons in new code.
- Legacy inline SVGs in `Sidebar.tsx` and `EmptyState.tsx` are acceptable to leave as-is.

---

## 20. Anti-Patterns — What NOT to Do

1. **`@radix-ui/react-*` sub-packages** — import from `radix-ui` unified package only.
2. **Ad-hoc modals** — all modals must go through `GlobalModals.tsx` + Zustand `openModal`.
3. **`router.push()` in Button onClick** — use `Button asChild` + `<Link>` for navigation.
4. **Double-unwrapping API responses** — `.data` once only. Never `.data.data`.
5. **`localStorage` for app state** — only allowed for dark mode theme preference (`'theme'` key).
6. **`window.alert()` / `window.confirm()`** — use `ConfirmDialog` for confirmations, error banners for errors.
7. **`any`-typed props** — all props interfaces must be fully typed.
8. **Importing from `@testsaurus/shared` directly** — always use `@/types`.
9. **Raw gray literals in new code** — `text-gray-*`, `bg-gray-*`, `border-gray-*` are legacy.
10. **`'use client'` on server page entry points** — breaks server-side data fetching.
11. **New Zustand stores** — all global state goes in the single store in `store/index.ts`.
12. **Custom SVG spinners** — use `<Spinner />` from `@/components/ui/Spinner`.
13. **`try/catch` inside API domain files** — errors must propagate to the component.
14. **Bare empty states** — always use `<EmptyState />` for zero-result lists.
