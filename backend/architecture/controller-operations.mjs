import path from 'node:path';
import ts from 'typescript';
import { sourceRoot, contextRoots } from './source-ownership.mjs';

const verbs = new Set(['Get', 'Post', 'Put', 'Patch', 'Delete', 'Options', 'Head', 'All', 'Search']);

// HTTP operations belong in <context>/features/<action>-<subject>/. Platform's only
// exception is a technical controller beside its HTTP mechanisms (health).
function isAllowedLocation(relative) {
  if (relative[0] === 'platform') return relative[1] === 'http' && relative.length === 3 && relative[2].endsWith('.controller.ts');
  return contextRoots.includes(relative[0]) && relative[1] === 'features' && relative.length >= 4;
}

/** HTTP-verb methods declared on a @Controller class outside a feature slice. There is no exception inventory: every operation is a slice. */
export function misplacedHttpOperations(source, file) {
  const relative = path.relative(sourceRoot, file).split(path.sep);
  if (/\.(spec|test)\.[cm]?tsx?$/.test(file) || isAllowedLocation(relative)) return [];
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const result = [];
  const calls = (node) => (ts.getDecorators(node) ?? []).map((decorator) => decorator.expression).filter(ts.isCallExpression);
  for (const statement of ast.statements) {
    if (!ts.isClassDeclaration(statement) || !calls(statement).some((call) => ts.isIdentifier(call.expression) && call.expression.text === 'Controller')) continue;
    for (const method of statement.members) {
      if (!ts.isMethodDeclaration(method) || !calls(method).some((call) => ts.isIdentifier(call.expression) && verbs.has(call.expression.text))) continue;
      result.push({ from: `src/${relative.join('/')}`, controller: statement.name?.text, method: method.name.getText(ast) });
    }
  }
  return result;
}
