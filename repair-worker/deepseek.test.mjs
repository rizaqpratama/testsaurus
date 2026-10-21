import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDeepSeekModel, checkOpenCodeFreeModel } from './deepseek.mjs';
import { createRepairProvider } from './opencode-provider.mjs';
import { classifyProviderError, decodeFailure } from './provider-failure.mjs';

test('DeepSeek preflight uses the official models endpoint and requires the vision model',async()=>{
  let request;
  const result=await checkDeepSeekModel('synthetic-key','deepseek-flash',async(url,options)=>{
    request={url,options};return Response.json({data:[{id:'deepseek-flash'}]});
  });
  assert.equal(request.url,'https://api.deepseek.com/models');
  assert.equal(request.options.headers.Authorization,'Bearer synthetic-key');
  assert.deepEqual(result,{available:true,supportsImages:true});
  assert.equal((await checkDeepSeekModel('key','old-model',()=>assert.fail('Unsupported model must not be requested'))).kind,'model');
  assert.equal((await checkDeepSeekModel('key','deepseek-flash',async()=>Response.json({data:[]}))).available,false);
  await assert.rejects(checkDeepSeekModel('key','deepseek-flash',async()=>new Response('',{status:401})),error=>classifyProviderError(error).kind==='auth');
});

const prompt=[{role:'user',content:[{type:'text',text:'Inspect this screenshot, then read source.'},
  {type:'file',mediaType:'image/png',data:new Uint8Array([137,80,78,71])}]}];
const tools=[{type:'function',name:'read',description:'Read a source file',inputSchema:{type:'object',properties:{filePath:{type:'string'}},required:['filePath']}}];
const stream=()=>new Response([
  {id:'test',object:'chat.completion.chunk',created:1,model:'deepseek-flash',choices:[{index:0,delta:{role:'assistant',content:'{"diagnosis":"example"}'},finish_reason:null}]},
  {id:'test',object:'chat.completion.chunk',created:1,model:'deepseek-flash',choices:[{index:0,delta:{},finish_reason:'stop'}],
    usage:{prompt_tokens:100,completion_tokens:12,total_tokens:112,prompt_cache_hit_tokens:40,prompt_cache_miss_tokens:60}},
].map(value=>`data: ${JSON.stringify(value)}\n\n`).join('')+'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});

test('the pinned OpenCode-compatible SDK sends images and tools to the fixed DeepSeek endpoint and reports usage',async()=>{
  let request;
  const provider=createRepairProvider({name:'deepseek',apiKey:'synthetic-deepseek',baseURL:'https://untrusted.invalid',
    fetch:async(url,options)=>{request={url,options,body:JSON.parse(options.body)};return stream();}});
  const model=provider.languageModel('deepseek-flash');
  assert.equal(model.specificationVersion,'v3');
  const result=await model.doStream({prompt,tools});
  const events=[];for await(const part of result.stream)events.push(part);
  assert.equal(request.url,'https://api.deepseek.com/chat/completions');
  assert.equal(new Headers(request.options.headers).get('authorization'),'Bearer synthetic-deepseek');
  assert.equal(request.body.model,'deepseek-flash');
  assert.equal(request.body.messages[0].content[1].image_url.url,'data:image/png;base64,iVBORw==');
  assert.equal(request.body.tools[0].function.name,'read');
  const finish=events.find(event=>event.type==='finish');
  assert.equal(finish.usage.inputTokens.total,100);assert.equal(finish.usage.inputTokens.cacheRead,40);
  assert.equal(finish.usage.outputTokens.total,12);
  assert.throws(()=>provider.languageModel('deepseek-chat'),/Unsupported DeepSeek/);
});

test('DeepSeek thinking and tool-result history survives a subsequent model request',async()=>{
  let body;
  const model=createRepairProvider({name:'deepseek',apiKey:'synthetic-key',fetch:async(_url,options)=>{
    body=JSON.parse(options.body);return stream();
  }}).languageModel('deepseek-flash');
  const history=[...prompt,{role:'assistant',content:[{type:'reasoning',text:'Need to inspect the source'},
    {type:'tool-call',toolCallId:'call1',toolName:'read',input:{filePath:'src/test.ts'}}]},
    {role:'tool',content:[{type:'tool-result',toolCallId:'call1',toolName:'read',output:{type:'text',value:'source content'}}]}];
  for await(const _ of (await model.doStream({prompt:history,tools})).stream){}
  assert.equal(body.messages[1].reasoning_content,'Need to inspect the source');
  assert.equal(body.messages[1].tool_calls[0].function.name,'read');
  assert.equal(body.messages[2].tool_call_id,'call1');
});

test('DeepSeek quota errors use the existing typed fallback channel without leaking upstream text',async()=>{
  const model=createRepairProvider({name:'deepseek',apiKey:'synthetic-key',fetch:async()=>Response.json(
    {error:{message:'private upstream text',type:'insufficient_balance'}},{status:402}),
  }).languageModel('deepseek-flash');
  await assert.rejects(model.doStream({prompt}),error=>{
    assert.equal(error.message,'Agent provider request ended');
    assert.equal(error.isRetryable,false);
    assert.equal(decodeFailure(error.responseHeaders['x-testsaurus-failure']).kind,'quota');
    assert.equal(JSON.stringify(error).includes('private upstream text'),false);
    return true;
  });
});

test('OpenCode free adapter pins its free model and never forwards the direct API key to the gateway',async()=>{
  let request;
  const provider=createRepairProvider({name:'opencode',apiKey:'direct-secret-must-not-leak',baseURL:'https://untrusted.invalid',fetch:async(url,options)=>{
    request={url,options,body:JSON.parse(options.body)};return stream();
  }});
  for await(const _ of (await provider.languageModel('deepseek-v4.1-flash-free').doStream({prompt,tools,headers:{'x-opencode-session':'real-session-fixture'}})).stream){}
  assert.equal(request.url,'https://opencode.ai/inference/openai/v1/chat/completions');
  assert.equal(new Headers(request.options.headers).get('authorization'),'Bearer public');
  assert.equal(new Headers(request.options.headers).get('x-opencode-session'),'real-session-fixture');
  assert.equal(request.body.model,'deepseek-v4.1-flash-free');
  assert.throws(()=>provider.languageModel('deepseek-v4.1-flash'),/Unsupported OpenCode/);
});

test('OpenCode public model preflight requires the exact free model without forwarding credentials',async()=>{
  const result=await checkOpenCodeFreeModel('deepseek-v4.1-flash-free',async(url,options)=>{
    assert.equal(url,'https://opencode.ai/inference/v1/models');assert.equal(options.headers,undefined);
    return Response.json({data:[{id:'deepseek-v4.1-flash-free'}]});
  });
  assert.deepEqual(result,{available:true,supportsImages:true});
  assert.equal((await checkOpenCodeFreeModel('paid-model',()=>assert.fail())).kind,'model');
});
