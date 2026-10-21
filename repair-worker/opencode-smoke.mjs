// Explicit, paid, disposable provider compatibility check. Never claims jobs.
import { mkdtemp, mkdir, writeFile, readFile, rm, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { createProcessRunner } from './process-runner.mjs';
import { executeOpenCode, UNSUPPORTED_IMAGE_LIMITATION } from './opencode-runner.mjs';
import { prepareOpenCodePolicy, openCodeSandboxArgs, openCodeEnvironment, readModelKey, AGENT_USER } from './opencode-runtime.mjs';

const [provider, model] = process.argv.slice(2);
if (!['cursor','google','deepseek','opencode'].includes(provider) || !/^[a-zA-Z0-9._-]+$/.test(model ?? '')) throw new Error('Supply provider and exact model');
const apiKey = provider==='opencode'?'public':readModelKey({cursor:'CURSOR_API_KEY',google:'GEMINI_API_KEY',deepseek:'DEEPSEEK_API_KEY'}[provider]);
const {run,stop}=createProcessRunner();
process.on('SIGTERM',stop); process.on('SIGINT',stop);
const root=await mkdtemp('/work/opencode-smoke-');await chmod(root,0o711);
try {
  const candidate=join(root,'candidate');await mkdir(join(candidate,'src'),{recursive:true});
  await writeFile(join(candidate,'input.txt'),'OPENCODE_READ_OK');
  const image=process.env.REPAIR_SMOKE_IMAGE==='true';
  const unsupportedImages=image && provider==='cursor' && process.env.REPAIR_SMOKE_UNSUPPORTED_IMAGES==='true';
  if(image) {
    const chunk=(type,data)=>{const content=Buffer.concat([Buffer.from(type),data]);const size=Buffer.alloc(4);size.writeUInt32BE(data.length);const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(content));return Buffer.concat([size,content,crc]);};
    const header=Buffer.alloc(13);header.writeUInt32BE(16);header.writeUInt32BE(16,4);header[8]=8;header[9]=2;
    const pixels=Buffer.alloc(16*(1+16*3));for(let row=0;row<16;row++)for(let col=0;col<16;col++)pixels[row*49+1+col*3]=255;
    await mkdir(join(candidate,'.repair-evidence'));
    await writeFile(join(candidate,'.repair-evidence/evidence.png'),Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]));
  }
  const schemaPath=join(root,'schema.json');
  await writeFile(schemaPath,JSON.stringify({type:'object',additionalProperties:false,
    properties:{read:{const:'OPENCODE_READ_OK'},shell:{const:'OPENCODE_SHELL_OK'},...(image?{image:unsupportedImages?{const:'unreadable'}:{enum:['red','green','blue']}}:{}),...(unsupportedImages?{limitations:{type:'array',items:{type:'string'}}}:{})},required:['read','shell',...(image?['image']:[]),...(unsupportedImages?['limitations']:[])]}));
  if ((await run('chown',['-R',`${AGENT_USER}:${AGENT_USER}`,candidate])).exitCode) throw new Error('Could not prepare smoke');
  for(const triage of [true,false]) {
    if(process.env.REPAIR_SMOKE_PHASE==='repair' && triage)continue;
    if(process.env.REPAIR_SMOKE_PHASE==='triage' && !triage)continue;
    const policyPath=await prepareOpenCodePolicy(root,{provider,model,triage,supportsImages:!unsupportedImages});
    const tools=[];
    const result=await executeOpenCode({run,runnerArgs:openCodeSandboxArgs({cwd:candidate,policyPath,triage,hideEvidenceImages:unsupportedImages}),
      cwd:candidate,prompt:'Use the read tool on input.txt. Use bash to run printf OPENCODE_SHELL_OK.'
        +(unsupportedImages?' Screenshot input is unavailable; report image as unreadable.':image?' Read .repair-evidence/evidence.png with the image/file tool; report its dominant color in image.':'')
        +(triage?' Do not edit files.':' Use the write tool to create src/result.txt containing OPENCODE_WRITE_OK. Read src/result.txt back to verify it exists before returning your report.'),
      schemaPath,provider,model,env:openCodeEnvironment({provider,apiKey}),timeoutMs:150_000,
      images:image && !unsupportedImages?[join(candidate,'.repair-evidence/evidence.png')]:[],unsupportedImages,
      parseReport:value=>value,secrets:[apiKey],onEvent:event=>{
        tools.push(event);
        if(process.env.REPAIR_SMOKE_DEBUG==='true')console.log(JSON.stringify({smokeEvent:event}));
      }});
    if(!result.structured || !tools.some(e=>e.tool==='read') || !tools.some(e=>e.tool==='bash')) {
      console.log(JSON.stringify({provider,model,triage,failure:result.failure,tools}));throw new Error('Provider tool/report smoke failed');
    }
    if(!triage && ((await readFile(join(candidate,'src/result.txt'),'utf8')).trim()!=='OPENCODE_WRITE_OK'
      || !tools.some(e=>['write','edit'].includes(e.tool)&&e.status==='completed'))) throw new Error('Provider native edit smoke failed');
    if(unsupportedImages) {
      if(result.structured.image!=='unreadable'||!result.structured.limitations.includes(UNSUPPORTED_IMAGE_LIMITATION)||tools.some(event=>event.evidenceImageRead))throw new Error('Unsupported screenshot handling failed');
    } else if(image && (result.structured.image!=='red' || !tools.some(event=>event.evidenceImageRead))) throw new Error('Provider screenshot smoke failed');
    console.log(JSON.stringify({provider,model,triage,tools:tools.map(e=>e.tool),usage:result.usage,report:result.structured}));
  }
} finally {await rm(root,{recursive:true,force:true})}
