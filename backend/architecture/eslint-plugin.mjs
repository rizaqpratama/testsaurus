import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { legacyOwner } from './legacy-ownership.mjs';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(backendRoot, 'src');
const tsconfigPath = path.join(backendRoot, 'tsconfig.json');
const tsconfig = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
const compilerOptions = tsconfig.error
  ? {}
  : ts.parseJsonConfigFileContent(tsconfig.config, ts.sys, backendRoot, undefined, tsconfigPath).options;
const moduleResolutionCache = ts.createModuleResolutionCache(backendRoot, (value) => value, compilerOptions);
const contexts = [
  'identity',
  'test-management',
  'test-execution',
  'intelligence',
  'platform',
];

function candidatesFor(base) {
  const extensions = ['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs'];
  return [base, ...extensions.map((extension) => `${base}${extension}`), ...extensions.map((extension) => path.join(base, `index${extension}`))];
}

export function resolveLocalImport(importer, specifier) {
  const typescriptResolution = ts.resolveModuleName(specifier, importer, compilerOptions, ts.sys, moduleResolutionCache).resolvedModule?.resolvedFileName;
  if (typescriptResolution && fs.existsSync(typescriptResolution)) return path.resolve(typescriptResolution);
  const roots = [];
  if (specifier.startsWith('.')) roots.push(path.resolve(path.dirname(importer), specifier));

  const paths = compilerOptions.paths ?? {};
  const baseUrl = compilerOptions.baseUrl ?? backendRoot;
  for (const [pattern, replacements] of Object.entries(paths)) {
    const wildcardIndex = pattern.indexOf('*');
    const prefix = wildcardIndex === -1 ? pattern : pattern.slice(0, wildcardIndex);
    const suffix = wildcardIndex === -1 ? '' : pattern.slice(wildcardIndex + 1);
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix) || specifier.length < prefix.length + suffix.length) continue;
    const wildcard = specifier.slice(prefix.length, specifier.length - suffix.length || undefined);
    for (const replacement of replacements) {
      const mapped = replacement.replace('*', wildcard);
      roots.push(path.resolve(baseUrl, mapped));
    }
  }

  if (specifier.startsWith('@/')) roots.push(path.join(sourceRoot, specifier.slice(2)));
  if (specifier.startsWith('src/')) roots.push(path.join(sourceRoot, specifier.slice(4)));
  if (specifier.startsWith('backend/src/')) roots.push(path.join(sourceRoot, specifier.slice('backend/src/'.length)));

  for (const root of roots) {
    for (const candidate of candidatesFor(root)) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return path.resolve(candidate);
    }
  }

  return null;
}

function classify(filePath) {
  const relative = path.relative(sourceRoot, filePath).split(path.sep);
  if (relative[0] === 'shared') return { kind: 'shared', layers: relative.slice(1) };
  if (contexts.includes(relative[0])) {
    return { kind: 'context', context: relative[0], layers: relative.slice(1) };
  }
  return null;
}

function isFeaturePath(layers) {
  return layers[0] === 'features' && layers.length >= 2;
}

function isPublicPath(layers) {
  return layers[0] === 'public' && layers.length >= 2;
}

function isRootModule(filePath, context) {
  return filePath === path.join(sourceRoot, context, `${context}.module.ts`);
}

const exceptionsPath = path.join(backendRoot, 'architecture', 'exceptions.json');
const exceptions = JSON.parse(fs.readFileSync(exceptionsPath, 'utf8')).exceptions;
if (!Array.isArray(exceptions) || exceptions.some((entry) =>
  !entry || typeof entry.from !== 'string' || typeof entry.import !== 'string' ||
  typeof entry.reason !== 'string' || typeof entry.ownerIssue !== 'string' || typeof entry.removalCondition !== 'string' ||
  entry.from.includes('*') || entry.import.includes('*') ||
  (entry.kind === 'metadata' && !(entry.from.endsWith('.entity.ts') || entry.from === 'src/database/database.config.ts'))
)) {
  throw new Error('Architecture exceptions must be exact imports with from, import, reason, ownerIssue, and removalCondition fields.');
}

function exceptionFor(importer, specifier) {
  const from = path.relative(backendRoot, importer).split(path.sep).join('/');
  return exceptions.find((exception) => exception.from === from && exception.import === specifier);
}

