import { Context } from 'telegraf';
import { BackendClient } from '../client';
import { TestRun } from '../types';
import { escapeHtml } from '../utils/format';

export async function handleTrigger(ctx: Context, client: BackendClient): Promise<void> {
  const text = ctx.message && 'text' in ctx.message ? ctx.message.text : '';
  const arg = text.replace(/^\/trigger\s*/i, '').trim();
  const id = parseInt(arg, 10);

  if (!arg || isNaN(id)) {
    await ctx.reply('Usage: /trigger <runId>\nExample: /trigger 88');
    return;
  }

  await dispatchRun(ctx, client, id, 'auto');
}

export async function handleTriggerGithub(
  ctx: Context,
  client: BackendClient,
  runId: number,
): Promise<void> {
  await dispatchRun(ctx, client, runId, 'github');
}

export async function handleTriggerBamboo(
  ctx: Context,
  client: BackendClient,
  runId: number,
): Promise<void> {
  await dispatchRun(ctx, client, runId, 'bamboo');
}

async function dispatchRun(
  ctx: Context,
  client: BackendClient,
  runId: number,
  mode: 'auto' | 'github' | 'bamboo',
): Promise<void> {
  try {
    const run = await client.get<TestRun>(`/test-runs/${runId}`);

    const hasGithub = Boolean(run.testSuiteWorkflowId);
    const hasBamboo = Boolean(run.testSuiteBambooPlanId);

    if (!hasGithub && !hasBamboo) {
      await ctx.reply(
        `❌ Run <b>#${runId}</b> has no automation configured (no GitHub workflow or Bamboo plan linked).`,
        { parse_mode: 'HTML' },
      );
      return;
    }

    const useGithub =
      mode === 'github' || (mode === 'auto' && hasGithub);
    const useBamboo =
      mode === 'bamboo' || (mode === 'auto' && !hasGithub && hasBamboo);

    if (useGithub) {
      await ctx.reply(`⏳ Dispatching GitHub workflow for run <b>#${runId}</b>…`, { parse_mode: 'HTML' });
      await client.post(`/test-runs/${runId}/github/dispatch`, {});
      await ctx.reply(
        `✅ GitHub workflow dispatched for run <b>#${runId}</b>.\nUse /run ${runId} to check status.`,
        { parse_mode: 'HTML' },
      );
    } else if (useBamboo) {
      await ctx.reply(`⏳ Queuing Bamboo build for run <b>#${runId}</b>…`, { parse_mode: 'HTML' });
      await client.post(`/test-runs/${runId}/bamboo/run-new`, {});
      await ctx.reply(
        `✅ Bamboo build queued for run <b>#${runId}</b>.\nUse /run ${runId} to check status.`,
        { parse_mode: 'HTML' },
      );
    } else {
      // mode is 'github' but hasGithub=false, or 'bamboo' but hasBamboo=false
      const missing = !hasBamboo ? 'Bamboo plan' : 'GitHub workflow';
      await ctx.reply(
        `❌ Run <b>#${runId}</b> has no ${missing} linked.`,
        { parse_mode: 'HTML' },
      );
    }
  } catch (err) {
    await ctx.reply(`❌ Trigger failed for run #${runId}: ${escapeHtml(String(err))}`);
  }
}
