import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { seedPreviousProposal } from './proposal-revision.mjs';
const exec = promisify(execFile);
const patch =
  'diff --git a/src/first.py b/src/first.py\n--- a/src/first.py\n+++ b/src/first.py\n@@ -1 +1 @@\n-original\n+previous\n';

test('a blocked triage cannot seed an earlier proposal', async () => {
  let called = false;
  await assert.rejects(
    seedPreviousProposal({
      run: async () => {
        called = true;
      },
      previousPatch: patch,
      triageAccepted: false,
    }),
    /Fresh triage/,
  );
  assert.equal(called, false);
});
test('a revision starts from the old proposal while its cumulative diff preserves the original baseline', async () => {
  const root = await mkdtemp(join(tmpdir(), 'repair-revision-'));
  try {
    const base = join(root, 'base'),
      candidate = join(root, 'candidate');
    for (const dir of [base, candidate]) {
      await mkdir(join(dir, 'src'), { recursive: true });
      await writeFile(join(dir, 'src/first.py'), 'original\n');
      await writeFile(join(dir, 'src/second.py'), 'before\n');
    }
    const run = async (cmd, args, opts) => {
      const result = await exec(cmd, args, opts);
      return { ...result, exitCode: 0 };
    };
    await seedPreviousProposal({
      run,
      candidate,
      jobRoot: root,
      previousPatch: patch,
      triageAccepted: true,
    });
    assert.equal(
      await readFile(join(base, 'src/first.py'), 'utf8'),
      'original\n',
    );
    assert.equal(
      await readFile(join(candidate, 'src/first.py'), 'utf8'),
      'previous\n',
    );
    await writeFile(join(candidate, 'src/first.py'), 'original\n');
    await writeFile(join(candidate, 'src/second.py'), 'after\n');
    const difference = await exec('git', [
      'diff',
      '--no-index',
      join(base, 'src'),
      join(candidate, 'src'),
    ]).catch((e) => e);
    assert.match(difference.stdout, /second.py/);
    assert.doesNotMatch(difference.stdout, /first.py/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
