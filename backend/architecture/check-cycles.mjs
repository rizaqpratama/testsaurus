import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { resolveLocalImport } from './eslint-plugin.mjs';
import { legacyOwner } from './legacy-ownership.mjs';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(backendRoot, 'src');
export const contexts = ['identity', 'test-management', 'test-execution', 'intelligence', 'platform'];
const metadataImports = new Set(JSON.parse(fs.readFileSync(path.join(backendRoot, 'architecture/exceptions.json'), 'utf8')).exceptions
  .filter((entry) => entry.kind === 'metadata').map((entry) => JSON.stringify([entry.from, entry.import])));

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
    } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require')) && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0])) {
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

export function collectContextEdges(files = walk(sourceRoot)) {
  const edges = [];
  for (const importer of files) {
    // Test-only imports do not create runtime context dependencies; ESLint still checks their boundaries.
    if (/\.(?:spec|test)\.[cm]?tsx?$/.test(importer)) continue;
    const sourceContext = legacyOwner(importer);
    if (!contexts.includes(sourceContext)) continue;
    for (const specifier of importsFrom(importer)) {
      const relativeImporter = path.relative(backendRoot, importer).split(path.sep).join('/');
      if (metadataImports.has(JSON.stringify([relativeImporter, specifier]))) continue;
      const target = resolveLocalImport(importer, specifier);
      if (!target) continue;
      const targetContext = legacyOwner(target);
      if (targetContext === sourceContext || !contexts.includes(targetContext)) continue;
      edges.push({
        from: path.relative(backendRoot, importer).split(path.sep).join('/'),
        import: specifier,
        target: path.relative(backendRoot, target).split(path.sep).join('/'),
        sourceContext, targetContext,
      });
    }
  }
  return [...new Map(edges.map((edge) => [edgeKey(edge), edge])).values()];
}

export function buildContextGraph(files = walk(sourceRoot)) {
  return graphFromEdges(collectContextEdges(files));
}

export function graphFromEdges(edges) {
  const graph = new Map(contexts.map((context) => [context, new Set()]));
  for (const edge of edges) graph.get(edge.sourceContext).add(edge.targetContext);
  return graph;
}

export function findMigratedContextCycles(edges) {
  return findContextCycles(graphFromEdges(edges.filter((edge) => edge.from.startsWith(`src/${edge.sourceContext}/`))));
}

export function cyclicEdges(edges) {
  const cycles = findContextCycles(graphFromEdges(edges));
  const pairs = new Set(cycles.flatMap((cycle) => cycle.slice(0, -1).map((source, i) => `${source}:${cycle[i + 1]}`)));
  return edges.filter((edge) => pairs.has(`${edge.sourceContext}:${edge.targetContext}`));
}

const edgeKey = (edge) => JSON.stringify([edge.from, edge.import, edge.target, edge.sourceContext, edge.targetContext]);

export function findUnbaselinedEdges(edges, baseline) {
  const keys = new Set(baseline.map(edgeKey));
  return cyclicEdges(edges).filter((edge) => !keys.has(edgeKey(edge)));
}

function cycleKey(cycle) {
  const members = cycle.slice(0, -1);
  return members.map((_, index) => [...members.slice(index), ...members.slice(0, index)].join(' -> ')).sort()[0];
}

export function findUnbaselinedCycles(cycles, baselineCycles) {
  const baselineKeys = new Set(baselineCycles.map(cycleKey));
  return cycles.filter((cycle) => !baselineKeys.has(cycleKey(cycle)));
}

export function findStaleCycles(cycles, baselineCycles) {
  const currentKeys = new Set(cycles.map(cycleKey));
  return baselineCycles.filter((cycle) => !currentKeys.has(cycleKey(cycle)));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const edges = collectContextEdges();
  const migratedCycles = findMigratedContextCycles(edges);
  if (migratedCycles.length) {
    for (const cycle of migratedCycles) console.error(`Migrated context cycle cannot be baselined: ${cycle.join(' -> ')}`);
    process.exitCode = 1;
  }
  const edgeBaseline = JSON.parse(fs.readFileSync(path.join(backendRoot, 'architecture', 'cycle-edge-exceptions.json'), 'utf8')).exceptions;
  if (!Array.isArray(edgeBaseline) || edgeBaseline.some((edge) =>
    !['from', 'import', 'target', 'sourceContext', 'targetContext', 'reason', 'ownerIssue', 'removalCondition'].every((key) => typeof edge[key] === 'string' && edge[key].trim()) ||
    ['from', 'import', 'target'].some((key) => edge[key].includes('*')) ||
    !contexts.includes(edge.sourceContext) || !contexts.includes(edge.targetContext)
  )) throw new Error('Cycle edge exceptions require exact paths, contexts, reason, ownerIssue and removalCondition.');
  if (new Set(edgeBaseline.map(edgeKey)).size !== edgeBaseline.length) throw new Error('Duplicate cycle edge exceptions.');
  const currentCyclicKeys = new Set(cyclicEdges(edges).map(edgeKey));
  const stale = edgeBaseline.filter((entry) => !currentCyclicKeys.has(edgeKey(entry)));
  const added = findUnbaselinedEdges(edges, edgeBaseline);
  if (stale.length || added.length) {
    for (const edge of stale) console.error(`Remove stale cycle edge exception: ${edge.from} -> ${edge.import}`);
    for (const edge of added) console.error(`Unbaselined cyclic dependency: ${edge.from} -> ${edge.import} (${edge.target})`);
    process.exitCode = 1;
  }
  const cycles = findContextCycles(graphFromEdges(edges));
  const baselinePath = path.join(backendRoot, 'architecture', 'cycle-exceptions.json');
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8')).exceptions;
  if (!Array.isArray(baseline) || baseline.some((exception) =>
    !Array.isArray(exception.cycle) || exception.cycle.length < 2 || exception.cycle[0] !== exception.cycle.at(-1) ||
    !Array.isArray(exception.ownerIssues) || typeof exception.reason !== 'string' || typeof exception.removalCondition !== 'string'
  )) {
    throw new Error('Cycle exceptions must record a cycle, ownerIssues, reason, and removalCondition.');
  }
  const newCycles = findUnbaselinedCycles(cycles, baseline.map((exception) => exception.cycle));
  if (new Set(baseline.map((entry) => cycleKey(entry.cycle))).size !== baseline.length) {
    throw new Error('Duplicate cycle exceptions.');
  }
  const staleCycles = findStaleCycles(cycles, baseline.map((exception) => exception.cycle));
  for (const cycle of staleCycles) console.error(`Remove stale cycle exception: ${cycle.join(' -> ')}`);
  if (staleCycles.length) process.exitCode = 1;
  if (newCycles.length) {
    console.error(`Unbaselined architecture dependency cycle${newCycles.length === 1 ? '' : 's'} found:`);
    for (const cycle of newCycles) console.error(`  ${cycle.join(' -> ')}`);
    process.exitCode = 1;
  } else if (!process.exitCode) {
    console.log(`Architecture dependency graph passed (${cycles.length} documented legacy cycle${cycles.length === 1 ? '' : 's'}).`);
  }
}
