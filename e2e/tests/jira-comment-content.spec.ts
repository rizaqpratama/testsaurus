import { data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { expectedJiraComment, expectedJiraPreview, splitPostedComment } from '../src/jira-comment';
import { saveFakeJiraToken, test, expect } from '../src/jira-fixture';

type Item = { id: number; testCaseId: number; executionStatus: string; notes: string | null; jiraCommentId: string | null };
type Run = { id: number; items: Item[] };

test('J43: pushing a run item to Jira from the UI posts a comment whose content matches what Testsaurus shows, and it is cleaned up', async ({ page, request, baseURL, catalog, member, jiraIssue }) => {
  test.setTimeout(120_000);
  const { apiURL } = member;
  await saveFakeJiraToken(request, member);
  const issue = await jiraIssue({ summary: 'Content match target' });
  const steps = ['Given a cart with two items', 'When I pay by card', 'Then checkout succeeds'];
  const created = await data<{ id: number; refId: string; title: string }>(await request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers,
    data: { title: 'Card checkout', content: `Scenario: card checkout\n  ${steps[0]}\n  ${steps[1]}\n    | method | amount |\n    | card | 10 |\n  ${steps[2]}` },
  }));
  const run = await data<Run>(await request.post(`${apiURL}/projects/${catalog.project.id}/test-runs`, {
    headers: member.headers, data: { name: 'J43 Jira content match', executionMode: 'manual', testCaseIds: [created.id] },
  }));
  const item = run.items[0];
  const notes = 'Card declined on the second attempt.\nRetried with a different card.';
  const statuses = ['passed', 'failed', 'skipped'] as const;
  const expected = {
    refId: created.refId, title: created.title, verdict: 'failed', notes,
    steps: [
      { text: steps[0], status: 'passed' as const },
      { text: steps[1], status: 'failed' as const, table: [['method', 'amount'], ['card', '10']] },
      { text: steps[2], status: 'skipped' as const },
    ],
  };
  const patched = (page: import('@playwright/test').Page) => page.waitForResponse(response => response.url().endsWith(`/runs/${run.id}/items/${item.id}`) && response.request().method() === 'PATCH');

  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}/test-cases/${created.id}?item=${item.id}`);
  const row = page.getByTestId(`expand-item-${item.id}`).locator('..').locator('..');

  await test.step('Record step results, the verdict and notes in the browser', async () => {
    for (const [index, status] of statuses.entries()) {
      const saved = patched(page);
      await page.getByTestId(`step-status-${item.id}-${index}-${status}`).click();
      expect((await saved).ok()).toBeTruthy();
    }
    const verdict = patched(page);
    await page.getByTestId(`item-status-${item.id}`).click();
    await page.getByRole('button', { name: 'Failed', exact: true }).click();
    expect((await verdict).ok()).toBeTruthy();
    const field = row.getByPlaceholder('Add notes…');
    await field.fill(notes);
    const saved = patched(page);
    await field.blur();
    expect((await saved).ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByTestId(`item-status-${item.id}`)).toContainText('Failed');
    await expect(row.getByPlaceholder('Add notes…')).toHaveValue(notes);
  });

  let preview = '';
  await test.step('Push to Jira with no custom comment so the default body is used', async () => {
    await row.getByTitle(/Post to JIRA|Posted to/).click();
    await page.getByTestId('jira-modal-ticket-id').fill(issue.key);
    // The draft the tester sees is the Testsaurus side of the comparison.
    preview = await page.getByTestId('jira-modal-comment').inputValue();
    expect(preview.split('\n')).toEqual(expectedJiraPreview(expected));
    await page.getByTestId('jira-modal-submit').click();
    await expect(row.getByTitle(new RegExp(`Posted to ${issue.key}`))).toBeVisible();
  });

  await test.step('The Jira comment matches the Testsaurus content line for line', async () => {
    const [comment] = (await issue.record()).fields.comment.comments;
    expect((await issue.state()).fields.comment.comments).toHaveLength(1);
    const posted = splitPostedComment(comment.body);
    expect(posted.lines).toEqual(expectedJiraComment(expected));
    // Same facts on both sides: everything the draft showed reaches Jira.
    for (const fact of [created.refId, created.title, 'FAILED', ...steps, 'method', 'amount', 'card', ...notes.split('\n')]) {
      expect(preview, fact).toContain(fact);
      expect(comment.body, fact).toContain(fact);
    }
    expect(posted.footerIsValid, posted.footer).toBe(true);
    const persisted = (await data<Run>(await request.get(`${apiURL}/test-runs/${run.id}`, { headers: member.headers }))).items[0];
    expect(persisted).toMatchObject({ jiraCommentId: comment.id, executionStatus: 'failed', notes });
  });
  // The jiraIssue fixture deletes the comment through the Jira API afterwards and proves it is gone.
});
