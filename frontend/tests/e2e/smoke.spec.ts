import { expect, test } from '@playwright/test';

test('root route redirects to projects', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveURL(/\/projects$/);
});
