import { Context } from 'telegraf';
import { BackendClient } from '../client';
import { Project } from '../types';
import { projectsKeyboard } from '../utils/keyboards';
import { setProject } from '../session';
import { escapeHtml } from '../utils/format';

export async function handleProjects(ctx: Context, client: BackendClient): Promise<void> {
  try {
    const projects = await client.get<Project[]>('/projects');

    if (!projects.length) {
      await ctx.reply('No projects found.');
      return;
    }

    await ctx.reply('Select a project to work with:', projectsKeyboard(projects));
  } catch (err) {
    await ctx.reply(`❌ Failed to load projects: ${escapeHtml(String(err))}`);
  }
}

export async function handleSelectProject(
  ctx: Context,
  client: BackendClient,
  projectId: number,
): Promise<void> {
  try {
    const projects = await client.get<Project[]>('/projects');
    const project = projects.find(p => p.id === projectId);

    if (!project) {
      await ctx.reply(`Project #${projectId} not found.`);
      return;
    }

    const userId = ctx.from?.id;
    if (userId) setProject(userId, project.id, project.name);

    await ctx.reply(
      `✅ Project set to <b>${escapeHtml(project.name)}</b>\n\nUse /search, /runs, or /tc now.`,
      { parse_mode: 'HTML' },
    );
  } catch (err) {
    await ctx.reply(`❌ Error: ${escapeHtml(String(err))}`);
  }
}
