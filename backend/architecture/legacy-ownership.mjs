import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(backendRoot, 'src');

// Retain historical ownership below for inventory interpretation, but do not let
// completed migrations become new legacy entry points.
const retiredRoots = new Set([
  'users', 'roles', 'projects', 'folders', 'test-cases', 'test-suites', 'tags',
  'cucumber-import', 'coverage-reporting', 'project-job-plans',
  'test-runs', 'archival', 'automation-reporting', 'test-run-reports',
  'ai-chat', 'ai-generation', 'product-knowledge', 'embedding', 'generation-profiles', 'prompt-templates', 'llm-model-cards',
]);

const legacyRoots = new Map([
  ['users', 'identity'],
  ['roles', 'identity'],
  ['projects', 'test-management'],
  ['folders', 'test-management'],
  ['test-cases', 'test-management'],
  ['test-suites', 'test-management'],
  ['tags', 'test-management'],
  ['cucumber-import', 'test-management'],
  ['coverage-reporting', 'test-management'],
  ['automation-health-check', 'test-management'],
  ['test-runs', 'test-execution'],
  ['archival', 'test-execution'],
  ['automation-reporting', 'test-execution'],
  ['test-run-reports', 'test-execution'],
  ['ai-chat', 'intelligence'],
  ['ai-generation', 'intelligence'],
  ['product-knowledge', 'intelligence'],
  ['embedding', 'intelligence'],
  ['generation-profiles', 'intelligence'],
  ['prompt-templates', 'intelligence'],
  ['llm-model-cards', 'intelligence'],
  ['database', 'platform'],
  ['storage', 'platform'],
  ['scheduler', 'platform'],
]);

// Named legacy ownership gates remain visible; these are not blanket Platform assignments.
export const ownershipGates = new Map([
  ['dashboards', 'D-01 / ARCH-07'], ['review', 'D-01 / ARCH-07 with ARCH-04/05'],
  ['project-backups', 'D-02 / ARCH-07'], ['audit-log', 'D-03 / ARCH-07'],
  ['project-job-plans', 'D-05 / ARCH-04/05'],
  ['github', 'ARCH-04/05/06 capability split'], ['jira', 'ARCH-04/05/06 capability split'],
]);

export function ownershipGateRoot(filePath) {
  const root = path.relative(sourceRoot, path.resolve(filePath)).split(path.sep)[0];
  return ownershipGates.has(root) ? root : null;
}

export function isKnownSourcePath(filePath) {
  const relative = path.relative(sourceRoot, path.resolve(filePath)).split(path.sep);
  if (relative[0] === '..') return true;
  if (retiredRoots.has(relative[0]) || relative.join('/') === 'common/gherkin.utils.ts') return false;
  if (relative.length === 1) return ['app.controller.ts', 'app.controller.spec.ts', 'app.module.ts', 'main.ts', 'vitest-compat.d.ts'].includes(relative[0]);
  return ['identity', 'test-management', 'test-execution', 'intelligence', 'platform', 'shared', 'common'].includes(relative[0]) || legacyRoots.has(relative[0]) || ownershipGates.has(relative[0]);
}

export function legacyOwner(filePath) {
  const relative = path.relative(sourceRoot, path.resolve(filePath)).split(path.sep);
  const first = relative[0];
  if (['identity', 'test-management', 'test-execution', 'intelligence', 'platform'].includes(first)) return first;
  if (first === 'common') {
    const subpath = relative.slice(1).join('/');
    if (/^(guards|decorators)\//.test(subpath) || subpath === 'scopes.ts') return 'identity';
    if (subpath.startsWith('services/ai-response-guardrail')) return 'intelligence';
    if (/^gherkin\.utils(?:\.spec)?\.ts$/.test(subpath)) return 'test-management';
    if (subpath.startsWith('crypto/')) return 'platform';
    if (['filters/', 'interceptors/'].some((prefix) => subpath.startsWith(prefix)) || /^security-headers(?:\.spec)?\.ts$/.test(subpath)) return 'platform';
    return 'shared';
  }
  return legacyRoots.get(first) ?? null;
}

export function legacyOwnerIssue(owner) {
  return {
    identity: 'ARCH-03',
    'test-management': 'ARCH-04',
    'test-execution': 'ARCH-05',
    intelligence: 'ARCH-06',
    platform: 'ARCH-07',
  }[owner];
}

export { backendRoot, sourceRoot };