function boundaryMessage(importer, specifier, target, isReexport = false) {
  const source = classify(importer);
  const destination = classify(target);
  if (exceptionFor(importer, specifier)) return null;

  const destinationOwner = destination?.kind === 'context' ? destination.context : destination?.kind === 'shared' ? null : legacyOwner(target);
  const sourceOwner = source?.kind === 'context' ? source.context : source?.kind === 'shared' ? null : legacyOwner(importer);
  if (isReexport && source?.kind === 'context' && isPublicPath(source.layers) && destinationOwner === source.context &&
      !(destination?.kind === 'context' && isPublicPath(destination.layers))) {
    return 'Public contracts cannot re-export context internals; define the contract in public/ and keep implementation imports inside its facade.';
  }
  if (source?.kind === 'shared' && destinationOwner) {
    return 'backend/src/shared must remain generic and cannot depend on business-context or infrastructure code.';
  }

  if (!sourceOwner || !destinationOwner) return null;

  const sourceFeature = isFeaturePath(source?.layers ?? []);
  const targetFeature = isFeaturePath(destination?.layers ?? []);

  if (sourceOwner === 'platform' && destinationOwner !== 'platform' && destinationOwner !== 'shared') {
    return 'Platform is generic infrastructure and cannot depend on business contexts.';
  }

  if (sourceOwner === 'shared' && destinationOwner !== 'shared') {
    return 'Generic shared code cannot depend on business-context or infrastructure implementations.';
  }

  if (sourceOwner !== destinationOwner) {
    if (destinationOwner === 'shared' || (destination?.kind === 'context' && isPublicPath(destination.layers))) return null;
    if (source?.kind === 'context' && destination?.kind === 'context' && isRootModule(importer, sourceOwner) && isRootModule(target, destinationOwner)) return null;
    return `Cross-context imports must use ${destinationOwner}/public or the owning context module for Nest composition; legacy internals require an exact temporary exception.`;
  }

  if (!source || !destination) return null;

  if (sourceFeature && targetFeature && source.layers[1] !== destination.layers[1]) {
    return 'A feature slice cannot import another feature slice; move stable same-context concepts to domain or expose a public capability.';
  }

  if (sourceFeature && destination.layers[0] === 'adapters') {
    return 'Feature slices cannot import adapter implementations; depend on a meaningful port and register the adapter at the context boundary.';
  }

  if ((source.layers[0] === 'domain' || source.layers[0] === 'adapters' || source.layers[0] === 'ports') && targetFeature) {
    return `${source.layers[0]} code cannot depend on feature-slice implementation.`;
  }

  if (source.layers[0] === 'domain' && destination.layers[0] === 'adapters') {
    return 'Domain code cannot depend on adapters; keep the dependency direction inside the context.';
  }

  return null;
}

function importSourceNodes(node) {
  return [
    ...(node.type === 'ImportDeclaration' && node.source ? [node.source] : []),
    ...(node.type === 'ExportNamedDeclaration' && node.source ? [node.source] : []),
    ...(node.type === 'ExportAllDeclaration' && node.source ? [node.source] : []),
    ...(node.type === 'TSImportType' && (node.source ?? node.parameter) ? [node.source ?? node.parameter] : []),
    ...(node.type === 'TSImportEqualsDeclaration' && node.moduleReference?.type === 'TSExternalModuleReference' && node.moduleReference.expression
      ? [node.moduleReference.expression] : []),
  ];
}

