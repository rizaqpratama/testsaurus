import { Markup } from 'telegraf';
import { Project, TestCase, TestRun } from '../types';

type InlineKeyboard = ReturnType<typeof Markup.inlineKeyboard>;

export function projectsKeyboard(projects: Project[]): InlineKeyboard {
  const buttons = projects.map(p => [
    Markup.button.callback(p.name, `sp:${p.id}`),
  ]);
  return Markup.inlineKeyboard(buttons);
}

export function searchResultsKeyboard(results: TestCase[]): InlineKeyboard {
  const buttons = results.map(tc => {
    const label = `${tc.refId ?? `#${tc.id}`} ${tc.title.slice(0, 40)}`;
    return [Markup.button.callback(label, `vtc:${tc.id}`)];
  });
  return Markup.inlineKeyboard(buttons);
}

export function runsKeyboard(
  runs: TestRun[],
  page: number,
  totalPages: number,
  projectId: number,
): InlineKeyboard {
  const runButtons = runs.map(r => [
    Markup.button.callback(`#${r.id} ${r.name.slice(0, 36)}`, `vr:${r.id}`),
  ]);

  const navButtons: ReturnType<typeof Markup.button.callback>[] = [];
  if (page > 1) navButtons.push(Markup.button.callback('◀️ Prev', `runs:${projectId}:${page - 1}`));
  if (page < totalPages) navButtons.push(Markup.button.callback('Next ▶️', `runs:${projectId}:${page + 1}`));

  const rows = navButtons.length > 0 ? [...runButtons, navButtons] : runButtons;
  return Markup.inlineKeyboard(rows);
}

export function runDetailKeyboard(run: TestRun): InlineKeyboard {
  const buttons: ReturnType<typeof Markup.button.callback>[][] = [];

  if (run.testSuiteWorkflowId) {
    buttons.push([Markup.button.callback('🚀 Trigger GitHub', `tgh:${run.id}`)]);
  }
  if (run.testSuiteBambooPlanId) {
    buttons.push([Markup.button.callback('🏗 Trigger Bamboo', `tgb:${run.id}`)]);
  }

  return Markup.inlineKeyboard(buttons);
}
