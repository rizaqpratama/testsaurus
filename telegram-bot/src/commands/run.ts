import { Context } from 'telegraf';
import { BackendClient } from '../client';
import { TestRun } from '../types';
import { formatRunDetail, escapeHtml } from '../utils/format';
import { runDetailKeyboard } from '../utils/keyboards';

export async function handleRun(ctx: Context, client: BackendClient): Promise<void> {
  const text = ctx.message && 'text' in ctx.message ? ctx.message.text : '';
  const arg = text.replace(/^\/run\s*/i, '').trim();
  const id = parseInt(arg, 10);

  if (!arg || isNaN(id)) {
    await ctx.reply('Usage: /run <id>\nExample: /run 88');
    return;
  }

  await fetchAndSendRun(ctx, client, id);
}

export async function handleRunById(
  ctx: Context,
  client: BackendClient,
  id: number,
): Promise<void> {
  await fetchAndSendRun(ctx, client, id);
}

async function fetchAndSendRun(
  ctx: Context,
  client: BackendClient,
  id: number,
): Promise<void> {
  try {
    const run = await client.get<TestRun>(`/test-runs/${id}`);
    const message = formatRunDetail(run);
    const keyboard = runDetailKeyboard(run);

    await ctx.reply(message, {
      parse_mode: 'HTML',
      ...keyboard,
    });
  } catch (err) {
    await ctx.reply(`❌ Could not load run #${id}: ${escapeHtml(String(err))}`);
  }
}