const boundaries = {
  meta: {
    type: 'problem',
    docs: { description: 'enforce Testsaurus bounded-context and vertical-slice boundaries' },
    schema: [],
    messages: { violation: '{{message}} ({{specifier}})' },
  },
  create(context) {
    const importer = path.resolve(context.filename ?? context.getFilename());
    const importedBindings = new Map();
    const metadataBindings = new Set();
    function check(sourceNode, isReexport = false) {
      if (typeof sourceNode.value !== 'string') return;
      const exception = exceptionFor(importer, sourceNode.value);
      if (exception?.kind === 'metadata' && sourceNode.parent?.type !== 'ImportDeclaration') {
        context.report({ node: sourceNode, messageId: 'violation', data: {
          message: 'Metadata exceptions apply only to static entity imports', specifier: sourceNode.value,
        } });
        return;
      }
      const target = resolveLocalImport(importer, sourceNode.value);
      if (!target) return;
      const message = boundaryMessage(importer, sourceNode.value, target, isReexport);
      if (message) context.report({ node: sourceNode, messageId: 'violation', data: { message, specifier: sourceNode.value } });
    }
    function checkMetadataIdentifier(node) {
      if (!metadataBindings.has(node.name)) return;
      if (['ImportSpecifier', 'ImportDefaultSpecifier', 'ImportNamespaceSpecifier'].includes(node.parent?.type)) return;
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (['TSTypeReference', 'TSTypeQuery', 'TSQualifiedName'].includes(parent.type)) return;
      }
      const arrow = node.parent;
      const call = arrow?.parent;
      if (arrow?.type === 'ArrowFunctionExpression' && arrow.body === node && call?.type === 'CallExpression' &&
          call.arguments[0] === arrow && ['ManyToOne', 'OneToMany', 'ManyToMany', 'OneToOne'].includes(call.callee?.name) &&
          call.parent?.type === 'Decorator') return;
      const array = node.parent;
      const property = array?.parent;
      if (importer === path.join(sourceRoot, 'database/database.config.ts') && array?.type === 'ArrayExpression' &&
          ((property?.type === 'Property' && property.key?.name === 'entities') ||
           (property?.type === 'VariableDeclarator' && property.id?.name === 'DATABASE_ENTITIES'))) return;
      context.report({ node, messageId: 'violation', data: {
        message: 'Entity metadata exceptions cannot be used for business persistence access', specifier: node.name,
      } });
    }
    function trackImportedBinding(localName, sourceNode) {
      if (!sourceNode || typeof sourceNode.value !== 'string') return;
      const target = resolveLocalImport(importer, sourceNode.value);
      if (!target) return;
      const source = classify(importer);
      const destination = classify(target);
      const destinationOwner = destination?.kind === 'context' ? destination.context : destination?.kind === 'shared' ? null : legacyOwner(target);
      if (source?.kind !== 'context' || !isPublicPath(source.layers) || destinationOwner !== source.context ||
          (destination?.kind === 'context' && isPublicPath(destination.layers))) return;
      importedBindings.set(localName, { sourceNode, specifier: sourceNode.value, target });
    }
    function checkPublicSignature(node) {
      const source = classify(importer);
      if (source?.kind !== 'context' || !isPublicPath(source.layers)) return;
      const visited = new Set();
      function visit(value) {
        if (!value || typeof value !== 'object' || visited.has(value)) return;
        visited.add(value);
        if (value.accessibility === 'private' || value.accessibility === 'protected') return;
        if ((value.type === 'MethodDefinition' && value.kind !== 'constructor' && !value.value.returnType) ||
            (value.type === 'FunctionDeclaration' && !value.returnType)) {
          context.report({ node: value, messageId: 'violation', data: {
            message: 'Public capabilities require explicit return types so inferred internal types cannot escape',
            specifier: path.relative(sourceRoot, importer),
          } });
        }
        if (value.type === 'Identifier' && importedBindings.has(value.name)) {
          context.report({ node: value, messageId: 'violation', data: {
            message: 'Public contract signatures cannot expose context internals; declare explicit public data types',
            specifier: importedBindings.get(value.name).specifier,
          } });
          return;
        }
        for (const [key, child] of Object.entries(value)) {
          if (['parent', 'loc', 'range', 'body', 'decorators'].includes(key)) continue;
          if (Array.isArray(child)) child.forEach(visit);
          else visit(child);
        }
        // Class/interface bodies contain signatures; executable method bodies do not.
        if (value.type === 'ClassDeclaration' || value.type === 'TSInterfaceDeclaration') {
          for (const member of value.body.body) visit(member);
        }
      }
      visit(node);
    }
    function checkLocalExports(node) {
      function checkName(localName, reportNode) {
        const imported = importedBindings.get(localName);
        if (!imported) return;
        const message = boundaryMessage(importer, imported.specifier, imported.target, true);
        if (message) context.report({ node: reportNode, messageId: 'violation', data: { message, specifier: imported.specifier } });
      }
      if (node.type === 'ExportNamedDeclaration' && !node.source) {
        for (const specifier of node.specifiers ?? []) checkName(specifier.local?.name ?? specifier.local?.value, specifier);
      } else if (node.type === 'ExportDefaultDeclaration' && node.declaration?.type === 'Identifier') {
        checkName(node.declaration.name, node.declaration);
      } else if (node.type === 'TSExportAssignment' && node.expression?.type === 'Identifier') {
        checkName(node.expression.name, node.expression);
      }
    }
    return {
      ImportDeclaration(node) {
        importSourceNodes(node).forEach(check);
        for (const specifier of node.specifiers ?? []) {
          trackImportedBinding(specifier.local.name, node.source);
          if (exceptionFor(importer, node.source.value)?.kind === 'metadata') metadataBindings.add(specifier.local.name);
        }
      },
      ExportNamedDeclaration(node) {
        if (node.source) importSourceNodes(node).forEach((sourceNode) => check(sourceNode, true));
      },
      ExportAllDeclaration: (node) => importSourceNodes(node).forEach((sourceNode) => check(sourceNode, true)),
      TSImportType: (node) => importSourceNodes(node).forEach(check),
      TSImportEqualsDeclaration(node) {
        const isExport = Boolean(node.isExport || node.parent?.type === 'ExportNamedDeclaration');
        importSourceNodes(node).forEach((sourceNode) => check(sourceNode, isExport));
        if (!isExport && node.moduleReference?.type === 'TSExternalModuleReference') {
          trackImportedBinding(node.id.name, node.moduleReference.expression);
        }
      },
      'Program:exit'(program) {
        // Collect first so local exports are checked regardless of statement order.
        for (const statement of program.body) {
          if (statement.type === 'ImportDeclaration') {
            for (const specifier of statement.specifiers ?? []) trackImportedBinding(specifier.local.name, statement.source);
          } else if (statement.type === 'TSImportEqualsDeclaration' && !statement.isExport &&
              statement.moduleReference?.type === 'TSExternalModuleReference') {
            trackImportedBinding(statement.id.name, statement.moduleReference.expression);
          }
        }
        for (const statement of program.body) {
          checkLocalExports(statement);
          if ((statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration') && statement.declaration) {
            checkPublicSignature(statement.declaration);
          }
        }
      },
      Identifier: checkMetadataIdentifier,
      ImportExpression(node) { check(node.source); },
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'require' && node.arguments.length === 1) check(node.arguments[0]);
      },
    };
  },
};

