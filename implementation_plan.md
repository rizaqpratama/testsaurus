# Task
Bring `/projects/[projectId]/settings/plans-workflows` into alignment with `DESIGN.md` and the UI guideline audit.

## Current State
- The page is rendered by `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx`.
- The outer project settings shell already follows the refreshed settings design language.
- The inner plans/workflows editor still has several inconsistencies:
  - destructive delete actions happen immediately without confirmation
  - editable controls use ad hoc input sizing/styling instead of the canonical `text-input` treatment
  - most inputs remove the outline without a clear focus-visible replacement
  - async error/success feedback is visual only, without `aria-live`
  - section headings drift from the display typography used elsewhere in project settings
  - loading copy uses `...` instead of `…`

## Objective
- Preserve the existing functionality of the plans/workflows settings screen.
- Normalize the UI to the repo’s design tokens, typography, spacing, and interaction patterns.
- Fix the guideline-level issues surfaced in the audit without broadening scope into unrelated refactors.

## Execution Plan
1. Normalize structure and typography
   - Update the GitHub and Bamboo section headings to match the display typography pattern already used by the page shell and top section card.
   - Keep body copy on the existing design tokens for supporting descriptions.
   - Fix loading copy to use the canonical ellipsis character.

2. Normalize form controls to the design system
   - Replace the ad hoc 40px editor input styling with the canonical settings/form input treatment based on `DESIGN.md`:
     - 44px height where appropriate
     - body text token sizing
     - consistent radius, border, and surface tokens
   - Add proper `focus-visible` treatment to select and text inputs instead of `outline-none` without replacement.
   - Keep the compact row layout, but make the controls visually consistent with the rest of project settings.

3. Fix interaction and feedback behavior
   - Add confirmation dialogs for deleting workflows and Bamboo plans using the shared frontend dialog pattern already used elsewhere in the repo.
   - Add `aria-live="polite"` to async status feedback so create/update/delete responses are announced.
   - Preserve existing inline validation/error behavior while improving the feedback container semantics.

4. Add or update tests first
   - Extend or add targeted tests for `ProjectPlansAndWorkflowsSettings`.
   - Cover:
     - delete confirmation flow for workflow and Bamboo plan removal
     - presence of updated feedback semantics where practical
     - any interaction changes introduced by the dialog-based delete flow

## Scope
- Modify `frontend/src/components/projects/ProjectPlansAndWorkflowsSettings.tsx`
- Modify or add the corresponding frontend test file for that component

## Validation
- Run the targeted frontend test file for `ProjectPlansAndWorkflowsSettings`.

## Notes / Assumptions
- This is a UI/design-system hardening task only; API contracts and backend behavior remain unchanged.
- The preferred delete interaction is the same shared confirmation-dialog approach already adopted in other frontend settings/admin screens.

## RequestFeedback
true
