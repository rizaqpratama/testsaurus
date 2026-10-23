import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  assertLocalIngestEnvironment,
  loadLocalIngestEnvironment,
  parseLocalIngestArgs,
  readLocalReportFile,
} from '../scripts/ingest-local-report-options';

describe('parseLocalIngestArgs', () => {
  it('requires an explicit run id and parses all supported options', () => {
    expect(parseLocalIngestArgs([
      '--run-id', '161',
      '--file', 'report.XML',
      '--new-execution',
      '--github-run-id', '39223156419',
      '--idempotency-key', 'replay-1',
      '--refs', 'SORT-2441, SORT-2450',
    ])).toEqual({
      runId: 161,
      filePath: 'report.XML',
      newExecution: true,
      githubRunId: '39223156419',
      idempotencyKey: 'replay-1',
      refs: ['SORT-2441', 'SORT-2450'],
    });
  });

  it('rejects missing, malformed, duplicate, and unknown arguments', () => {
    expect(() => parseLocalIngestArgs(['--file', 'report.xml'])).toThrow('--run-id is required');
    expect(() => parseLocalIngestArgs(['--run-id', '1.5', '--file', 'report.xml'])).toThrow('positive integer');
    expect(() => parseLocalIngestArgs(['--run-id', '1', '--file', 'report.xml', '--unknown'])).toThrow('Unknown option');
    expect(() => parseLocalIngestArgs(['--run-id', '1', '--file', 'report.xml', '--file', 'other.xml'])).toThrow('Duplicate option');
    expect(() => parseLocalIngestArgs(['--run-id', '1', '--file'])).toThrow('requires a value');
    expect(() => parseLocalIngestArgs(['--run-id', '1', '--file', 'report.xml', 'secret'])).toThrow('Unexpected argument');
  });

  it('uses a deterministic generated key only when no key was supplied', () => {
    expect(parseLocalIngestArgs(['--run-id', '1', '--file', 'report.xml'], 123)).toMatchObject({
      idempotencyKey: 'local-ingest-123',
    });
  });
});

describe('assertLocalIngestEnvironment', () => {
  it('allows loopback development databases and rejects production or remote databases', () => {
    expect(() => assertLocalIngestEnvironment({ NODE_ENV: 'development', DB_HOST: '127.0.0.1' })).not.toThrow();
    expect(() => assertLocalIngestEnvironment({ NODE_ENV: 'production', DB_HOST: '127.0.0.1' })).toThrow('NODE_ENV=production');
    expect(() => assertLocalIngestEnvironment({ NODE_ENV: 'development', DB_HOST: 'db.prod.example' })).toThrow('non-local DB_HOST');
  });

  it('loads a local dotenv file before checking the database boundary', () => {
    const root = mkdtempSync(join(tmpdir(), 'testsaurus-ingest-'));
    writeFileSync(join(root, '.env'), 'DB_HOST=remote.example\nNODE_ENV=development\n');
    const env: NodeJS.ProcessEnv = {};

    loadLocalIngestEnvironment(env, root, root);

    expect(env.DB_HOST).toBe('remote.example');
    expect(() => assertLocalIngestEnvironment(env)).toThrow('non-local DB_HOST');
  });
});

describe('readLocalReportFile', () => {
  it('reads XML and zip artifacts without bootstrapping the application', async () => {
    const root = mkdtempSync(join(tmpdir(), 'testsaurus-ingest-'));
    const xmlPath = join(root, 'report.XML');
    const zipPath = join(root, 'report.zip');
    writeFileSync(xmlPath, '<testsuite><testcase name="scenario" /></testsuite>');
    const zip = new JSZip();
    zip.file('junit.xml', '<testsuite><testcase name="scenario" /></testsuite>');
    writeFileSync(zipPath, await zip.generateAsync({ type: 'nodebuffer' }));

    await expect(readLocalReportFile(xmlPath)).resolves.toMatchObject({ originalname: 'report.XML', mimetype: 'application/xml' });
    await expect(readLocalReportFile(zipPath)).resolves.toMatchObject({ originalname: 'report.zip', mimetype: 'application/zip' });

  });

  it('rejects malformed, empty, unsupported, and non-file paths before any database work', async () => {
    const root = mkdtempSync(join(tmpdir(), 'testsaurus-ingest-'));
    const emptyPath = join(root, 'empty.xml');
    const textPath = join(root, 'report.txt');
    writeFileSync(emptyPath, '');
    writeFileSync(textPath, 'not a report');
    const directory = join(root, 'directory');
    mkdirSync(directory);

    const malformedPath = join(root, 'malformed.xml');
    writeFileSync(malformedPath, '<testsuite>');
    const corruptZipPath = join(root, 'corrupt.zip');
    writeFileSync(corruptZipPath, Buffer.from('PK\x03\x04report'));
    const allureOnlyPath = join(root, 'allure-only.zip');
    const allureOnly = new JSZip();
    allureOnly.file('123-result.json', JSON.stringify({ name: 'scenario', status: 'passed' }));
    writeFileSync(allureOnlyPath, await allureOnly.generateAsync({ type: 'nodebuffer' }));

    await expect(readLocalReportFile(emptyPath)).rejects.toThrow('empty');
    await expect(readLocalReportFile(textPath)).rejects.toThrow('must be JUnit XML');
    await expect(readLocalReportFile(directory)).rejects.toThrow('regular file');
    await expect(readLocalReportFile(malformedPath)).rejects.toThrow('malformed');
    await expect(readLocalReportFile(corruptZipPath)).rejects.toThrow('corrupt');
    await expect(readLocalReportFile(allureOnlyPath)).rejects.toThrow('no valid JUnit XML');
  });
});
