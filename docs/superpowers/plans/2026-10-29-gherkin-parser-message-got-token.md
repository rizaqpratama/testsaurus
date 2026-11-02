# Plan: Classify Gherkin parser errors by what was found

**Date:** 2026-10-29  
**Branch:** `fix/issue-208-legacy-trailing-tags` (same branch as the trailing-tag work). Do not start a branch from `dev`.  
**Related:** [#208](https://github.com/rizaqpratama/testsaurus/issues/208). This is the message bug found while testing that change. It does not change which cases are valid.

## Goal

Stop telling the user that a line is a misplaced `@tag` when the parser did not find a tag.

The editor currently shows this for `BLABLABLA` on line 9:

> Line 9: A tag line (starting with @) is in the wrong place.

The parser's actual error is `got 'BLABLABLA'`. `#TagLine` appears only because it is one of many tokens the parser would have accepted.

## Confirmed on the local database

`testsaurus_sample` on `127.0.0.1:55442`, 29,410 cases with content, 1,819 invalid under the current validator.

1,638 of those invalid cases get the tag sentence. The line that sentence cites never starts with `@`:

| Cited line | Cases | Parser `got` |
|---|---:|---|
| `"""` | 1,305 | `"""` |
| Ordinary text, including a step whose quote wraps onto the next line | 330 | that text, e.g. `Vehicle format for Philippines: …` or `BLABLABLA` |
| A table row | 3 | first error is often `inconsistent cell count within the table`; a later error in the same message mentions `#TagLine` |

The other 181 invalid cases are already specific: a placeholder with no Examples value, or an unclosed Doc String.

## Cause

`formatParserDetail` in `shared/src/gherkin-validation-messages.ts` treats the error as a tag when the detail matches `/#TagLine/`. That matches the expected-token list (`#EOF, #TableRow, #StepLine, #TagLine, …`), not the token that was found.

`humanizeGherkinValidationMessage` makes this worse in two ways:

- `^\((\d+):(\d+)\):\s*([\s\S]+)$` swallows every later parser error into the first error's detail, so a later `#TagLine` can relabel the first line.
- Before that, if the stored content has a tag after `Examples:` and the raw message contains `#TagLine`, the whole error is rewritten as the Examples-tag message even when `got` is something else.

## Keep

- Cases that fail today still fail. This plan changes the sentence only.
- Unexpected end of file stays the "scenario looks unfinished" message. The existing test uses an expected list that includes `#TagLine` and must stay on that message.
- A real `@tag` after `Examples:`, with no further Gherkin after it, stays the Examples-tag message when that content is passed in.
- A tag line that is not an end-of-body suffix, followed by more Gherkin, stays rejected.
- Placeholder (#194) and unclosed Doc String (#195) messages stay unchanged.
- No rewrite of stored rows.

## Non-goals

- No change to what `validateTestCaseGherkinContent` accepts.
- No data migration. Invalid Gherkin review will show the new sentence the next time it scans.
- No new import behavior. Trailing-tag stripping from the #208 plan stays as already implemented on this branch.

## Message rule

Classify the **first** parser error only. Cut the detail at the next `(line:col):` so later errors cannot change the label. A trailing note that is not a second location, such as the existing `more detail` test, still stays on the message.

Read `got '…'` from that first error. Decide in this order:

1. **Unexpected end of file.** Keep the unfinished-scenario sentence. Do this before any `#TagLine` check.
2. **`got` starts with `@`, or the cited content line starts with `@`.** Keep the current tag sentence. If that line is the tag `findMisplacedTagAfterExamplesLine` found, keep the longer Examples-table sentence.
3. **`got` is `"""` or ` ``` `.** Doc String is not allowed on that line. Say to put `"""` or ` ``` ` on its own line immediately after a step, and to close it with the same marker. This is not the unclosed-Doc-String sentence.
4. **`inconsistent cell count within the table`.** Say the table row has a different number of cells than the header.
5. **Any other `got` value.** Quote it. Say it is not a Gherkin line, and that the line should be a step (`Given`, `When`, `Then`, `And`, `But`), a `|` table row, a `#` comment, or a tag on its own line. `BLABLABLA` and the wrapped `Vehicle format for Philippines: …` line use this sentence.
6. **No `got` token, and the error is not one of the cases above.** Keep today's generic "Gherkin syntax is invalid—…" fallback.

`#TagLine`, `#StepLine`, `#DocStringSeparator`, and the other names in the expected list must not choose the message by themselves.

The early rewrite "if content has a tag after Examples and the message mentions `#TagLine`" goes away. The Examples-tag sentence is step 2 only, when the found token is that tag.

## Plan

1. In `shared/src/gherkin-validation-messages.ts`, split the first `(line:col):` error from any later `(line:col):` errors before calling `formatParserDetail`.
2. Replace the `#TagLine` / `#DocString` / `#Examples` / `#StepLine` branches in `formatParserDetail` with the `got`-token order above. Pass the cited content line in when the caller has content, so a tag is recognized from the line as well as from `got`.
3. Remove the early `misplacedLine && /#TagLine/` rewrite. Keep the Examples-tag sentence for the case the current test covers: unexpected end of file, and the content line after `Examples:` is `@HighPriority`.
4. Update `frontend/src/lib/gherkin-validation-messages.test.ts`:
   - `(10:1): expected: #EOF, #TableRow, #DocStringSeparator, #StepLine, #TagLine, …, got 'BLABLABLA'` does **not** contain "tag line" and does quote `BLABLABLA`.
   - `got '"""'` with `#TagLine` in the expected list does **not** contain "tag line" and does say the Doc String is not allowed there.
   - `got '@HighPriority'` still contains the tag sentence.
   - `inconsistent cell count within the table` followed by a second `(12:1): … #TagLine …` error is the table-cell sentence, not the tag sentence.
   - The existing unfinished-EOF test, the `@HighPriority` after Examples EOF test, the `more detail` test, and the placeholder passthrough test still pass.

## Acceptance

- The screenshot case, line 9 `BLABLABLA`, tells the user that line is not a Gherkin line. It does not mention a tag.
- A `"""` the parser rejects is described as a Doc String in the wrong place.
- A real `@tag` in the wrong place still gets the tag sentence.
- Save and Invalid Gherkin still reject the same 1,819 local cases. Rescanning those 1,638 tag-labeled rows, the tag sentence remains only when the cited line starts with `@`. From the scan above, that count is 0.

## Verification

- `npm run test:frontend -- src/lib/gherkin-validation-messages.test.ts`
- `npm run test:backend -- src/common/gherkin.utils.spec.ts`
- `npm run typecheck` for `shared`, `backend`, and `frontend`.
- Rebuild `shared` before the frontend test. Frontend Vitest loads `@testsaurus/shared` from `shared/dist`, and `shared/dist` is gitignored.
- Optional: rerun the local `testsaurus_sample` classification and confirm the tag sentence is no longer applied to `"""`, plain text, or table rows.
