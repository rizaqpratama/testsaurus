import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,rm,stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createWorkspaceCheckpoint } from './workspace-checkpoint.mjs';

test('retry restores accepted edits/evidence and discards failed untracked files',async()=>{
  const root=await mkdtemp(join(tmpdir(),'repair-checkpoint-'));const cwd=join(root,'candidate');
  try {
    await mkdir(join(cwd,'src'),{recursive:true});await mkdir(join(cwd,'.repair-evidence'));
    await writeFile(join(cwd,'src/accepted.js'),'accepted previous batch');
    await writeFile(join(cwd,'.repair-evidence/image.png'),'original evidence');
    let ownership=0;const checkpoint=await createWorkspaceCheckpoint(cwd,async()=>{ownership++});
    assert.equal((await stat(join(checkpoint.baseline,'..'))).mode&0o777,0o700);
    await writeFile(join(cwd,'src/accepted.js'),'failed partial edit');await writeFile(join(cwd,'src/untracked.js'),'discard');
    await rm(join(cwd,'.repair-evidence'),{recursive:true});
    await checkpoint.restore();
    assert.equal(await readFile(join(cwd,'src/accepted.js'),'utf8'),'accepted previous batch');
    assert.equal(await readFile(join(cwd,'.repair-evidence/image.png'),'utf8'),'original evidence');
    await assert.rejects(stat(join(cwd,'src/untracked.js')),e=>e.code==='ENOENT');
    assert.equal(ownership,1);await checkpoint.dispose();
  } finally {await rm(root,{recursive:true,force:true})}
});
