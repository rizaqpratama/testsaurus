#!/bin/sh
set -eu
script_dir="$(cd "$(dirname "$0")" && pwd)"
image="${1:-testsaurus-repair-worker:continuous-candidate}"
# Account-free concurrency/isolation probe. No keys, queue claims or host data.
docker run --rm -i --read-only \
  --tmpfs /tmp:size=512m,mode=1777 --tmpfs /work \
  --security-opt no-new-privileges:true --security-opt "seccomp=$script_dir/seccomp.json" \
  --cap-drop ALL --cap-add KILL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER --cap-add SETUID --cap-add SETGID \
  "$image" node --input-type=module - <<'JS'
import {writeFile,readFile} from 'node:fs/promises';
import {runWorkerPool,readPoolConfiguration} from '/app/pool.mjs';
const fixture=`import {writeFile} from 'node:fs/promises';
import {createProcessRunner} from '/app/process-runner.mjs';
import {verifyOpenCodeIsolation} from '/app/opencode-runtime.mjs';
import {acquireProviderPermit} from '/app/provider-permit.mjs';
const {run,stop}=createProcessRunner();process.on('SIGTERM',()=>{stop();process.exit(0)});
await verifyOpenCodeIsolation({run,workRoot:process.env.REPAIR_WORK_ROOT});
const permit=await acquireProviderPermit('cursor',30000);if(permit.failure)throw Error('Unexpected provider block');
await writeFile(process.env.REPAIR_WORK_ROOT+'/passed',JSON.stringify({pid:process.pid,workerId:process.env.REPAIR_WORKER_ID}));
setInterval(()=>{},1000);`;
await writeFile('/tmp/pool-fixture.mjs',fixture);
const pool=await runWorkerPool({configuration:readPoolConfiguration({REPAIR_WORKER_CONCURRENCY:'2'}),workerFile:'/tmp/pool-fixture.mjs'});
try {
  let passed=[];
  for(let attempt=0;attempt<150;attempt++) {
    passed=await Promise.all([1,2].map(slot=>readFile(`/work/slot-${slot}/passed`,'utf8').then(JSON.parse).catch(()=>null)));
    if(passed.every(Boolean))break;
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  if(!passed.every(Boolean)||passed[0].pid===passed[1].pid||passed[0].workerId===passed[1].workerId)throw Error('Two isolated slots did not become ready');
  process.kill(passed[0].pid,'SIGTERM');
  await new Promise(resolve=>setTimeout(resolve,500));
  process.kill(passed[1].pid,0);
  console.log('Two hardened sandbox slots passed; stopping one left the other alive');
} finally {pool.stop();await pool.done;}
JS
