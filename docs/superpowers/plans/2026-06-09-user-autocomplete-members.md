# User Autocomplete Dropdown — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the native `<select>` user picker with a searchable autocomplete dropdown on the project members page.

**Architecture:** Add an inline `UserSelect` component to `ProjectMembersSettings.tsx` modeled on the existing `FolderSelector` pattern. Replace the `<select>` element with `<UserSelect>`.

**Tech Stack:** React 19, Tailwind CSS, existing project design tokens.

---

### Task 1: Add UserSelect component and replace native select

**Files:**
- Modify: `frontend/src/components/projects/ProjectMembersSettings.tsx`

- [ ] **Step 1: Add UserSelect component above the main export**

Add the following component at the top of the file (after the existing `RoleMultiSelect` component, before `export default function ProjectMembersSettings`):

```tsx
function UserSelect({
  users,
  selectedId,
  onSelect,
}: {
  users: AppUser[];
  selectedId: number | '';
  onSelect: (id: number | '') => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedUser = users.find((u) => u.id === selectedId);
  const filtered = users.filter(
    (u) =>
      u.name.toLowerCase().includes(query.toLowerCase()) ||
      u.email.toLowerCase().includes(query.toLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <div
        className="flex items-center min-h-[34px] px-2 py-1.5 border border-[var(--border)] rounded-lg cursor-text bg-[var(--card)] focus-within:border-[var(--accent)] focus-within:shadow-[rgba(0,0,0,0.1)_0px_4px_12px]"
        onClick={() => setOpen(true)}
      >
        <span className="flex-1 text-sm text-[var(--foreground)] truncate">
          {selectedUser ? (
            <span>{selectedUser.name} <span className="text-[var(--muted-foreground)]">({selectedUser.email})</span></span>
          ) : (
            <span className="text-[var(--muted-foreground)]">Search users…</span>
          )}
        </span>
        <svg className="w-3 h-3 text-[var(--muted-foreground)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </div>

      {open && (
        <div className="absolute z-50 top-full left-0 mt-1 w-full max-h-56 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--popover)] shadow-[rgba(0,0,0,0.14)_0px_28px_70px,rgba(0,0,0,0.1)_0px_14px_32px]">
          <div className="p-1.5 border-b border-[var(--border)]">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search users…"
              className="w-full text-sm bg-transparent outline-none text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]"
            />
          </div>

          {filtered.map((user) => (
            <button
              key={user.id}
              type="button"
              onClick={() => { onSelect(user.id); setOpen(false); setQuery(''); }}
              className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[var(--surface-300)] ${
                selectedId === user.id ? 'bg-[var(--surface-300)]' : ''
              }`}
            >
              <div className="w-6 h-6 rounded-full bg-[var(--accent)]/20 text-[var(--accent)] flex items-center justify-center text-xs font-semibold shrink-0">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm text-[var(--foreground)] truncate">{user.name}</div>
                <div className="text-xs text-[var(--muted-foreground)] truncate">{user.email}</div>
              </div>
              {selectedId === user.id && (
                <svg className="w-4 h-4 text-[var(--accent)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>
          ))}

          {filtered.length === 0 && (
            <p className="px-3 py-2 text-sm text-[var(--muted-foreground)]">No users found</p>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Add `useRef` import**

The file currently imports `{ useEffect, useState }` from React. Add `useRef`:

```tsx
import { useEffect, useRef, useState } from 'react';
```

- [ ] **Step 3: Replace `<select>` with `<UserSelect>`**

Replace lines 244-253 (the `<select>` block):

```tsx
<select
  value={addUserId}
  onChange={(e) => setAddUserId(e.target.value ? Number(e.target.value) : '')}
  className="w-full text-sm border border-[var(--border)] rounded px-2 py-1.5 bg-[var(--card)] text-[var(--foreground)]"
>
  <option value="">Select user…</option>
  {availableUsers.map((u) => (
    <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
  ))}
</select>
```

With:

```tsx
<UserSelect
  users={availableUsers}
  selectedId={addUserId}
  onSelect={setAddUserId}
/>
```

- [ ] **Step 4: Run typecheck**

Run: `npm run typecheck`
Expected: PASS with no errors

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/projects/ProjectMembersSettings.tsx
git commit -m "feat: replace native select with searchable user autocomplete on members page"
```
