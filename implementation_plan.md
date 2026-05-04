# Implementation Plan

RequestFeedback = true

## Goal
Align `frontend/src/app/globals.css` with `DESIGN.md` by adding missing design tokens and removing direct style patterns that conflict with the token system.

## Scope
1. `frontend/src/app/globals.css`
- Add missing token variables called out in review:
  - Timeline `--timeline-done`
  - Full typography scale tokens from `DESIGN.md`
  - Spacing token scale
  - Radius token scale (`none/xs/sm/md/lg/xl/pill/full`)
- Replace font utility mappings to design-intended families:
  - Display/body family token usage
  - Mono family set to JetBrains Mono fallback chain
- Remove/neutralize shadow-driven focus treatment to match hairline-only depth rule.
- Convert hardcoded CodeMirror syntax hex colors to token-based variables where feasible.

## Out of Scope
- Component-level JSX refactors outside `globals.css`
- Broad Tailwind config rewrites unless required for `globals.css` compatibility

## Design Alignment Targets
- Keep `DESIGN.md` token names as canonical source where possible
- Preserve existing legacy aliases only when needed for backward compatibility
- Prefer token references over inline hex values

## Files To Modify
- `frontend/src/app/globals.css`

## Verification
1. `globals.css` contains all missing tokens from review findings.
2. `globals.css` no longer uses shadow-based focus style as the default.
3. CodeMirror token colors no longer rely on raw hardcoded hex values.
4. No syntax errors in CSS after edits.
