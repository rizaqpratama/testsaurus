import { Context } from 'telegraf';
import { BackendClient } from '../client';
import { TestRun, PaginatedResult } from '../types';
import { getSession } from '../session';
import { runsKeyboard } from '../utils/keyboards';
import { formatRunListItem, escapeHtml } from '../utils/format';

const PAGE_LIMIT = 5;

export async function handleRuns(
  ctx: Context,
  client: BackendClient,
  page = 1,
): Promise<void> {
  const userId = ctx.from?.id;
  const session = userId ? getSession(userId) : null;

  if (!session?.projectId) {
    await ctx.reply('No project selected. Use /projects first.');
    return;
  }

  await fetchAndSendRuns(ctx, client, session.projectId, page);
}

export async function handleRunsPage(
  ctx: Context,
  client: BackendClient,
  projectId: number,
  page: number,
): Promise<void> {
  await fetchAndSendRuns(ctx, client, projectId, page);
}

async function fetchAndSendRuns(
  ctx: Context,
  client: BackendClient,
  projectId: number,
  page: number,
): Promise<void> {
  try {
    const result = await client.get<PaginatedResult<TestRun>>(
      `/projects/${projectId}/test-runs?limit=${PAGE_LIMIT}&page=${page}`,
    );

    const runs = result.data;
    const { total, pages } = result.meta;

    if (!runs.length) {
      await ctx.reply('No test runs found for this project.');
      return;
    }

    const lines = runs.map(r => formatRunListItem(r));
    const header = `📋 <b>Test Runs</b> (page ${page}/${pages}, ${total} total)\n\n`;

    await ctx.reply(header + lines.join('\n\n'), {
      parse_mode: 'HTML',
      ...runsKeyboard(runs, page, pages, projectId),
    });
  } catch (err) {
    await ctx.reply(`❌ Failed to load runs: ${escapeHtml(String(err))}`);
  }
}
