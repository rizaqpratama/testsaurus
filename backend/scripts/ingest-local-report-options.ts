import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import * as JSZip from 'jszip';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

export type LocalIngestOptions = {
  runId: number;
  filePath: string;
  newExecution: boolean;
  githubRunId?: string;
  idempotencyKey: string;
  refs: string[];
};

export class LocalIngestUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LocalIngestUsageError';
  }
}

const VALUE_OPTIONS = new Set(['run-id', 'file', 'github-run-id', 'idempotency-key', 'refs']);
const FLAG_OPTIONS = new Set(['new-execution']);

function requireValue(argv: string[], index: number, option: string): string {
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new LocalIngestUsageError(`--${option} requires a value`);
  }
  return value;
}

function parsePositiveInteger(value: string, option: string): number {
  if (!/^\d+$/.test(value)) {
    throw new LocalIngestUsageError(`--${option} must be a positive integer`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new LocalIngestUsageError(`--${option} must be a positive integer`);
  }
  return parsed;
}

/** Parse the local utility's argv without touching the application or database. */
export function parseLocalIngestArgs(argv: string[], now = Date.now()): LocalIngestOptions {
  const values = new Map<string, string>();
  let newExecution = false;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--help' || token === '-h') {
      throw new LocalIngestUsageError('Usage: --run-id <positive integer> --file <path> [--new-execution] [--github-run-id <id>] [--idempotency-key <key>] [--refs <ref,...>]');
    }
    if (!token.startsWith('--')) {
      throw new LocalIngestUsageError(`Unexpected argument: ${token}`);
    }
    const option = token.slice(2);
    if (FLAG_OPTIONS.has(option)) {
      if (newExecution) throw new LocalIngestUsageError(`Duplicate option: --${option}`);
      newExecution = true;
      continue;
    }
    if (!VALUE_OPTIONS.has(option)) {
      throw new LocalIngestUsageError(`Unknown option: --${option}`);
    }
    if (values.has(option)) throw new LocalIngestUsageError(`Duplicate option: --${option}`);
    values.set(option, requireValue(argv, index, option));
    index += 1;
  }

  const rawRunId = values.get('run-id');
  if (!rawRunId) throw new LocalIngestUsageError('--run-id is required');
  const filePath = values.get('file');
  if (!filePath) throw new LocalIngestUsageError('--file is required (JUnit XML or reports zip)');

  const idempotencyKey = values.get('idempotency-key') ?? `local-ingest-${now}`;
  if (!idempotencyKey.trim()) throw new LocalIngestUsageError('--idempotency-key must not be empty');

  const refs = (values.get('refs') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  return {
    runId: parsePositiveInteger(rawRunId, 'run-id'),
    filePath,
    newExecution,
    githubRunId: values.get('github-run-id'),
    idempotencyKey,
    refs,
  };
}

/** Refuse to bootstrap the direct-DB utility against production or a remote host. */
export function assertLocalIngestEnvironment(env: NodeJS.ProcessEnv): void {
  if ((env.NODE_ENV ?? '').trim().toLowerCase() === 'production') {
    throw new Error('Refusing local ingest while NODE_ENV=production');
  }

  const dbHost = (env.DB_HOST ?? 'localhost').trim().toLowerCase();
  const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
  if (!localHosts.has(dbHost)) {
    throw new Error('Refusing local ingest against non-local DB_HOST');
  }
}

/** Load the same local .env that AppModule would load, before the safety check. */
export function loadLocalIngestEnvironment(
  env: NodeJS.ProcessEnv,
  cwd = process.cwd(),
  scriptDir = __dirname,
): void {
  const envPath = [
    resolve(cwd, '.env'),
    resolve(scriptDir, '../.env'),
    resolve(scriptDir, '../../.env'),
  ].find((candidate) => existsSync(candidate));
  if (envPath) loadDotenv({ path: envPath, processEnv: env, override: false, quiet: true });
}

export type LocalReportFile = {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
};

/** Read and validate the report before creating a Nest application or execution. */
function hasJunitTestcases(buffer: Buffer): boolean {
  const text = buffer.toString('utf8');
  const validation = XMLValidator.validate(text);
  if (validation !== true) {
    const detail = 'err' in validation ? validation.err.msg : 'invalid XML';
    throw new Error(`Report XML is malformed: ${detail}`);
  }

  const parsed = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    trimValues: true,
    parseTagValue: false,
  }).parse(text) as Record<string, unknown>;
  const suites = [
    parsed.testsuite,
    (parsed.testsuites as Record<string, unknown> | undefined)?.testsuite,
  ].flatMap((value) => Array.isArray(value) ? value : value ? [value] : []);
  return suites.some((suite) => {
    const testcase = (suite as Record<string, unknown>).testcase;
    return Array.isArray(testcase) ? testcase.length > 0 : testcase != null;
  });
}

async function hasRecognizedZipReport(buffer: Buffer): Promise<boolean> {
  let zip: Awaited<ReturnType<typeof JSZip.loadAsync>>;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('Report zip is corrupt or unreadable');
  }

  let junitFound = false;
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    if (name.endsWith('.xml')) {
      try {
        if (hasJunitTestcases(await entry.async('nodebuffer'))) junitFound = true;
      } catch {
        // The ingest path ignores unrelated or malformed XML bundled with reports.
      }
    }
    if (junitFound) return true;
  }
  return false;
}

/** Read and validate a report before creating a Nest application or execution. */
export async function readLocalReportFile(filePath: string): Promise<LocalReportFile> {
  const resolvedPath = resolve(filePath);
  if (!existsSync(resolvedPath) || !statSync(resolvedPath).isFile()) {
    throw new Error(`Report file does not exist or is not a regular file: ${resolvedPath}`);
  }
  const buffer = readFileSync(resolvedPath);
  if (buffer.length === 0) throw new Error(`Report file is empty: ${resolvedPath}`);

  const originalname = basename(resolvedPath);
  const lowerName = originalname.toLowerCase();
  const isZip = lowerName.endsWith('.zip') || buffer.subarray(0, 2).toString('ascii') === 'PK';
  const isXml = lowerName.endsWith('.xml') || /^\s*</.test(buffer.toString('utf8', 0, Math.min(buffer.length, 256)));
  if (!isZip && !isXml) {
    throw new Error(`Report file must be JUnit XML or a reports zip: ${resolvedPath}`);
  }
  if (isZip) {
    if (!(await hasRecognizedZipReport(buffer))) {
      throw new Error(`Report zip contains no valid JUnit XML: ${resolvedPath}`);
    }
  } else if (!hasJunitTestcases(buffer)) {
    throw new Error(`Report XML contains no JUnit testcase elements: ${resolvedPath}`);
  }

  return {
    buffer,
    originalname,
    mimetype: isZip ? 'application/zip' : 'application/xml',
  };
}
