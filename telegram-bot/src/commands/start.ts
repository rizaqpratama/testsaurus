import { Context } from 'telegraf';
import { getSession } from '../session';
import { escapeHtml } from '../utils/format';

export async function handleStart(ctx: Context): Promise<void> {
  const userId = ctx.from?.id;
  const session = userId ? getSession(userId) : null;

  const projectLine = session?.projectName
    ? `📂 Current project: <b>${escapeHtml(session.projectName)}</b>`
    : '📂 No project selected — use /projects to pick one.';

  await ctx.reply(
    [
      '👋 <b>Testsaurus Bot</b>',
      '',
      projectLine,
      '',
      '<b>Commands:</b>',
      '/projects — list &amp; select a project',
      '/search &lt;query&gt; — semantic search for test cases',
      '/tc &lt;id&gt; — view test case by ID',
      '/runs — list recent test runs',
      '/run &lt;id&gt; — view test run details &amp; results',
      '/trigger &lt;runId&gt; — dispatch an automated test run',
      '/help — show this message',
    ].join('\n'),
    { parse_mode: 'HTML' },
  );
}