const verticalSlices = {
  meta: {
    type: 'problem',
    docs: { description: 'enforce feature-slice layout and use-case entrypoint conventions' },
    schema: [],
    messages: {
      misplaced: 'Business feature files must live inside a named features/<action>-<subject>/ slice.',
      misplacedUseCase: 'Use-case classes and *.use-case.ts files must live inside features/<action>-<subject>/.',
      misplacedController: 'Controllers must live inside a feature slice.',
      useCaseName: 'A use-case file must be named after its slice: {{expected}}.',
      missingExecute: 'Use-case classes must expose execute(input) as their operation entry point.',
      platformFeature: 'Platform provides generic infrastructure and cannot own business feature slices.',
    },
  },
  create(context) {
    const filename = path.resolve(context.filename ?? context.getFilename());
    const source = classify(filename);
    if (source?.kind !== 'context') return {};
    const inFeatures = source.layers[0] === 'features';
    const slice = source.layers[1];
    const validSlice = typeof slice === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(slice);
    const expected = validSlice ? `${slice}.use-case.ts` : '';
    const basename = path.basename(filename);
    return {
      Program(node) {
        if (inFeatures && source.context === 'platform') {
          context.report({ node, messageId: 'platformFeature' });
          return;
        }
        if (inFeatures && (!validSlice || source.layers.length < 3)) context.report({ node, messageId: 'misplaced' });
        if (inFeatures && basename.endsWith('.use-case.ts') && basename !== expected) {
          context.report({ node, messageId: 'useCaseName', data: { expected } });
        }
        if (!inFeatures && basename.endsWith('.use-case.ts')) context.report({ node, messageId: 'misplacedUseCase' });
        if (source.layers.includes('controllers') && !inFeatures) context.report({ node, messageId: 'misplacedController' });
      },
      'ClassDeclaration:exit'(node) {
        const className = node.id?.name ?? '';
        if (className.endsWith('Controller') && (!inFeatures || source.layers.length < 3) && !source.layers.includes('controllers')) {
          context.report({ node, messageId: 'misplacedController' });
        }
        if (className.endsWith('UseCase')) {
          if ((!inFeatures || source.layers.length < 3 || !validSlice) && !basename.endsWith('.use-case.ts')) {
            context.report({ node, messageId: 'misplacedUseCase' });
          }
          const hasExecute = node.body.body.some((member) =>
            member.type === 'MethodDefinition' && member.key?.name === 'execute' && member.value.params.length >= 1
          );
          if (!hasExecute) context.report({ node, messageId: 'missingExecute' });
        }
      },
    };
  },
};

export default { rules: { boundaries, 'vertical-slices': verticalSlices } };
