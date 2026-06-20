import { Context } from 'telegraf';
import { BackendClient } from '../client';
import { TestCase } from '../types';
import { getSession } from '../session';
import { searchResultsKeyboard } from '../utils/keyboards';
import { escapeHtml } from '../utils/format';

export async function handleSearch(ctx: Context, client: BackendClient): Promise<void> {
  const userId = ctx.from?.id;
  const session = userId ? getSession(userId) : null;

  if (!session?.projectId) {
    await ctx.reply('No project selected. Use /projects first.');
    return;
  }

  const text = ctx.message && 'text' in ctx.message ? ctx.message.text : '';
  const query = text.replace(/^\/search\s*/i, '').trim();

  if (!query) {
    await ctx.reply('Usage: /search <query>\nExample: /search login with invalid credentials');
    return;
  }

  await ctx.reply(`🔍 Searching for "<b>${escapeHtml(query)}</b>"…`, { parse_mode: 'HTML' });

  try {
    const results = await client.post<TestCase[]>(
      `/projects/${session.projectId}/test-cases/search-semantic`,
      { query, limit: 5 },
    );

    if (!results.length) {
      await ctx.reply('No test cases found matching your query.');
      return;
    }

    const lines = results.map((tc, i) => {
      const ref = tc.refId ?? `#${tc.id}`;
      return `${i + 1}. <b>${escapeHtml(ref)}</b> ${escapeHtml(tc.title)} <i>(${tc.status} · ${tc.priority})</i>`;
    });

    await ctx.reply(
      `Found ${results.length} result(s):\n\n${lines.join('\n')}\n\nTap a button to view details:`,
      { parse_mode: 'HTML', ...searchResultsKeyboard(results) },
    );
  } catch (err) {
    await ctx.reply(`❌ Search failed: ${escapeHtml(String(err))}`);
  }
}
