import { Telegraf } from 'telegraf';
import { BackendClient } from './client';
import { handleStart } from './commands/start';
import { handleProjects, handleSelectProject } from './commands/projects';
import { handleSearch } from './commands/search';
import { handleTestCase, handleTestCaseById } from './commands/testcase';
import { handleRuns, handleRunsPage } from './commands/runs';
import { handleRun, handleRunById } from './commands/run';
import { handleTrigger, handleTriggerGithub, handleTriggerBamboo } from './commands/trigger';

const botToken = process.env.TELEGRAM_BOT_TOKEN;
if (!botToken) throw new Error('TELEGRAM_BOT_TOKEN is required');

const backendUrl = process.env.BACKEND_URL ?? 'http://localhost:3001';
const apiKey = process.env.BACKEND_API_KEY;
const bearerToken = process.env.BACKEND_TOKEN;

if (!apiKey && !bearerToken) {
  throw new Error('BACKEND_API_KEY or BACKEND_TOKEN is required');
}

const client = new BackendClient(backendUrl, { apiKey, token: bearerToken });
const bot = new Telegraf(botToken);

// ── Commands ──────────────────────────────────────────────────────────────────

bot.start((ctx) => handleStart(ctx));
bot.command('help', (ctx) => handleStart(ctx));
bot.command('projects', (ctx) => handleProjects(ctx, client));
bot.command('search', (ctx) => handleSearch(ctx, client));
bot.command('tc', (ctx) => handleTestCase(ctx, client));
bot.command('runs', (ctx) => handleRuns(ctx, client));
bot.command('run', (ctx) => handleRun(ctx, client));
bot.command('trigger', (ctx) => handleTrigger(ctx, client));

// ── Inline button callbacks ───────────────────────────────────────────────────

// Select project: sp:<projectId>
bot.action(/^sp:(\d+)$/, async (ctx) => {
  await ctx.answerCbQuery();
  await handleSelectProject(ctx, client, parseInt(ctx.match[1]));
});

// View test case: vtc:<testCaseId>
bot.action(/^vtc:(\d+)$/, async (ctx) => {
  await ctx.answerCbQuery();
  await handleTestCaseById(ctx, client, parseInt(ctx.match[1]));
});

// View run: vr:<runId>
bot.action(/^vr:(\d+)$/, async (ctx) => {
  await ctx.answerCbQuery();
  await handleRunById(ctx, client, parseInt(ctx.match[1]));
});

// Paginate runs: runs:<projectId>:<page>
bot.action(/^runs:(\d+):(\d+)$/, async (ctx) => {
  await ctx.answerCbQuery();
  await handleRunsPage(ctx, client, parseInt(ctx.match[1]), parseInt(ctx.match[2]));
});

// Trigger GitHub: tgh:<runId>
bot.action(/^tgh:(\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('Dispatching GitHub workflow…');
  await handleTriggerGithub(ctx, client, parseInt(ctx.match[1]));
});

// Trigger Bamboo: tgb:<runId>
bot.action(/^tgb:(\d+)$/, async (ctx) => {
  await ctx.answerCbQuery('Queuing Bamboo build…');
  await handleTriggerBamboo(ctx, client, parseInt(ctx.match[1]));
});

// ── Launch ────────────────────────────────────────────────────────────────────

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));

bot.launch()
  .then(() => console.log('Testsaurus bot started'))
  .catch((err) => {
    console.error('Failed to start bot:', err);
    process.exit(1);
  });
