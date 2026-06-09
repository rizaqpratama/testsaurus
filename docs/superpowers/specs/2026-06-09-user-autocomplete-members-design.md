# User Autocomplete Dropdown for Members Page

## Summary

Replace the native `<select>` user picker on the project members page with a searchable autocomplete dropdown, following the existing `FolderSelector` pattern.

## Problem

The current `<select>` at `ProjectMembersSettings.tsx:244-253` shows all available users in a plain dropdown with no search/filter. For projects with many users, finding the right person requires scrolling through the entire list.

## Solution

Replace the `<select>` with an inline `UserSelect` component that:

- Shows a text input displaying the selected user's name and email
- Opens a dropdown on click with a search input at the top
- Filters `availableUsers` by name or email (case-insensitive `includes`)
- Selects a user on click, closes the dropdown
- Closes on click-outside or Escape
- Auto-focuses the search input when opened
- Placeholder: `"Search users…"` when nothing selected

## Changes

### `frontend/src/components/projects/ProjectMembersSettings.tsx`

1. Add `UserSelect` inline component (above the main export) modeled on `FolderSelector`
   - Props: `users: AppUser[]`, `selectedId: number | ''`, `onSelect: (id: number | '') => void`
   - State: `open`, `query`, refs for input and container
   - Dropdown items show `user.name` in primary text, `user.email` as secondary muted text

2. Replace `<select>` (lines 244-253) with `<UserSelect>` usage:
   ```tsx
   <UserSelect
     users={availableUsers}
     selectedId={addUserId}
     onSelect={setAddUserId}
   />
   ```

### No changes to

- API calls or endpoints
- State management (`addUserId`, `addRoleIds`, etc.)
- Role selection (`RoleMultiSelect`)
- Add/remove/edit member logic
- Members table

## Verification

- `npm run typecheck` passes
- Open `/projects/3/members`, verify the dropdown opens, filters by typing, selects a user, and closes on outside click
- Verify existing members are excluded from the dropdown
- Verify "Add Member" still works end-to-end
