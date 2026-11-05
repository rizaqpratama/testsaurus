import path from 'node:path';
import ts from 'typescript';
import { sourceRoot, legacyOwner, legacyOwnerIssue, ownershipGateRoot } from './legacy-ownership.mjs';

const contexts = ['identity', 'test-management', 'test-execution', 'intelligence', 'platform', 'shared'];
const verbs = new Set(['Get', 'Post', 'Put', 'Patch', 'Delete', 'Options', 'Head', 'All', 'Search']);
const key = (operation) => JSON.stringify([operation.from, operation.controller, operation.method]);

export function legacyHttpOperations(source, file) {
  const relative = path.relative(sourceRoot, file).split(path.sep);
  if (contexts.includes(relative[0]) || /\.(spec|test)\.[cm]?tsx?$/.test(file)) return [];
  if (!legacyOwner(file) && !ownershipGateRoot(file)) return [];
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const result = [];
  const calls = (node) => (ts.getDecorators(node) ?? []).map((decorator) => decorator.expression).filter(ts.isCallExpression);
  for (const statement of ast.statements) {
    if (!ts.isClassDeclaration(statement) || !calls(statement).some((call) => ts.isIdentifier(call.expression) && call.expression.text === 'Controller')) continue;
    for (const method of statement.members) {
      if (!ts.isMethodDeclaration(method) || !calls(method).some((call) => ts.isIdentifier(call.expression) && verbs.has(call.expression.text))) continue;
      result.push({ from: `src/${relative.join('/')}`, controller: statement.name?.text, method: method.name.getText(ast),
        ownerIssue: legacyOwnerIssue(legacyOwner(file)) ?? 'ARCH-07', reason: 'Existing legacy HTTP operation; new operations belong in a context feature slice.',
        removalCondition: 'Remove this entry when the owning controller operation migrates to its context feature slice.' });
    }
  }
  return result;
}

export function compareLegacyOperations(actual, baseline) {
  if (!Array.isArray(baseline) || baseline.some((entry) => ['from', 'controller', 'method', 'ownerIssue', 'reason', 'removalCondition'].some((field) => typeof entry?.[field] !== 'string' || !entry[field].trim() || entry[field].includes('*')))) {
    throw new Error('Legacy operation exceptions require exact paths, controllers, methods, owners and removal conditions.');
  }
  const allowed = new Set(baseline.map(key));
  if (allowed.size !== baseline.length) throw new Error('Duplicate legacy operation exceptions.');
  const current = new Set(actual.map(key));
  return { added: actual.filter((entry) => !allowed.has(key(entry))), stale: baseline.filter((entry) => !current.has(key(entry))) };
}
