import { validateExceptionBaseline } from './exception-baseline.mjs';
import { contextOwner, isKnownSourcePath } from './source-ownership.mjs';
import { misplacedHttpOperations } from './controller-operations.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';
import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import architecture from './eslint-plugin.mjs';
import { findContextCycles, findUnbaselinedCycles, findStaleCycles, importSpecifiers, findUnbaselinedEdges, findMigratedContextCycles } from './check-cycles.mjs';

test('cycle exceptions expire when the dependency is removed, independent of cycle rotation', () => {
  const current = [['identity', 'platform', 'identity']];
  const retired = ['test-management', 'platform', 'test-management'];
  assert.deepEqual(findStaleCycles(current, [['platform', 'identity', 'platform'], retired]), [retired]);
  assert.deepEqual(findStaleCycles([], current), current);
});

const backendRoot = path.resolve(import.meta.dirname, '..');
const sourceRoot = path.join(backendRoot, 'src');
const linter = new Linter({ configType: 'flat' });

function lint(code, relativePath) {
  const filename = path.join(sourceRoot, relativePath);
  return linter.verify(code, [{
    files: ['**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    },
    plugins: { testsaurus: architecture },
    rules: {
      'testsaurus/boundaries': 'error',
      'testsaurus/vertical-slices': 'error',
    },
  }], { filename });
}

test('allows a context to import another context public contract', () => {
  const messages = lint(
    "import type { Contract } from '../../../test-management/public/.gitkeep';",
    'test-execution/features/list-runs/list-runs.use-case.ts',
  );
  assert.equal(messages.length, 0);
});

test('rejects type-only imports and re-exports of another context internals', () => {
  const imported = lint(
    "import type { Project } from '../../../test-management/test-management.module';",
    'test-execution/features/list-runs/list-runs.use-case.ts',
  );
  assert.match(imported[0]?.message ?? '', /Cross-context imports must use/);

  const reexported = lint(
    "export * from '../../test-management/test-management.module';",
    'test-execution/public/index.ts',
  );
  assert.match(reexported[0]?.message ?? '', /Cross-context imports must use/);

  const aliased = lint(
    "import { Internal } from 'src/test-management/test-management.module';",
    'test-execution/features/list-runs/list-runs.use-case.ts',
  );
  assert.match(aliased[0]?.message ?? '', /Cross-context imports must use/);

  const dynamic = lint(
    "const internal = await import('../../../test-management/test-management.module');",
    'test-execution/features/list-runs/list-runs.use-case.ts',
  );
  assert.match(dynamic[0]?.message ?? '', /Cross-context imports must use/);

  const inlineType = lint(
    "type Internal = import('../../../test-management/test-management.module').Internal;",
    'test-execution/features/list-runs/list-runs.use-case.ts',
  );
  assert.match(inlineType[0]?.message ?? '', /Cross-context imports must use/);
  assert.deepEqual(
    importSpecifiers("type Internal = import('../../../test-management/test-management.module').Internal;"),
    ["../../../test-management/test-management.module"],
  );
});

test('rejects import assignments, resolves TypeScript .js substitutions, and blocks public internal re-exports', () => {
  const importEquals = lint(
    "import Internal = require('../../../test-management/test-management.module');",
    'test-execution/features/list-runs/list-runs.use-case.ts',
  );
  assert.match(importEquals[0]?.message ?? '', /Cross-context imports must use/);
  assert.deepEqual(importSpecifiers("import Internal = require('../../../test-management/test-management.module');"), [
    '../../../test-management/test-management.module',
  ]);

  const jsExtension = lint(
    "import { TestManagementModule } from '../../../test-management/test-management.module.js';",
    'test-execution/features/list-runs/list-runs.use-case.ts',
  );
  assert.match(jsExtension[0]?.message ?? '', /Cross-context imports must use/);

  const publicReexport = lint(
    "export { Project } from '../../test-management/domain/project.entity';",
    'test-management/public/index.ts',
  );
  assert.match(publicReexport[0]?.message ?? '', /Public contracts cannot re-export context internals/);
  const facadeImport = lint(
    "import { Project } from '../../test-management/domain/project.entity'; export interface ProjectContract { id: string; }",
    'test-management/public/index.ts',
  );
  assert.equal(facadeImport.length, 0);
  for (const code of [
    "import { Project } from '../../test-management/domain/project.entity'; export { Project };",
    "import { Project as InternalProject } from '../../test-management/domain/project.entity'; export { InternalProject as Project };",
    "export { Project }; import { Project } from '../../test-management/domain/project.entity';",
    "import { Project } from '../../test-management/domain/project.entity'; export default Project;",
    "import Projects = require('../../test-management/domain/project.entity'); export { Projects };",
    "export import Projects = require('../../test-management/domain/project.entity');",
    "import { Project } from '../../test-management/domain/project.entity'; export = Project;",
  ]) {
    const localReexport = lint(code, 'test-management/public/index.ts');
    assert.ok(localReexport.some(({ message }) => /Public contracts cannot re-export context internals/.test(message)), code);
  }
});

test('rejects one slice importing a sibling slice and domain importing feature code', () => {
  const sibling = lint(
    "import { Other } from '../.gitkeep';",
    'identity/features/create-user/create-user.use-case.ts',
  );
  assert.match(sibling[0]?.message ?? '', /cannot import another feature slice/);

  const domain = lint(
    "import { Operation } from '../features/.gitkeep';",
    'identity/domain/user.ts',
  );
  assert.match(domain[0]?.message ?? '', /domain code cannot depend on feature-slice/);

  const adapter = lint(
    "import { Adapter } from '../../adapters/.gitkeep';",
    'identity/features/create-user/create-user.use-case.ts',
  );
  assert.match(adapter[0]?.message ?? '', /cannot import adapter implementations/);
});

test('allows explicit Nest module composition and rejects business imports from Platform', () => {
  const composition = lint(
    "import { Module } from '@nestjs/common'; import { TestManagementModule } from '../test-management/test-management.module';",
    'test-execution/test-execution.module.ts',
  );
  assert.equal(composition.length, 0);

  const platform = lint(
    "import type { Contract } from '../../identity/public/.gitkeep';",
    'platform/storage/storage.service.ts',
  );
  assert.match(platform[0]?.message ?? '', /Platform is generic infrastructure/);

  const shared = lint(
    "import type { Contract } from '../identity/public/.gitkeep';",
    'shared/primitives.ts',
  );
  assert.match(shared[0]?.message ?? '', /shared must remain generic/);
});

test('allows an exact baseline exception and rejects a new cross-owner import', () => {
  const baseline = lint(
    "import { Project } from '../../test-management/domain/project.entity';",
    'intelligence/domain/ai-chat-session.entity.ts',
  );
  assert.equal(baseline.length, 0);

  const newImport = lint(
    "import { User } from '../../identity/domain/user.entity';",
    'intelligence/domain/new-operation.ts',
  );
  assert.match(newImport[0]?.message ?? '', /exact temporary exception/);

  const sharedCode = lint(
    "import { User } from '../identity/domain/user.entity';",
    'shared/generic.ts',
  );
  assert.match(sharedCode[0]?.message ?? '', /shared must remain generic/);

  const contextUsingPlatform = lint(
    "import { PaginationDto } from '../../../platform/public/pagination.dto';",
    'test-execution/features/list-runs/list-runs.use-case.ts',
  );
  assert.equal(contextUsingPlatform.length, 0);
});

test('enforces action-subject slice naming and execute(input) use-case entry points', () => {
  const valid = lint(
    'export class CreateUserUseCase { execute(input: unknown) { return input; } }',
    'identity/features/create-user/create-user.use-case.ts',
  );
  assert.equal(valid.length, 0);

  const invalid = lint(
    'export class CreateUserUseCase { run() {} }',
    'identity/features/create-user/create-account.use-case.ts',
  );
  assert.ok(invalid.some(({ message }) => /named after its slice/.test(message)));
  assert.ok(invalid.some(({ message }) => /must expose execute\(input\)/.test(message)));

  const noInput = lint(
    'export class CreateUserUseCase { execute() {} }',
    'identity/features/create-user/create-user.use-case.ts',
  );
  assert.ok(noInput.some(({ message }) => /must expose execute\(input\)/.test(message)));

  const platformFeature = lint(
    'export class RebuildCacheUseCase { execute(input: unknown) { return input; } }',
    'platform/features/rebuild-cache/rebuild-cache.use-case.ts',
  );
  assert.ok(platformFeature.some(({ message }) => /cannot own business feature slices/.test(message)));

  const misplacedUseCase = lint(
    'export class CreateUserUseCase { run() {} }',
    'identity/domain/create-user.use-case.ts',
  );
  assert.ok(misplacedUseCase.some(({ message }) => /must live inside features/.test(message)));
  assert.ok(misplacedUseCase.some(({ message }) => /must expose execute\(input\)/.test(message)));

  const misplacedController = lint(
    'export class CreateUserController {}',
    'identity/controllers/create-user.controller.ts',
  );
  assert.ok(misplacedController.some(({ message }) => /Controllers must live inside a feature slice/.test(message)));
});

test('detects cycles between public contracts and module-composition edges', () => {
  const graph = new Map([
    ['identity', new Set(['test-management'])],
    ['test-management', new Set(['test-execution'])],
    ['test-execution', new Set(['identity'])],
  ]);
  assert.deepEqual(findContextCycles(graph), [['identity', 'test-management', 'test-execution', 'identity']]);
});

test('finds an added cycle even when it overlaps an already visited cycle', () => {
  const graph = new Map([
    ['identity', new Set(['test-management'])],
    ['test-management', new Set(['platform'])],
    ['test-execution', new Set(['identity'])],
    ['intelligence', new Set(['identity'])],
    ['platform', new Set(['test-execution', 'intelligence'])],
  ]);
  const before = findContextCycles(graph);
  assert.deepEqual(findUnbaselinedCycles(before, before), []);
  graph.get('intelligence').add('test-execution');
  const after = findContextCycles(graph);
  assert.ok(after.length > before.length);
  const newCycles = findUnbaselinedCycles(after, before);
  assert.ok(newCycles.some((cycle) => cycle.includes('test-execution') && cycle.includes('intelligence')));
});

test('allows acyclic context dependencies', () => {
  const graph = new Map([
    ['identity', new Set()],
    ['test-management', new Set(['identity'])],
    ['test-execution', new Set(['test-management'])],
  ]);
  assert.deepEqual(findContextCycles(graph), []);
});

test('cycle scanner includes TypeScript import assignments and resolves .js substitutions', () => {
  assert.deepEqual(
    importSpecifiers("import Internal = require('../test-management/test-management.module.js');"),
    ['../test-management/test-management.module.js'],
  );
});


test('rejects a new file edge even when the context cycle is already accepted', () => {
  const first = { from: 'src/users/old.ts', import: '../test-management/domain/project.entity', target: 'src/test-management/domain/project.entity.ts', sourceContext: 'identity', targetContext: 'test-management' };
  const reverse = { from: 'src/projects/old.ts', import: '../identity/domain/user.entity', target: 'src/users/user.entity.ts', sourceContext: 'test-management', targetContext: 'identity' };
  const added = { ...first, from: 'src/users/new.ts' };
  assert.deepEqual(findUnbaselinedEdges([first, reverse], [first, reverse]), []);
  assert.deepEqual(findUnbaselinedEdges([first, reverse, added], [first, reverse]), [added]);
  assert.deepEqual(findUnbaselinedEdges([{ ...first, targetContext: 'platform' }], []), []);
  assert.deepEqual(findUnbaselinedEdges([first, reverse], [{ ...first, target: 'src/projects/other.ts' }, reverse]), [first]);
});


test('public contracts reject entity types nested in exported signatures', () => {
  for (const declaration of [
    'export interface Contract { get(): Promise<Project[]>; }',
    'export type Contract = { project: Project | null };',
    'export function get(): Promise<Project> { throw new Error(); }',
    'export class Facade { get(): Project { throw new Error(); } }',
    'export interface Contract extends Project {}',
  ]) {
    const messages = lint("import { Project } from '../../test-management/domain/project.entity'; " + declaration, 'test-management/public/catalog.ts');
    assert.ok(messages.some(({ message }) => /signatures cannot expose/.test(message)), declaration);
  }
  assert.deepEqual(lint("import { Project } from '../../test-management/domain/project.entity'; export class Facade { private get(): Project { throw new Error(); } getPublic(): { id: number } { return { id: 1 }; } }", 'test-management/public/catalog.ts'), []);
});


test('literal CommonJS require cannot bypass boundary or cycle scanning', () => {
  const code = "const internal = require('../../../test-management/test-management.module');";
  assert.ok(lint(code, 'test-execution/features/list-runs/list-runs.use-case.ts').some(({ message }) => /Cross-context imports/.test(message)));
  assert.deepEqual(importSpecifiers(code), ['../../../test-management/test-management.module']);
});


test('new business consumers can access only the public Platform surface', () => {
  assert.ok(lint("import { PlatformModule } from '../../../platform/platform.module';", 'identity/features/get-user/get-user.use-case.ts').some(({ message }) => /Cross-context imports/.test(message)));
  assert.deepEqual(lint("import { CredentialsCryptoService } from '../../../platform/public/credentials-crypto.service';", 'identity/features/get-user/get-user.use-case.ts'), []);
});

test('public capabilities must annotate return values instead of inferring internal entities', () => {
  const code = "import { Project } from '../../test-management/domain/project.entity'; export class Catalog { get() { return new Project(); } }";
  assert.ok(lint(code, 'test-management/public/catalog.ts').some(({ message }) => /explicit return types/.test(message)));
});

test('migrated context cycles cannot use the legacy cycle baseline', () => {
  const edges = [
    { from: 'src/identity/public/access.ts', sourceContext: 'identity', targetContext: 'test-management' },
    { from: 'src/test-management/test-management.module.ts', sourceContext: 'test-management', targetContext: 'identity' },
  ];
  assert.deepEqual(findMigratedContextCycles(edges), [['identity', 'test-management', 'identity']]);
  assert.deepEqual(findMigratedContextCycles([{ ...edges[0], from: 'src/common/guards/legacy.ts' }, edges[1]]), []);
});


test('an exact TypeORM metadata exception cannot authorize a repository lookup', () => {
  const importer = 'intelligence/domain/ai-chat-session.entity.ts';
  const specifier = '../../test-management/domain/project.entity';
  assert.deepEqual(lint(`import { Project } from '${specifier}'; class Session { @ManyToOne(() => Project) project: Project; }`, importer), []);
  assert.ok(lint(`import { Project } from '${specifier}'; const repo = dataSource.getRepository(Project);`, importer).some(({ message }) => /metadata exceptions cannot be used/.test(message)));
  assert.ok(lint(`const entity = require('${specifier}');`, importer).some(({ message }) => /only to static entity imports/.test(message)));
  assert.ok(lint(`import { Project } from '${specifier}'; class Session { @ManyToOne(() => load(Project)) project: Project; }`, importer).some(({ message }) => /metadata exceptions cannot be used/.test(message)));
});


test('new source roots cannot bypass ownership; only contexts, shared and the named root files are sources', () => {
  assert.ok(lint('export const operation = 1;', 'unassigned-business/operation.ts').some(({ message }) => /ownership must be assigned/.test(message)));
  for (const context of ['identity', 'test-management', 'test-execution', 'intelligence', 'platform']) {
    assert.equal(contextOwner(path.join(sourceRoot, context, 'domain/rule.ts')), context);
    assert.equal(isKnownSourcePath(path.join(sourceRoot, context, 'domain/rule.ts')), true);
  }
  assert.equal(contextOwner(path.join(sourceRoot, 'shared/primitives.ts')), null);
  assert.equal(isKnownSourcePath(path.join(sourceRoot, 'shared/primitives.ts')), true);
  for (const root of ['test-run-reports', 'review', 'automation-health-check', 'database', 'common']) {
    assert.equal(contextOwner(path.join(sourceRoot, root, 'new-operation.ts')), null, root);
    assert.equal(isKnownSourcePath(path.join(sourceRoot, root, 'new-operation.ts')), false, root);
  }
  assert.equal(isKnownSourcePath(path.join(sourceRoot, 'unlisted-root.ts')), false);
});

test('completed Identity and catalog migrations cannot reopen retired source roots', () => {
  for (const area of ['users', 'roles', 'projects', 'folders', 'test-cases', 'test-suites', 'tags', 'cucumber-import', 'coverage-reporting', 'project-job-plans']) {
    assert.equal(isKnownSourcePath(path.join(sourceRoot, area, 'new-operation.ts')), false);
    assert.ok(lint('export const operation = 1;', `${area}/new-operation.ts`).some(({ message }) => /ownership must be assigned/.test(message)));
  }
  assert.equal(isKnownSourcePath(path.join(sourceRoot, 'common/gherkin.utils.ts')), false);
});

test('exception baseline rejects duplicates, empty rationale and metadata exemptions in business use cases', () => {
  const valid = { from: 'src/legacy/owner.ts', import: '../identity/domain/user.entity', reason: 'Legacy coupling', ownerIssue: 'ARCH-03', removalCondition: 'Remove on migration' };
  assert.deepEqual(validateExceptionBaseline([valid]), [valid]);
  assert.throws(() => validateExceptionBaseline([valid, valid]), /Duplicate/);
  for (const entry of [{ ...valid, reason: ' ' }, { ...valid, from: 'src/../other.ts' }, { ...valid, kind: 'metadata' }, { ...valid, import: '../identity/*' }]) {
    assert.throws(() => validateExceptionBaseline([entry]), /require exact/);
  }
});


test('local aliases cannot hide internal types in public capability signatures', () => {
  const code = "import { Project } from '../../test-management/domain/project.entity'; type Hidden = Promise<Project[]>; export interface Contract { get(): Hidden; }";
  assert.ok(lint(code, 'test-management/public/catalog.ts').some(({ message }) => /signatures cannot expose/.test(message)));
  assert.ok(lint('export const lookup = () => 1;', 'identity/public/lookup.ts').some(({ message }) => /explicit return types/.test(message)));
  assert.deepEqual(lint('export const lookup = (): number => 1;', 'identity/public/lookup.ts'), []);
});

test('public contracts do not export persistence or SDK implementations', () => {
  for (const code of [
    "import { Repository } from 'typeorm'; export interface Contract { get(): Repository<unknown>; }",
    "export { DataSource } from 'typeorm';",
    "import { S3Client } from '@aws-sdk/client-s3'; export { S3Client };",
  ]) assert.ok(lint(code, 'identity/public/lookup.ts').length > 0, code);
});


test('retired flat business roots stay unknown and cannot reopen as sources', () => {
  for (const root of ['review', 'github', 'jira', 'dashboards', 'audit-log', 'project-job-plans', 'users', 'test-runs', 'ai-chat', 'database', 'storage', 'scheduler', 'common']) {
    assert.equal(isKnownSourcePath(path.join(sourceRoot, root, 'new-operation.ts')), false, root);
    assert.ok(lint('export const operation = 1;', `${root}/new-operation.ts`).some(({ message }) => /ownership must be assigned/.test(message)), root);
  }
});

test('use-case classes match their slice and request DTOs do not return to context-wide directories', () => {
  assert.ok(lint('export class AnotherOperationUseCase { execute(input: unknown) { return input; } }', 'identity/features/create-user/create-user.use-case.ts').some(({ message }) => /must match its slice/.test(message)));
  assert.ok(lint('export class CreateUserDto {}', 'identity/dto/create-user.dto.ts').some(({ message }) => /DTO directories/.test(message)));
});

test('HTTP operations are accepted only inside a context feature slice or Platform health', () => {
  const controller = "@Controller('projects') class ProjectsController { @Get() list() {} @Post() create() {} }";
  assert.deepEqual(misplacedHttpOperations(controller, path.join(sourceRoot, 'test-management/features/create-project/create-project.controller.ts')), []);
  assert.deepEqual(misplacedHttpOperations(controller, path.join(sourceRoot, 'platform/http/health.controller.ts')), []);
  assert.deepEqual(misplacedHttpOperations(controller, path.join(sourceRoot, 'test-management/features/create-project/create-project.controller.spec.ts')), []);
  for (const file of ['projects/projects.controller.ts', 'test-management/projects.controller.ts', 'test-management/domain/projects.controller.ts', 'test-management/features/create-project.controller.ts',
    'platform/features/health/health.controller.ts', 'platform/database/health.controller.ts', 'shared/projects.controller.ts', 'app.module.ts']) {
    assert.deepEqual(misplacedHttpOperations(controller, path.join(sourceRoot, file)).map(({ method }) => method), ['list', 'create'], file);
  }
  assert.deepEqual(misplacedHttpOperations("@Controller() class Worker { @Get() poll() {} }", path.join(sourceRoot, 'identity/domain/worker.ts')).map(({ controller: name }) => name), ['Worker']);
  assert.deepEqual(misplacedHttpOperations('class Helper { list() {} }', path.join(sourceRoot, 'identity/domain/helper.ts')), []);
});


test('production code cannot use a test fixture as an internal dependency bridge', () => {
  assert.ok(lint("import { modelCredentialsFixture } from '../../../../test/fixtures/model-credentials.fixture';", 'identity/features/create-user/create-user.use-case.ts').some(({ message }) => /cannot import test fixtures/.test(message)));
});


test('business consumers cannot bypass Identity credential custody through public crypto mechanics', () => {
  assert.ok(lint("import { CredentialsCryptoService } from '../../../platform/public/credentials-crypto.service';", 'intelligence/features/list-models/list-models.use-case.ts').some(({ message }) => /Credential custody belongs to Identity/.test(message)));
  assert.deepEqual(lint("import { ModelCredentialsFacade } from '../../../identity/public/model-credentials.facade';", 'intelligence/features/list-models/list-models.use-case.ts'), []);
});


test('business adapters cannot reintroduce direct model or integration credential environment lookups', () => {
  for (const code of ["config.get<string>('GOOGLE_API_KEY');", 'const key = process.env.OPENAI_API_KEY;', "const key = process.env['CUCUMBER_ACCESS_TOKEN'];"]) {
    assert.ok(lint(code, 'intelligence/adapters/provider.ts').some(({ message }) => /environment access belongs to Identity/.test(message)));
  }
  assert.deepEqual(lint("config.get<string>('GOOGLE_API_KEY');", 'identity/domain/credential-policy.ts'), []);
  assert.deepEqual(lint("config.get<string>('DATABASE_PASSWORD');", 'platform/database/config.ts'), []);
});


test('AppModule composes exactly the five context modules and nothing else', () => {
  const file = path.join(sourceRoot, 'app.module.ts');
  const ast = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const modules = [];
  ast.forEachChild(function visit(node) {
    if (ts.isDecorator(node) && ts.isCallExpression(node.expression) && node.expression.expression.getText(ast) === 'Module') modules.push(node.expression.arguments[0]);
    ts.forEachChild(node, visit);
  });
  assert.equal(modules.length, 1, 'app.module.ts declares exactly one @Module');
  const metadata = modules[0];
  assert.ok(ts.isObjectLiteralExpression(metadata));
  assert.deepEqual(metadata.properties.map((property) => property.name.getText(ast)), ['imports'], 'AppModule has no providers, controllers or exports');
  const imports = metadata.properties[0].initializer;
  assert.ok(ts.isArrayLiteralExpression(imports));
  assert.deepEqual(imports.elements.map((element) => element.getText(ast)).sort(),
    ['IdentityModule', 'IntelligenceModule', 'PlatformModule', 'TestExecutionModule', 'TestManagementModule']);
  const specifiers = ast.statements.filter(ts.isImportDeclaration).map((statement) => statement.moduleSpecifier.text).sort();
  assert.deepEqual(specifiers, ['./identity/identity.module', './intelligence/intelligence.module', './platform/platform.module',
    './test-execution/test-execution.module', './test-management/test-management.module', '@nestjs/common'], 'AppModule imports only Nest and the context root modules');
});

test('root files have an owner: AppModule imports only context root modules and main.ts only the public surfaces', () => {
  for (const context of ['identity', 'test-management', 'test-execution', 'intelligence', 'platform']) {
    assert.deepEqual(lint(`import { Module } from './${context}/${context}.module';`, 'app.module.ts'), [], context);
  }
  for (const specifier of ['./test-management/domain/project.entity', './platform/database/database.module', './platform/public/storage.module', './identity/public/auth.guard', './test-management/adapters/project-ownership.adapter']) {
    assert.ok(lint(`import { Internal } from '${specifier}';`, 'app.module.ts').some(({ message }) => /AppModule composes only the five context root modules/.test(message)), specifier);
  }
  assert.ok(lint("export * from './test-execution/test-execution.module';", 'app.module.ts').length === 0);
  assert.ok(lint("const lazy = await import('./test-execution/domain/test-run.entity');", 'app.module.ts').some(({ message }) => /AppModule composes only/.test(message)));

  for (const specifier of ['./app.module', './platform/public/http-behavior', './identity/public/scopes']) {
    assert.deepEqual(lint(`import { Thing } from '${specifier}';`, 'main.ts'), [], specifier);
  }
  for (const specifier of ['./platform/http/transform.interceptor', './platform/platform.module', './identity/identity.module', './identity/domain/user.entity', './test-management/public/catalog-cases.facade', './intelligence/domain/embedding/semantic-search.service']) {
    assert.ok(lint(`import { Thing } from '${specifier}';`, 'main.ts').some(({ message }) => /main.ts may import only app.module/.test(message)), specifier);
  }
});

test('retired root files and unknown root sources stay rejected', () => {
  assert.equal(isKnownSourcePath(path.join(sourceRoot, 'app.module.ts')), true);
  assert.equal(isKnownSourcePath(path.join(sourceRoot, 'main.ts')), true);
  assert.equal(isKnownSourcePath(path.join(sourceRoot, 'app.controller.ts')), false);
  assert.equal(isKnownSourcePath(path.join(sourceRoot, 'app.controller.spec.ts')), false);
  assert.ok(lint('export class AppController {}', 'app.controller.ts').some(({ message }) => /ownership must be assigned/.test(message)));
});

test('Platform may host technical controllers only beside its HTTP mechanisms', () => {
  assert.deepEqual(lint('export class HealthController {}', 'platform/http/health.controller.ts'), []);
  for (const file of ['platform/database/health.controller.ts', 'platform/public/health.controller.ts', 'platform/health.controller.ts']) {
    assert.ok(lint('export class HealthController {}', file).some(({ message }) => /Controllers must live inside a feature slice/.test(message)), file);
  }
  assert.ok(lint('export class RebuildCacheController {}', 'platform/features/rebuild-cache/rebuild-cache.controller.ts').some(({ message }) => /cannot own business feature slices/.test(message)));
});
