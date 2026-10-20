import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { resolveLocalImport } from './eslint-plugin.mjs';
import { legacyOwner } from './legacy-ownership.mjs';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(backendRoot, 'src');
export const contexts = ['identity', 'test-management', 'test-execution', 'intelligence', 'platform'];

function walk(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return walk(filePath);
    return /\.(?:ts|tsx|mts|cts)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [filePath] : [];
  });
}

export function importSpecifiers(sourceText, fileName = '<source>') {
  const sourceFile = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true);
  const found = [];
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      found.push(node.moduleSpecifier.text);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      found.push(node.argument.literal.text);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference) &&
      node.moduleReference.expression && ts.isStringLiteral(node.moduleReference.expression)) {
      found.push(node.moduleReference.expression.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0])) {
      found.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return found;
}

function importsFrom(filePath) {
  return importSpecifiers(fs.readFileSync(filePath, 'utf8'), filePath);
}

export function findContextCycles(graph) {
  const cycles = [];
  const emitted = new Set();

  function visit(start, node, path) {
    for (const next of graph.get(node) ?? []) {
      if (next === start) {
        const cycle = [...path, start];
        const members = cycle.slice(0, -1);
        const key = members.map((_, index) => [...members.slice(index), ...members.slice(0, index)].join(' -> ')).sort()[0];
        if (!emitted.has(key)) {
          emitted.add(key);
          cycles.push(cycle);
        }
      } else if (!path.includes(next)) {
        visit(start, next, [...path, next]);
      }
    }
  }

  for (const node of graph.keys()) visit(node, node, [node]);
  return cycles;
}

export function buildContextGraph(files = walk(sourceRoot)) {
  const graph = new Map(contexts.map((context) => [context, new Set()]));
  for (const importer of files) {
    const sourceRelative = path.relative(sourceRoot, importer).split(path.sep);
    const sourceContext = contexts.includes(sourceRelative[0]) ? sourceRelative[0] : legacyOwner(importer);
    if (!graph.has(sourceContext)) continue;
    for (const specifier of importsFrom(importer)) {
      const target = resolveLocalImport(importer, specifier);
      if (!target) continue;
      const targetRelative = path.relative(sourceRoot, target).split(path.sep);
      const targetContext = contexts.includes(targetRelative[0]) ? targetRelative[0] : legacyOwner(target);
      if (targetContext !== sourceContext && graph.has(targetContext)) graph.get(sourceContext).add(targetContext);
    }
  }
  return graph;
}

function cycleKey(cycle) {
  const members = cycle.slice(0, -1);
  return members.map((_, index) => [...members.slice(index), ...members.slice(0, index)].join(' -> ')).sort()[0];
}

export function findUnbaselinedCycles(cycles, baselineCycles) {
  const baselineKeys = new Set(baselineCycles.map(cycleKey));
  return cycles.filter((cycle) => !baselineKeys.has(cycleKey(cycle)));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const cycles = findContextCycles(buildContextGraph(walk(sourceRoot)));
  const baselinePath = path.join(backendRoot, 'architecture', 'cycle-exceptions.json');
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8')).exceptions;
  if (!Array.isArray(baseline) || baseline.some((exception) =>
    !Array.isArray(exception.cycle) || exception.cycle.length < 2 || exception.cycle[0] !== exception.cycle.at(-1) ||
    !Array.isArray(exception.ownerIssues) || typeof exception.reason !== 'string' || typeof exception.removalCondition !== 'string'
  )) {
    throw new Error('Cycle exceptions must record a cycle, ownerIssues, reason, and removalCondition.');
  }
  const newCycles = findUnbaselinedCycles(cycles, baseline.map((exception) => exception.cycle));
  if (newCycles.length) {
    console.error(`Unbaselined architecture dependency cycle${newCycles.length === 1 ? '' : 's'} found:`);
    for (const cycle of newCycles) console.error(`  ${cycle.join(' -> ')}`);
    process.exitCode = 1;
  } else {
    console.log(`Architecture dependency graph passed (${cycles.length} documented legacy cycle${cycles.length === 1 ? '' : 's'}).`);
  }
}
