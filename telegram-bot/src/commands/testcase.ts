import { Context } from 'telegraf';
import { BackendClient } from '../client';
import { TestCase } from '../types';
import { formatTestCase, escapeHtml } from '../utils/format';

export async function handleTestCase(ctx: Context, client: BackendClient): Promise<void> {
  const text = ctx.message && 'text' in ctx.message ? ctx.message.text : '';
  const arg = text.replace(/^\/tc\s*/i, '').trim();
  const id = parseInt(arg, 10);

  if (!arg || isNaN(id)) {
    await ctx.reply('Usage: /tc <id>\nExample: /tc 42');
    return;
  }

  await fetchAndSendTestCase(ctx, client, id);
}

export async function handleTestCaseById(
  ctx: Context,
  client: BackendClient,
  id: number,
): Promise<void> {
  await fetchAndSendTestCase(ctx, client, id);
}

async function fetchAndSendTestCase(
  ctx: Context,
  client: BackendClient,
  id: number,
): Promise<void> {
  try {
    const tc = await client.get<TestCase>(`/test-cases/${id}`);
    const message = formatTestCase(tc);

    await ctx.reply(message, {
      parse_mode: 'HTML',
      // Telegram messages have a 4096 char limit; the formatter already truncates content
    });
  } catch (err) {
    await ctx.reply(`❌ Could not load test case #${id}: ${escapeHtml(String(err))}`);
  }
}
