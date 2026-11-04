# Issue #208: Ignore legacy trailing tags and stop folder import from writing them

**Date:** 2026-10-29  
**Issue:** https://github.com/rizaqpratama/testsaurus/issues/208  
**Working branch:** `fix/issue-208-legacy-trailing-tags`, created from `feat/issues-196-201-github-builds-and-kpi` (`650c27f`). Do not branch this from `dev`. `dev` has a pending PR, and this feature branch already contains `dev` plus the GitHub-build and KPI commits.

## Goal

Cases that folder import saved with the next scenario's `@tag` lines at the end of `content` must save and run again, without a hand edit and without a production data migration.

New folder imports must stop writing that suffix, and must attach those tags to the scenario they precede.

## Why this is not a 20,000-row cleanup

Validation does not rewrite stored rows. It rejects them on save (the editor always sends `content`) and on run create, add-items, and new execution (`assertTestCasesRunnable` fails the whole selection).

The suffix is mechanical. `parseScenarioDocument` in `backend/src/common/gherkin.utils.ts` already drops trailing tag-only lines before outline expansion, because older imports left the next scenario's tags there. `validateTestCaseGherkinContent` runs first and throws. Most of the damage is plain scenarios, which go through `assertParsableGherkinScenario` and never hit that strip. The Cucumber parser then reports `unexpected end of file, expected: #TagLine`.

A scan of 414 `.feature` files under `Workspace/qa/python/teams` (2,374 scenarios, `.worktrees` excluded) showed 1,932 scenarios whose folder-import body would end in the next scenario's tag line. 111 of those sit after `Examples:`. The other ~1,800 are plain scenarios. Not every production row has the suffix. Cucumber Studio import and the test-case tree importer already keep tags off the body.

Stored `content` stays as it is. Ignoring the suffix on validate is enough for existing runs and edits. Review Anomaly → Invalid Gherkin stops listing these cases once validation accepts them.

## Keep

- Placeholder checks from #194 (`Cannot save: placeholder <…> requires a matching Examples column…`).
- Unclosed Doc String checks from #195.
- A tag line that is **not** an end-of-body suffix. If `@HighPriority` sits after `Examples:` and a step, table, or other Gherkin follows it, validation still fails.

## Non-goals

- No migration, backfill, or script that rewrites the ~20,000 production rows.
- No change to Cucumber Studio import.
- No rewrite of the test-case tree importer in `frontend/src/components/test-cases/ProjectTree.tsx`. It already strips tag lines and resolves tag ids. Do not regress it.
- No change to `ee5ada2` / `5940514`. Those commits are title display and a parser-message regex.

## Suffix rule

One shared helper, used by both validators and by outline parsing:

`stripTrailingDanglingTagLines(content: string): string` in `shared/src/gherkin-validation-messages.ts`.

Same walk `parseScenarioDocument` uses today:

1. Ignore blank lines at the end.
2. While the last non-blank line matches `/^\s*@/`, drop it, then drop blank lines above it.
3. Repeat so several tag lines, including ones separated by blank lines, all go.
4. Return the remaining text. Do not mutate the caller's string.

A line is a tag line only when it starts with `@` after indentation. A step that mentions an email (`test@example.com`) stays. A tag line with several tags (`@P0 @TC-1578`, `@delivered,-left-at-doorstep`) is one line and is dropped only when it is part of that suffix.

`findMisplacedTagAfterExamplesLine` stays. Call it on the stripped text, so a pure suffix no longer matches, and a tag buried after the table still does.

## Plan

1. Add `stripTrailingDanglingTagLines` next to the existing tag helpers and export it through `shared/src/index.ts` (the file is already re-exported). Unit-test: several trailing tag lines with blanks between them are removed; a tag followed by a step is kept; an email inside a step is kept; the input string is unchanged.

2. In `validateTestCaseGherkinContent` (`backend/src/common/gherkin.utils.ts`), strip a copy before `findMisplacedTagAfterExamplesLine`, before `assertParsableGherkinScenario`, and before outline parsing. Pass that copy into the parser and into `expandScenarioOutline`. Leave the caller's stored content unread-only. `parseScenarioDocument` should call the same helper instead of its private trailing-tag loop, so the two cannot drift.

