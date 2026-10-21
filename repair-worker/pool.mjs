import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {readAgentConfiguration} from './opencode-runtime.mjs';
import {createProviderCoordinator} from './provider-coordinator.mjs';

export function readPoolConfiguration(env=process.env) {
  const number=(name,fallback,max)=>{const value=Number(env[name]||fallback);if(!Number.isSafeInteger(value)||value<1||value>max)throw new Error(`Invalid ${name}`);return value;};
  const width=number('REPAIR_WORKER_CONCURRENCY',2,16);
  const triage=number('REPAIR_TRIAGE_CONCURRENCY',2,2);
  const providerMax=width*triage;
  return {width,limits:{opencode:number('REPAIR_OPENCODE_CONCURRENCY',2,providerMax),cursor:number('REPAIR_CURSOR_CONCURRENCY',width,providerMax),google:number('REPAIR_GEMINI_CONCURRENCY',1,providerMax),deepseek:number('REPAIR_DEEPSEEK_CONCURRENCY',2,providerMax)},
    cooldownMs:number('REPAIR_PROVIDER_COOLDOWN_MS',60_000,300_000)};
}

export async function runWorkerPool({configuration,root='/work',workerFile='/app/worker.mjs',env=process.env,write=console.log,graceMs=25_000}) {
  const coordinator=createProviderCoordinator(configuration);
  let stopping=false,resolveDone,killTimer;
  const done=new Promise(resolve=>{resolveDone=resolve});
  const slots=Array.from({length:configuration.width},(_,index)=>({id:index+1,child:null,timer:null,failures:0}));
  const settled=()=>{if(stopping&&slots.every(slot=>!slot.child)){clearTimeout(killTimer);resolveDone();}};
  function launch(slot) {
    if(stopping)return;
    const started=Date.now();
    const child=spawn(process.execPath,[workerFile],{env:{...env,REPAIR_WORK_ROOT:join(root,`slot-${slot.id}`),REPAIR_WORKER_ID:`${env.REPAIR_WORKER_ID||'repair-worker'}-slot${slot.id}-${randomUUID()}`},stdio:['ignore','inherit','inherit','ipc'],detached:true});
    slot.child=child;
    child.on('message',message=>{
      if(message?.type==='provider.acquire')coordinator.request(slot.id,message,response=>{if(child.connected)child.send(response);});
      if(message?.type==='provider.release')coordinator.release(slot.id,message);
    });
    child.on('error',()=>write(`Repair pool slot ${slot.id}: worker could not start`));
    child.on('exit',code=>{
      coordinator.drop(slot.id);slot.child=null;
      if(stopping){settled();return;}
      slot.failures=Date.now()-started>60_000?0:slot.failures+1;
      const delay=Math.min(60_000,1000*2**Math.min(slot.failures,6));
      write(`Repair pool slot ${slot.id}: worker exited (${code ?? 'signal'}); restart in ${delay}ms`);
      slot.timer=setTimeout(()=>launch(slot),delay);
    });
  }
  for(const slot of slots)await mkdir(join(root,`slot-${slot.id}`),{recursive:true,mode:0o711});
  for(const slot of slots)launch(slot);
  write(`Repair pool started: ${configuration.width} isolated slots; OpenCode free concurrency ${configuration.limits.opencode}; DeepSeek concurrency ${configuration.limits.deepseek}; Cursor concurrency ${configuration.limits.cursor}; Gemini concurrency ${configuration.limits.google}`);
  return {done,stop(){
    if(stopping)return;stopping=true;
    for(const slot of slots){clearTimeout(slot.timer);if(slot.child)try{process.kill(-slot.child.pid,'SIGTERM')}catch{}}
    killTimer=setTimeout(()=>{for(const slot of slots)if(slot.child)try{process.kill(-slot.child.pid,'SIGKILL')}catch{}},graceMs);
    settled();
  }};
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  readAgentConfiguration();
  const pool=await runWorkerPool({configuration:readPoolConfiguration()});
  process.on('SIGTERM',pool.stop);process.on('SIGINT',pool.stop);
  await pool.done;
}
