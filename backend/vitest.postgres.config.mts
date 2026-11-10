import { defineConfig, type Plugin } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';
import ts from 'typescript';

// TypeORM entities need `emitDecoratorMetadata`, which esbuild (vitest's default
// transform) does not emit. Specs that boot a real DataSource run through this
// config:  TRASH_TEST_DATABASE_URL=... npx vitest --config vitest.postgres.config.mts run
const decoratorMetadata = (): Plugin => {
  // A type-aware emit: single-file transpilation cannot tell `Status` (a string
  // union imported from another package) from a class, so it records `Object`.
  const configPath = ts.findConfigFile(process.cwd(), ts.sys.fileExists, 'tsconfig.json')!;
  const parsed = ts.getParsedCommandLineOfConfigFile(configPath, {
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Node10,
    target: ts.ScriptTarget.ES2022, sourceMap: true, inlineSources: true,
  }, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined })!;
  const versions = new Map<string, number>();
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => parsed.fileNames,
    getScriptVersion: (file) => String(versions.get(file) ?? 0),
    getScriptSnapshot: (file) => (ts.sys.fileExists(file) ? ts.ScriptSnapshot.fromString(ts.sys.readFile(file)!) : undefined),
    getCurrentDirectory: () => process.cwd(),
    getCompilationSettings: () => parsed.options,
    getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  };
  const service = ts.createLanguageService(host, ts.createDocumentRegistry());
  return {
    name: 'ts-decorator-metadata',
    enforce: 'pre',
    transform(_code, id) {
      if (!id.endsWith('.ts') || id.includes('node_modules')) return null;
      if (!parsed.fileNames.includes(id)) {
        // Outside this package (the aliased shared sources): no decorators to type.
        const plain = ts.transpileModule(ts.sys.readFile(id)!, {
          fileName: id,
          compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, sourceMap: true },
        });
        return { code: plain.outputText, map: plain.sourceMapText ?? null };
      }
      const output = service.getEmitOutput(id);
      const js = output.outputFiles.find((file) => file.name.endsWith('.js'));
      const map = output.outputFiles.find((file) => file.name.endsWith('.js.map'));
      return js ? { code: js.text, map: map?.text ?? null } : null;
    },
  };
};

export default defineConfig({
  plugins: [decoratorMetadata()],
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.postgres.spec.ts', 'test/test-case-trash.postgres.spec.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
  resolve: {
    alias: {
      '@testsaurus/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
    },
  },
});
