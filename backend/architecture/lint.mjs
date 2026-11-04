import { legacyHttpOperations, compareLegacyOperations } from './legacy-operations.mjs';
import { importSpecifiers } from './check-cycles.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(backendRoot, 'src');
function walk(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return walk(filePath);
    return /\.(?:ts|tsx|mts|cts)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [filePath] : [];
  });
}

const baseline = JSON.parse(fs.readFileSync(path.join(backendRoot, 'architecture/exceptions.json'), 'utf8')).exceptions;
for (const entry of baseline) {
  const file = path.join(backendRoot, entry.from);
  if (!fs.existsSync(file) || !importSpecifiers(fs.readFileSync(file, 'utf8'), file).includes(entry.import)) {
    throw new Error(`Stale architecture import exception: ${entry.from} -> ${entry.import}`);
  }
}

const files = walk(sourceRoot);
const operations = files.flatMap((file) => legacyHttpOperations(fs.readFileSync(file, 'utf8'), file));
const operationBaseline = JSON.parse(fs.readFileSync(path.join(backendRoot, 'architecture/legacy-operation-exceptions.json'), 'utf8')).exceptions;
const operationChanges = compareLegacyOperations(operations, operationBaseline);
if (operationChanges.added.length || operationChanges.stale.length) {
  for (const entry of operationChanges.added) console.error(`New legacy HTTP operation must be a context slice: ${entry.from} ${entry.controller}.${entry.method}`);
  for (const entry of operationChanges.stale) console.error(`Remove stale legacy operation exception: ${entry.from} ${entry.controller}.${entry.method}`);
  process.exit(1);
}

if (!files.length) {
  console.log('Architecture ESLint passed: no context or shared TypeScript files yet.');
  process.exit(0);
}

const eslint = new ESLint({ overrideConfigFile: path.join(backendRoot, 'eslint.config.mjs') });
const results = await eslint.lintFiles(files.map((filePath) => path.relative(backendRoot, filePath)));
// Existing legacy files carry unrelated eslint-disable comments. Boundary rules
// cannot be disabled because inline config is off; omit only ESLint's notices
// that those unrelated comments are ignored.
const relevantResults = results.map((result) => {
  const messages = result.messages.filter((message) =>
    !message.message.includes("has no effect because you have 'noInlineConfig' setting")
  );
  return {
    ...result,
    messages,
    errorCount: messages.filter((message) => message.severity === 2).length,
    warningCount: messages.filter((message) => message.severity === 1).length,
  };
});
const formatter = await eslint.loadFormatter('stylish');
const output = formatter.format(relevantResults);
if (output) process.stdout.write(output);
const errors = relevantResults.reduce((sum, result) => sum + result.errorCount, 0);
const warnings = relevantResults.reduce((sum, result) => sum + result.warningCount, 0);
if (errors || warnings) process.exitCode = 1;
else console.log(`Architecture ESLint passed (${files.length} files).`);
