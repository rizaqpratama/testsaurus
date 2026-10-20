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

const files = walk(sourceRoot);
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
