import { Logger as TypeOrmLogger, QueryRunner } from 'typeorm';
import { Logger } from '@nestjs/common';

const logger = new Logger('Query');

/**
 * Walks up the call stack and returns the first frame that originates from
 * our application source (contains "/src/" and is not inside node_modules).
 * Returns a formatted "ClassName.methodName (file:line)" string, or null.
 */
function resolveCallerFromStack(): string | null {
  const stack = new Error().stack ?? '';
  const frames = stack.split('\n').slice(1); // drop "Error" header line

  for (const frame of frames) {
    const trimmed = frame.trim();

    // Skip internals: node_modules, node: built-ins, TypeORM, anonymous frames
    if (
      trimmed.includes('node_modules') ||
      trimmed.startsWith('at node:') ||
      trimmed.includes('query.logger') ||
      trimmed.includes('(node:') ||
      !trimmed.startsWith('at ')
    ) {
      continue;
    }

    // Match:  at [async] ClassName.methodName (/abs/path/to/file.ts:line:col)
    const named = trimmed.match(/^at\s+(?:async\s+)?([\w$.]+)\.([\w$]+)\s+\((.+):(\d+):\d+\)$/);
    if (named) {
      const [, className, method, filePath, line] = named;
      const short = filePath
        .replace(/^.*[/\\]src[/\\]/, 'src/')
        .replace(/^.*[/\\]dist[/\\]/, 'dist/')
        .replace(/\\/g, '/');
      return `${className}.${method} (${short}:${line})`;
    }

    // Match:  at /abs/path/to/file.ts:line:col  (anonymous / top-level)
    const anon = trimmed.match(/^at\s+(.+):(\d+):\d+$/);
    if (anon) {
      const [, filePath, line] = anon;
      if (filePath.includes('node_modules') || filePath.startsWith('node:')) continue;
      const short = filePath
        .replace(/^.*[/\\]src[/\\]/, 'src/')
        .replace(/^.*[/\\]dist[/\\]/, 'dist/')
        .replace(/\\/g, '/');
      return `${short}:${line}`;
    }
  }

  return null;
}

export class QueryLogger implements TypeOrmLogger {
  logQuery(query: string, parameters?: unknown[], _runner?: QueryRunner) {
    const caller = resolveCallerFromStack();
    const params = parameters?.length
      ? ` -- params: [${parameters.map((p) => JSON.stringify(p)).join(', ')}]`
      : '';
    const from = caller ? ` \x1b[2m← ${caller}\x1b[0m` : '';
    logger.debug(`${query}${params}${from}`);
  }

  logQueryError(error: string | Error, query: string, parameters?: unknown[], _runner?: QueryRunner) {
    const caller = resolveCallerFromStack();
    const params = parameters?.length
      ? ` -- params: [${parameters.map((p) => JSON.stringify(p)).join(', ')}]`
      : '';
    const from = caller ? ` ← ${caller}` : '';
    logger.error(`${error instanceof Error ? error.message : error} | ${query}${params}${from}`);
  }

  logQuerySlow(time: number, query: string, parameters?: unknown[], _runner?: QueryRunner) {
    const caller = resolveCallerFromStack();
    const params = parameters?.length
      ? ` -- params: [${parameters.map((p) => JSON.stringify(p)).join(', ')}]`
      : '';
    const from = caller ? ` ← ${caller}` : '';
    logger.warn(`SLOW (${time}ms) ${query}${params}${from}`);
  }

  logSchemaBuild(message: string) {
    logger.log(message);
  }

  logMigration(message: string) {
    logger.log(message);
  }

  log(level: 'log' | 'info' | 'warn', message: unknown) {
    if (level === 'warn') logger.warn(String(message));
    else logger.log(String(message));
  }
}