3. In `validateGherkinContent` (`frontend/src/lib/gherkin.ts`), strip a copy before `findMisplacedTagAfterExamplesLine`. The test-case form and `TestCaseDetail` both use this function, so an outline with a legacy suffix must not show the "placed after the Examples table" error or block save in the editor. Plain scenarios already skip the Cucumber parser on the client; the backend check in step 2 is what unblocks their save and run.

4. Replace the backend spec `rejects tags placed after the Examples table` with acceptance of that same body (`@HighPriority` as the last line). Add:
   - a plain `Scenario` whose body ends in `@P0 @TC-1578` after a blank line, and a second tag line above that, is accepted
   - the same outline is still rejected when a step follows `@HighPriority`
   - #194 and #195 cases still throw
   Keep `expandScenarioOutline` "ignores dangling legacy tags" as it is.

5. Fix folder import splitting in `parseFeatureFile` (`frontend/src/lib/gherkin.ts`), used by `frontend/src/components/folders/FolderDetail.tsx`. Today the scanner keeps every line until the next `Scenario` / `Scenario Outline` / `Example` / `Rule`, so the next scenario's tag lines become the previous case body. Tags above the first scenario are dropped.
   - Return `tags: string[]` on each scenario: `@name` tokens from the tag lines immediately above that scenario, skipping blank lines and comments. Token pattern `@[\w.:-]+`, same as `ProjectTree` `extractTagLines`.
   - Return `featureTags: string[]` from the tag lines immediately above `Feature:`.
   - Scenario `content` starts at the scenario keyword and then runs through `stripTrailingDanglingTagLines`, so the next scenario's tags are not in the body.
   - Do not pull the feature header into each scenario. Folder import does not do that today. Tree import does, and it keeps its own parser.

6. In `FolderDetail` `importFeatureFile`, resolve `featureTags` plus that scenario's `tags` to tag ids and pass `tagIds` on `testCasesApi.create`. Reuse the find-or-create behavior from `ProjectTree` (`tagsApi.listByProject`, case-insensitive name match, `tagsApi.create` with the existing color hash). A short shared helper is fine if both call sites stay obvious. Do not switch the tree importer onto `parseFeatureFile`.
   - Feature tags apply to every created scenario. Scenario tags apply only to the scenario they precede. Dedupe ids.
   - `content` is the stripped body. `status: 'active'` stays.

7. When folder import create fails, show the API message when one exists. The current `catch` always says `Import failed. Make sure the file is a valid .feature file.`, which hid this rejection.

## Acceptance

- Saving and creating a run with a stored case whose body ends in one or more tag-only lines succeeds. The database row is not rewritten.
- Saving still fails for a mismatched outline placeholder, an unclosed Doc String, and a tag line after `Examples:` that is followed by more Gherkin.
- Importing a multi-scenario `.feature` file from the folder page creates one case per scenario. No case body ends in the next scenario's tags. Those tags exist on the following scenario. Tags above `Feature:` exist on every created scenario.
- The test-case tree import still strips tag lines and still assigns tags. Its scenario content shape (feature header included) stays as it is.
- Invalid Gherkin review no longer reports a case whose only problem is this suffix.

## Verification

- `npm run test:backend -- gherkin.utils`
- `npm run test:frontend -- gherkin`
- Frontend test for `parseFeatureFile` using a two-scenario fixture shaped like the teams files:

```gherkin
@feature
Feature: Webhooks

  @P0 @TC-1
  Scenario: first
    Given a step

  @P0 @TC-2
  Scenario Outline: second
    Given <value>
    Examples:
      | value |
      | one   |
```

  First content does not contain `@P0 @TC-2`. First tags are `P0` and `TC-1`. Second tags are `P0` and `TC-2`. Feature tag is `feature`.
- `npm run typecheck` for `shared`, `backend`, and `frontend`.
