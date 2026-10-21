import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {runWorkerPool,readPoolConfiguration} from './pool.mjs';
test('pool configuration bounds active workers without limiting the number of queued runs',()=>{
  assert.equal(readPoolConfiguration({}).width,2);
  assert.equal(readPoolConfiguration({REPAIR_WORKER_CONCURRENCY:'4'}).limits.cursor,4);
  assert.equal(readPoolConfiguration({}).limits.deepseek,1);
  assert.throws(()=>readPoolConfiguration({REPAIR_DEEPSEEK_CONCURRENCY:'3'}));
  for(const value of ['0','-1','1.5','17'])assert.throws(()=>readPoolConfiguration({REPAIR_WORKER_CONCURRENCY:value}));
  assert.throws(()=>readPoolConfiguration({REPAIR_GEMINI_CONCURRENCY:'3'}));
});
test('two real child processes run concurrently in different workspaces and shut down cleanly',async()=>{
  const root=await mkdtemp(join(tmpdir(),'repair-pool-')),workerFile=join(root,'fixture.mjs');let pool;
  try {
    await writeFile(workerFile,`import{writeFile}from'node:fs/promises';await writeFile(process.env.REPAIR_WORK_ROOT+'/running',String(process.pid));process.on('SIGTERM',()=>process.exit(0));setInterval(()=>{},1000);`);
    pool=await runWorkerPool({configuration:readPoolConfiguration({}),root,workerFile,write(){},graceMs:1000});
    let pids=[];
    for(let attempt=0;attempt<100;attempt++) {
      pids=await Promise.all([1,2].map(slot=>readFile(join(root,`slot-${slot}`,'running'),'utf8').catch(()=>null)));
      if(pids.every(Boolean))break;
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    assert.ok(pids.every(Boolean));assert.notEqual(pids[0],pids[1]);
    pool.stop();await pool.done;
    for(const pid of pids)assert.throws(()=>process.kill(Number(pid),0),{code:'ESRCH'});
  } finally {pool?.stop();if(pool)await pool.done;await rm(root,{recursive:true,force:true})}
});
