# Changelog

## Unreleased

### Added
- Project Settings page at `/projects/[projectId]/settings` with an internal section sidebar:
  - `1. General`
    - `a. Update Project name`
    - `b. Set tcRef prefix`
  - `2. Members setting`
  - `3. Export (soon)`
- Sidebar entry for `Project Settings` in project navigation.
- Testsaurus version footer with feedback form link in sidebar.

### Changed
- Moved project member management into `Project Settings` (`2. Members setting`) and reused full members CRUD/role assignment UI there.
- `/projects/[projectId]/members` now redirects to `/projects/[projectId]/settings#members`.
- Gherkin doc strings are now parsed and rendered in detail views:
  - Supports both `"""` and ````` doc string delimiters.
  - Renders as preformatted/emphasized content blocks with optional media type label.
- Test detail rendering now preserves and shows step doc strings in:
  - Test Case Detail view
  - Test Run execution detail view

