import { authenticate } from '../src/auth-fixture';
import { saveFakeJiraToken, test, expect } from '../src/jira-fixture';

const CRITERIA = [
  'Given a signed-in customer has an eligible basket',
  'When the customer confirms checkout',
  'Then the order is accepted and a receipt is shown',
].join('\n');

test('J25: Jira issue content is fetched with the user PAT, missing and failing tickets report errors, and a retry recovers', async ({ page, request, baseURL, catalog, member, jiraIssue }) => {
  test.setTimeout(120_000);
  const issue = await jiraIssue({ summary: 'Confirm checkout order', description: CRITERIA });
  await authenticate(page, request, baseURL!, member.sub);
  const dialog = page.getByRole('dialog', { name: /Generate Test Cases from AC/ });
  const fetchTicket = async (ticket: string) => {
    await dialog.getByPlaceholder('e.g. PROJ-123').fill(ticket);
    await dialog.getByRole('button', { name: 'Fetch', exact: true }).click();
  };

  await page.goto(`/projects/${catalog.project.id}/folders/${catalog.folder.id}`);
  await page.getByRole('button', { name: 'Actions', exact: true }).click();
  await page.getByRole('button', { name: 'Generate', exact: true }).click();

  await test.step('Without a personal Jira PAT the issue is not served and nothing is shown as fetched', async () => {
    await fetchTicket(issue.key);
    await expect(dialog).toContainText(/Failed to reach Jira/);
    await expect(dialog).not.toContainText('Confirm checkout order');
    expect((await issue.requests()).every(entry => entry.rejected === 401)).toBe(true);
  });

  await test.step('With the PAT saved the summary, criteria and ticket link come from Jira', async () => {
    await saveFakeJiraToken(request, member);
    await issue.clearRules();
    await fetchTicket(issue.key);
    await expect(dialog).toContainText('Confirm checkout order');
    await expect(dialog).toContainText('Given a signed-in customer has an eligible basket');
    await expect(dialog).toContainText('Then the order is accepted and a receipt is shown');
    await expect(dialog).toContainText(issue.key);
    await expect(dialog.getByRole('link', { name: /Open in Jira/ })).toHaveAttribute('href', new RegExp(`/browse/${issue.key}$`));
    const served = (await issue.requests()).filter(entry => entry.method === 'GET' && entry.authorized && entry.rejected === undefined);
    expect(served.length).toBeGreaterThan(0);
  });

  await test.step('A missing ticket is reported by key', async () => {
    await fetchTicket('NOPE-404');
    await expect(dialog).toContainText('Jira ticket NOPE-404 not found');
  });

  await test.step('A Jira failure is reported and the next fetch recovers', async () => {
    await issue.addRule({ op: 'fetch', status: 503, message: 'Jira is down for maintenance', times: 1 });
    await fetchTicket(issue.key);
    await expect(dialog).toContainText(/Failed to reach Jira/);
    await fetchTicket(issue.key);
    await expect(dialog).toContainText('Confirm checkout order');
    await expect(dialog).toContainText('Then the order is accepted and a receipt is shown');
  });
});
